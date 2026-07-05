import asyncio
import sys
import os
from pathlib import Path
from sqlmodel import select

# Add project root to sys.path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src.models import init_db, get_session, SearchTask, SearchReport, async_session_maker
from src.deepsearch import deep_search_and_synthesize

async def test_flow():
    print("[TEST] Initializing database...")
    await init_db()
    print("[TEST] Database initialized successfully.")

    query = "FastAPI asynchronous task scheduling with APScheduler"
    llm_choice = "gemini"
    
    print(f"[TEST] Executing Deepsearch and synthesis for query: '{query}' via LLM: '{llm_choice}'...")
    try:
        results = await deep_search_and_synthesize(query=query, llm_choice=llm_choice)
        
        # Verify returned structure
        report_markdown = results.get("report_markdown", "")
        thinking_markdown = results.get("thinking_markdown", "")
        sources = results.get("sources", [])
        
        print("\n[TEST] Deepsearch completed successfully!")
        print(f"[TEST] Number of sources index: {len(sources)}")
        print(f"[TEST] Thinking Markdown length: {len(thinking_markdown)} characters.")
        print(f"[TEST] Report Markdown length: {len(report_markdown)} characters.")
        
        # Output snippet
        print("\n--- Report Snippet ---")
        lines = report_markdown.splitlines()
        for line in lines[:10]:
            print(line)
        print("----------------------\n")
        
        assert len(report_markdown) > 0, "Report markdown should not be empty."
        
        # Save to database
        print("[TEST] Storing generated report to database...")
        import json
        async with async_session_maker() as session:
            report = SearchReport(
                task_id=None,
                query=query,
                llm_choice=llm_choice,
                thinking_markdown=thinking_markdown,
                report_markdown=report_markdown,
                sources=json.dumps(sources),
                sent_to_email="test@example.com",
                status="success"
            )
            session.add(report)
            await session.commit()
            await session.refresh(report)
            report_id = report.id
            print(f"[TEST] Report saved with ID: {report_id}")
            
            # Fetch back
            statement = select(SearchReport).where(SearchReport.id == report_id)
            result = await session.execute(statement)
            db_report = result.scalar_one()
            
            assert db_report.query == query, "Queried query doesn't match."
            assert db_report.llm_choice == llm_choice, "Queried LLM choice doesn't match."
            print("[TEST] Stored report verified successfully.")
            
    except Exception as e:
        print(f"[TEST] Flow failed with exception: {e}")
        import traceback
        traceback.print_exc()
        sys.exit(1)

if __name__ == "__main__":
    asyncio.run(test_flow())
