import datetime
import logging
from typing import Optional, List
from sqlmodel import Field, SQLModel, create_engine
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession
from sqlalchemy.orm import sessionmaker

logger = logging.getLogger("models")

# Asynchronous SQLite connection URL
DB_URL = "sqlite+aiosqlite:///db.sqlite3"

# Create async database engine
async_engine = create_async_engine(DB_URL, echo=False, future=True)

# Session generator for async requests
async_session_maker = sessionmaker(
    async_engine, class_=AsyncSession, expire_on_commit=False
)

class SearchTask(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    query: str
    llm_choice: str = Field(default="gemini") # Mapped dynamically to actual model strings
    email: str
    cron_expression: str # e.g. "weeks:2:mon:10:00" or standard cron / seconds interval
    is_active: bool = Field(default=True)
    created_at: datetime.datetime = Field(default_factory=lambda: datetime.datetime.now(datetime.timezone.utc))
    last_run_at: Optional[datetime.datetime] = Field(default=None)
    next_run_at: Optional[datetime.datetime] = Field(default=None)

class SearchReport(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    task_id: Optional[int] = Field(default=None, foreign_key="searchtask.id", ondelete="SET NULL")
    query: str
    llm_choice: str
    thinking_markdown: Optional[str] = Field(default=None) # Chain of Thought field
    report_markdown: str
    sources: str = Field(default="[]") # JSON string containing list of dictionaries
    sent_to_email: str
    status: str = Field(default="success") # "success", "warning", or "error"
    error_message: Optional[str] = Field(default=None)
    created_at: datetime.datetime = Field(default_factory=lambda: datetime.datetime.now(datetime.timezone.utc))

async def init_db():
    """Initializes the database and creates tables if they do not exist."""
    async with async_engine.begin() as conn:
        await conn.run_sync(SQLModel.metadata.create_all)
        
    # Check and migrate table schema dynamically if columns are missing
    async with async_engine.begin() as conn:
        try:
            # PRAGMA table_info returns columns
            result = await conn.execute(text("PRAGMA table_info(searchreport)"))
            columns = [row[1] for row in result.fetchall()]
            if "thinking_markdown" not in columns:
                logger.info("Adding thinking_markdown column to searchreport table...")
                await conn.execute(text("ALTER TABLE searchreport ADD COLUMN thinking_markdown TEXT"))
        except Exception as e:
            logger.warning(f"Failed to check/migrate searchreport schema: {e}")

async def get_session():
    """Dependency for obtaining database sessions."""
    async with async_session_maker() as session:
        yield session
