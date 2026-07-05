import unittest
import sys
from pathlib import Path

# Add project root to sys.path
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src.llm.minimax import MiniMaxClient
from src.llm.gemini import GeminiClient

class TestLLMConnection(unittest.IsolatedAsyncioTestCase):
    async def test_minimax_connection(self) -> None:
        print("\n[TEST] Initializing MiniMaxClient...")
        client = MiniMaxClient()
        if not client.api_key:
            self.skipTest("MINIMAX_API_KEY or OPENAI_API_KEY is not defined in .env")
        try:
            messages = [
                {"role": "system", "content": "You are a fast-responding system status assistant."},
                {"role": "user", "content": "Write the exact word STATUS_OK in your final response."}
            ]
            print("[TEST] Sending test completion request to MiniMax...")
            response = await client.complete(messages=messages, max_tokens=200, temperature=0.0)
            print(f"[TEST] Received response: {repr(response)}")
            self.assertIn("STATUS_OK", response.upper())
            print("[TEST] MiniMax connection success! Response matches expected pattern.")
        except Exception as e:
            self.fail(f"MiniMax connection test failed with exception: {e}")

    async def test_gemini_connection(self) -> None:
        print("\n[TEST] Initializing GeminiClient...")
        client = GeminiClient()
        if not client.api_key:
            self.skipTest("GEMINI_API_KEY is not defined in .env")
        try:
            messages = [
                {"role": "system", "content": "You are a fast-responding system status assistant."},
                {"role": "user", "content": "Write the exact word STATUS_OK in your final response."}
            ]
            print("[TEST] Sending test completion request to Gemini...")
            response = await client.complete(messages=messages, max_tokens=200, temperature=0.0)
            print(f"[TEST] Received response: {repr(response)}")
            self.assertIn("STATUS_OK", response.upper())
            print("[TEST] Gemini connection success! Response matches expected pattern.")
        except Exception as e:
            self.fail(f"Gemini connection test failed with exception: {e}")

if __name__ == "__main__":
    # If run directly and interactively, offer a choice
    if len(sys.argv) == 1 and sys.stdin.isatty():
        print("Select which LLM connection to test:")
        print("1) Run all tests (Default)")
        print("2) Test MiniMax only")
        print("3) Test Gemini only")
        try:
            choice = input("Enter choice (1-3): ").strip()
            if choice == "2":
                sys.argv.append("TestLLMConnection.test_minimax_connection")
            elif choice == "3":
                sys.argv.append("TestLLMConnection.test_gemini_connection")
        except (KeyboardInterrupt, EOFError):
            print("\nRunning all tests...")
            
    unittest.main()
