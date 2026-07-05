import asyncio
import logging
import re
from typing import List, Dict, Any
import httpx
from bs4 import BeautifulSoup
from urllib.parse import urlparse, parse_qs, unquote

from src.llm.gemini import GeminiClient
from src.llm.minimax import MiniMaxClient

logger = logging.getLogger("deepsearch")
logging.basicConfig(level=logging.INFO)

# Model configuration mapping
MODEL_MAP = {
    "minimax-m3": "MiniMax-M3",
    "gemini-medium": "gemini-2.5-flash",
    "gemini-high": "gemini-2.5-pro",
    "gemini-low": "gemini-2.0-flash",
    "gemini-3.1-pro": "gemini-2.5-pro",
}

def extract_thinking_and_report(raw_text: str) -> tuple[str, str]:
    """
    Extracts content inside <think>...</think> tags and returns a tuple (thinking, report).
    Cleans the raw text to separate the chain of thoughts from the final markdown report.
    """
    match = re.search(r'<think>(.*?)</think>', raw_text, re.DOTALL)
    if match:
        thinking = match.group(1).strip()
        report = re.sub(r'<think>.*?</think>', '', raw_text, flags=re.DOTALL).strip()
        return thinking, report
    return "", raw_text.strip()

async def search_web_async(query: str, max_results: int = 5) -> List[Dict[str, str]]:
    """
    Asynchronously queries DuckDuckGo HTML/Lite search to extract search results.
    Does not require any API keys.
    """
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    }
    results = []
    try:
        async with httpx.AsyncClient(headers=headers, timeout=10.0, follow_redirects=True) as client:
            response = await client.get("https://html.duckduckgo.com/html/", params={"q": query})
            
            if response.status_code != 200:
                logger.warning(f"DuckDuckGo HTML returned status {response.status_code}, trying Lite fallback...")
                response = await client.post("https://lite.duckduckgo.com/lite/", data={"q": query})
                
            if response.status_code != 200:
                logger.error(f"Failed to fetch DuckDuckGo search results. Status: {response.status_code}")
                return []

            soup = BeautifulSoup(response.text, "html.parser")
            result_divs = soup.find_all("div", class_="result__body")
            
            for div in result_divs:
                title_a = div.find("a", class_="result__snippet")
                url_a = div.find("a", class_="result__url")
                
                href = None
                if url_a:
                    href = url_a.get("href")
                elif title_a:
                    href = title_a.get("href")
                    
                if href:
                    # Clean redirection URL
                    if "uddg=" in href:
                        parsed = urlparse(href)
                        queries = parse_qs(parsed.query)
                        if "uddg" in queries:
                            href = unquote(queries["uddg"][0])
                    elif href.startswith("//"):
                        href = "https:" + href
                    
                    title = title_a.get_text(strip=True) if title_a else (url_a.get_text(strip=True) if url_a else href)
                    results.append({"title": title, "url": href})
                    
                if len(results) >= max_results:
                    break
                    
            # Fallback simple extractor
            if not results:
                for a in soup.find_all("a"):
                    href = a.get("href")
                    if href and "uddg=" in href:
                        parsed = urlparse(href)
                        queries = parse_qs(parsed.query)
                        if "uddg" in queries:
                            clean_url = unquote(queries["uddg"][0])
                            title = a.get_text(strip=True)
                            if clean_url not in [r["url"] for r in results]:
                                results.append({"title": title or clean_url, "url": clean_url})
                    if len(results) >= max_results:
                        break
                        
    except Exception as e:
        logger.error(f"Error during DuckDuckGo search: {e}", exc_info=True)
        
    return results

async def fetch_page_content_async(url: str, client: httpx.AsyncClient) -> str:
    """
    Fetches the content of a single web page, strips HTML tags, and extracts main text body.
    """
    try:
        logger.info(f"Scraping content from: {url}")
        response = await client.get(url, timeout=8.0, follow_redirects=True)
        if response.status_code == 200:
            soup = BeautifulSoup(response.text, "html.parser")
            
            # Decompose script, style and navigation tags to keep only core text content
            for tag in soup(["script", "style", "meta", "noscript", "header", "footer", "nav", "aside"]):
                tag.decompose()
                
            text = soup.get_text(separator=" ")
            
            # Clean and format white space
            lines = (line.strip() for line in text.splitlines())
            chunks = (phrase.strip() for line in lines for phrase in line.split("  "))
            cleaned_text = "\n".join(chunk for chunk in chunks if chunk)
            
            # Limit the content of a single page to prevent context overflow (approx. 5000 chars)
            return cleaned_text[:5000]
        else:
            logger.warning(f"Failed to fetch {url}. Status: {response.status_code}")
    except Exception as e:
        logger.warning(f"Error reading {url}: {e}")
    return ""

