import os
from dotenv import load_dotenv, find_dotenv
from google import genai
from google.genai import types

class GeminiClient:
    def __init__(self, api_key: str = None, model: str = "gemini-2.5-flash"):
        # Load environment variables
        load_dotenv(find_dotenv(), override=True)
        
        # Get api_key from environment or parameters
        self.api_key = api_key or os.getenv("GEMINI_API_KEY")
        self.model = model
        
        # Initialize the Google GenAI client if key is available
        if self.api_key:
            self.client = genai.Client(api_key=self.api_key)
        else:
            self.client = None

    async def complete(self, messages: list, max_tokens: int = 200, temperature: float = 0.0) -> str:
        if not self.client:
            raise ValueError("GeminiClient was not initialized with an API key.")
            
        # Separate system messages from contents
        system_instructions = []
        contents = []
        
        for msg in messages:
            role = msg.get("role")
            content = msg.get("content", "")
            
            if role == "system":
                system_instructions.append(content)
            elif role == "user":
                contents.append(types.Content(
                    role="user",
                    parts=[types.Part.from_text(text=content)]
                ))
            elif role in ("assistant", "model"):
                contents.append(types.Content(
                    role="model",
                    parts=[types.Part.from_text(text=content)]
                ))

        system_instruction_str = "\n".join(system_instructions) if system_instructions else None
        
        # Setup generation configuration
        config = types.GenerateContentConfig(
            system_instruction=system_instruction_str,
            max_output_tokens=max_tokens,
            temperature=temperature
        )
        
        # Use client.aio for async call
        response = await self.client.aio.models.generate_content(
            model=self.model,
            contents=contents,
            config=config
        )
        return response.text
