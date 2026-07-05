import os
from dotenv import load_dotenv, find_dotenv
from openai import AsyncOpenAI

class MiniMaxClient:
    def __init__(self, api_key: str = None, base_url: str = None, model: str = "MiniMax-M2.7"):
        # Load environment variables
        load_dotenv(find_dotenv(), override=True)
        
        # Get configurations from environment or parameters
        self.api_key = api_key or os.getenv("OPENAI_API_KEY") or os.getenv("MINIMAX_API_KEY")
        self.base_url = base_url or os.getenv("OPENAI_BASE_URL") or "https://api.minimax.io/v1"
        self.model = model
        
        # Initialize the AsyncOpenAI client
        if self.api_key:
            self.client = AsyncOpenAI(
                api_key=self.api_key,
                base_url=self.base_url
            )
        else:
            self.client = None

    async def complete(self, messages: list, max_tokens: int = 200, temperature: float = 0.0) -> str:
        if not self.client:
            raise ValueError("MiniMaxClient was not initialized with an API key.")
        response = await self.client.chat.completions.create(
            model=self.model,
            messages=messages,
            max_tokens=max_tokens,
            temperature=temperature
        )
        return response.choices[0].message.content