async def deep_search_and_synthesize(query: str, llm_choice: str = "gemini-medium") -> Dict[str, Any]:
    """
    Performs web search, scrapes top pages concurrently, builds context, 
    and synthesizes a detailed report (with separate CoT thinking) using the selected LLM.
    """
    logger.info(f"Starting Deepsearch for query: '{query}' with LLM choice: '{llm_choice}'")
    
    # Map frontend model choices to actual model identifier strings
    actual_model = MODEL_MAP.get(llm_choice.lower(), llm_choice)
    if actual_model.lower() == "gemini":
        actual_model = "gemini-2.5-flash"
    elif actual_model.lower() == "minimax":
        actual_model = "MiniMax-M3"
        
    logger.info(f"Mapped LLM choice '{llm_choice}' to API model identifier: '{actual_model}'")

    # 1. Search the web
    search_results = await search_web_async(query, max_results=5)
    
    if not search_results:
        search_results = [
            {"title": "Google Search (Direct Grounding Fallback)", "url": "https://www.google.com"}
        ]
        
    # 2. Fetch page contents in parallel
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    }
    
    scraped_context = []
    valid_sources = []
    
    async with httpx.AsyncClient(headers=headers, follow_redirects=True) as client:
        tasks = []
        for res in search_results:
            url = res["url"]
            if not any(url.lower().endswith(ext) for ext in [".pdf", ".jpg", ".png", ".zip", ".exe", ".mp3", ".mp4"]):
                tasks.append(fetch_page_content_async(url, client))
                valid_sources.append(res)
                
        if tasks:
            contents = await asyncio.gather(*tasks)
            for res, content in zip(valid_sources, contents):
                if content.strip():
                    scraped_context.append(
                        f"Source Title: {res['title']}\n"
                        f"Source URL: {res['url']}\n"
                        f"--- Content ---\n"
                        f"{content}\n"
                        f"============\n"
                    )
                    
    context_str = "\n".join(scraped_context)
    
    # 3. Choose Client and Synthesize
    # Enforce CoT thinking process prompt inside <think> tags
    system_instruction = (
        "You are an Advanced Software Architect and Research Assistant.\n\n"
        "CRITICAL REQUIREMENT:\n"
        "You must start your response with a thinking block enclosed in <think> and </think> tags. "
        "Inside this block, analyze the user's query, review the provided search context, plan your synthesis, "
        "and draft your logical connections.\n"
        "After the closing </think> tag, write your comprehensive, structured research report in Markdown.\n\n"
        "Example output structure:\n"
        "<think>\n"
        "1. Analyzing query and results...\n"
        "2. Key facts found...\n"
        "3. Designing report sections...\n"
        "</think>\n\n"
        "# Detailed Research Report\n"
        "## Summary of Findings\n"
        "..."
    )
    
    user_prompt = (
        f"Research Query: {query}\n\n"
        f"Web Search Context Gathered:\n"
        f"{context_str if context_str.strip() else 'No web search context could be parsed.'}\n\n"
        "Generate the thinking block and deepsearch report in Markdown now."
    )
    
    messages = [
        {"role": "system", "content": system_instruction},
        {"role": "user", "content": user_prompt}
    ]
    
    raw_response_text = ""
    try:
        # Determine client class based on choice
        if "gemini" in llm_choice.lower() or "gemini" in actual_model.lower():
            client_gemini = GeminiClient(model=actual_model)
            raw_response_text = await client_gemini.complete(messages, max_tokens=6000, temperature=0.2)
        else:
            client_minimax = MiniMaxClient(model=actual_model)
            raw_response_text = await client_minimax.complete(messages, max_tokens=6000, temperature=0.2)
            
    except Exception as e:
        logger.error(f"Error calling LLM {actual_model}: {e}", exc_info=True)
        raw_response_text = (
            f"<think>\nError triggered calling API: {str(e)}\n</think>\n\n"
            f"# Deepsearch Error Report\n\n"
            f"An error occurred while synthesizing the report using model **{actual_model}**.\n\n"
            f"**Error Message:** `{str(e)}`"
        )
        
    # Extract chain of thought
    thinking_markdown, report_markdown = extract_thinking_and_report(raw_response_text)
    
    return {
        "thinking_markdown": thinking_markdown,
        "report_markdown": report_markdown,
        "sources": search_results
    }
