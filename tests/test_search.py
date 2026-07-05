import asyncio
import httpx
from bs4 import BeautifulSoup
from urllib.parse import urlparse, parse_qs, unquote

async def search_web_async(query: str, max_results: int = 5) -> list:
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    }
    async with httpx.AsyncClient(headers=headers, timeout=10.0, follow_redirects=True) as client:
        response = await client.get("https://html.duckduckgo.com/html/", params={"q": query})
        print(f"DuckDuckGo HTML status: {response.status_code}")
        
        soup = BeautifulSoup(response.text, "html.parser")
        results = []
        
        # Check standard results
        # DuckDuckGo HTML results are usually links inside h2.result__title or a.result__url
        result_divs = soup.find_all("div", class_="result__body")
        print(f"Found {len(result_divs)} result__body divs")
        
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
                
        # If we didn't find any results, try a simple search for links with uddg
        if not results:
            print("Trying fallback parser for links containing uddg...")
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
                    
        return results

async def main():
    query = "FastAPI React scheduler web app"
    results = await search_web_async(query)
    print("Results:")
    for idx, r in enumerate(results):
        print(f"{idx+1}. {r['title']} -> {r['url']}")

if __name__ == "__main__":
    asyncio.run(main())
