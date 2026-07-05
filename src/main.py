import os
import logging
import datetime
import json
from typing import Optional, List
from contextlib import asynccontextmanager
from fastapi import FastAPI, Depends, HTTPException, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, EmailStr, Field
from sqlmodel import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.models import init_db, get_session, SearchTask, SearchReport
from src.scheduler import start_scheduler, shutdown_scheduler, add_task_job, remove_task_job, run_scheduled_search_job, make_utc_datetime
from src.deepsearch import deep_search_and_synthesize
from src.mailer import send_report_email

# Set up logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("main")

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup actions
    logger.info("Starting up FastAPI Web Deepsearch App...")
    # Initialize SQLite database schema and handle missing columns migration
    await init_db()
    # Start APScheduler and load active jobs
    await start_scheduler()
    yield
    # Shutdown actions
    logger.info("Shutting down Web Deepsearch App...")
    await shutdown_scheduler()

app = FastAPI(
    title="Web Deepsearch Scheduler API",
    description="Automated iterative search and synthesis engine powered by Gemini and MiniMax.",
    version="1.0.0",
    lifespan=lifespan
)

# Configure CORS for local development
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# -----------------
# Pydantic Schemas
# -----------------

class ImmediateSearchRequest(BaseModel):
    query: str = Field(..., min_length=3, description="The search query.")
    llm_choice: str = Field("gemini-medium", description="LLM choice string.")
    email: Optional[EmailStr] = Field(None, description="Optional email to send report to immediately.")

class TaskCreateRequest(BaseModel):
    query: str = Field(..., min_length=3)
    llm_choice: str = Field("gemini-medium")
    email: EmailStr
    cron_expression: str = Field(..., description="Interval in seconds/minutes, cron trigger, or weeks trigger.")

class TaskUpdateRequest(BaseModel):
    query: str = Field(..., min_length=3)
    llm_choice: str = Field("gemini-medium")
    email: EmailStr
    cron_expression: str = Field(..., description="Updated schedule pattern.")

class BatchDeleteReportsRequest(BaseModel):
    ids: List[int] = Field(..., description="List of report IDs to delete.")

# -----------------
# Helper formatters for Timezone-Aware JSON serialization
# -----------------

def format_dt_iso(dt: Optional[datetime.datetime]) -> Optional[str]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        # DB naive datetimes are always stored as UTC
        dt = dt.replace(tzinfo=datetime.timezone.utc)
    return dt.isoformat().replace("+00:00", "Z")

def serialize_task(task: SearchTask) -> dict:
    return {
        "id": task.id,
        "query": task.query,
        "llm_choice": task.llm_choice,
        "email": task.email,
        "cron_expression": task.cron_expression,
        "is_active": task.is_active,
        "created_at": format_dt_iso(task.created_at),
        "last_run_at": format_dt_iso(task.last_run_at),
        "next_run_at": format_dt_iso(task.next_run_at)
    }

# -----------------
# API Endpoints
# -----------------

@app.post("/api/search/immediate", response_model=None)
async def search_immediate(request: ImmediateSearchRequest, background_tasks: BackgroundTasks, db: AsyncSession = Depends(get_session)):
    """
    Triggers an immediate search, returns report + thinking process, and logs the report in SQLite.
    If an email is provided, queues the email sending in background.
    """
    logger.info(f"Received immediate search request: '{request.query}' with LLM choice '{request.llm_choice}'")
    
    try:
        # Run deepsearch directly
        results = await deep_search_and_synthesize(request.query, request.llm_choice)
        report_text = results["report_markdown"]
        thinking_text = results.get("thinking_markdown", "")
        sources_list = results["sources"]
        
        status = "success"
        error_msg = None
        
        # If email is specified, trigger sending as background task
        if request.email:
            background_tasks.add_task(
                send_report_email,
                to_email=request.email,
                query=request.query,
                report_markdown=report_text,
                llm_choice=request.llm_choice
            )
            
        # Log report in database
        report = SearchReport(
            task_id=None,
            query=request.query,
            llm_choice=request.llm_choice,
            thinking_markdown=thinking_text,
            report_markdown=report_text,
            sources=json.dumps(sources_list),
            sent_to_email=request.email or "None",
            status=status,
            error_message=error_msg
        )
        db.add(report)
        await db.commit()
        await db.refresh(report)
        
        return {
            "id": report.id,
            "query": report.query,
            "llm_choice": report.llm_choice,
            "thinking_markdown": report.thinking_markdown,
            "report_markdown": report.report_markdown,
            "sources": sources_list,
            "sent_to_email": report.sent_to_email,
            "created_at": format_dt_iso(report.created_at)
        }
    except Exception as e:
        logger.error(f"Immediate search failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Search failed: {str(e)}")

@app.post("/api/tasks", response_model=None)
async def create_task(request: TaskCreateRequest, db: AsyncSession = Depends(get_session)):
    """
    Creates a new scheduled search task and registers it in the background scheduler.
    """
    logger.info(f"Creating new scheduled task for query: '{request.query}'")
    
    # Validation of trigger
    from src.scheduler import parse_periodicity_trigger
    try:
        parse_periodicity_trigger(request.cron_expression)
    except ValueError as val_err:
        raise HTTPException(status_code=400, detail=str(val_err))
        
    task = SearchTask(
        query=request.query,
        llm_choice=request.llm_choice,
        email=request.email,
        cron_expression=request.cron_expression,
        is_active=True
    )
    
    db.add(task)
    await db.commit()
    await db.refresh(task)
    
    # Schedule it
    add_task_job(task)
    
    # Update next_run_at in DB
    from src.scheduler import scheduler
    job = scheduler.get_job(str(task.id))
    if job and job.next_run_time:
        task.next_run_at = make_utc_datetime(job.next_run_time)
        db.add(task)
        await db.commit()
        await db.refresh(task)
        
    return serialize_task(task)

@app.get("/api/tasks", response_model=None)
async def list_tasks(db: AsyncSession = Depends(get_session)):
    """
    Lists all scheduled tasks.
    """
    statement = select(SearchTask).order_by(SearchTask.created_at.desc())
    results = await db.execute(statement)
    tasks = results.scalars().all()
    
    # Refresh next run times dynamically based on active scheduler jobs
    from src.scheduler import scheduler
    dirty = False
    for task in tasks:
        job = scheduler.get_job(str(task.id))
        expected_next = make_utc_datetime(job.next_run_time) if job and job.next_run_time else None
        if task.next_run_at != expected_next:
            task.next_run_at = expected_next
            db.add(task)
            dirty = True
            
    if dirty:
        await db.commit()
        
    return [serialize_task(t) for t in tasks]

@app.put("/api/tasks/{task_id}", response_model=None)
async def update_task(task_id: int, request: TaskUpdateRequest, db: AsyncSession = Depends(get_session)):
    """
    Updates the scheduling parameters or query configs of a scheduled task.
    Updates the active scheduler job automatically.
    """
    logger.info(f"Updating task ID {task_id} details...")
    task = await db.get(SearchTask, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
        
    # Validation of trigger
    from src.scheduler import parse_periodicity_trigger
    try:
        parse_periodicity_trigger(request.cron_expression)
    except ValueError as val_err:
        raise HTTPException(status_code=400, detail=str(val_err))
        
    task.query = request.query
    task.llm_choice = request.llm_choice
    task.email = request.email
    task.cron_expression = request.cron_expression
    
    db.add(task)
    await db.commit()
    await db.refresh(task)
    
    # Re-apply inside scheduler if it is active
    if task.is_active:
        add_task_job(task)
        from src.scheduler import scheduler
        job = scheduler.get_job(str(task.id))
        task.next_run_at = make_utc_datetime(job.next_run_time) if job and job.next_run_time else None
        db.add(task)
        await db.commit()
        await db.refresh(task)
    else:
        remove_task_job(task.id)
        task.next_run_at = None
        db.add(task)
        await db.commit()
        await db.refresh(task)
        
    return serialize_task(task)

@app.put("/api/tasks/{task_id}/toggle", response_model=None)
async def toggle_task(task_id: int, db: AsyncSession = Depends(get_session)):
    """
    Toggles the active state of a scheduled task.
    """
    task = await db.get(SearchTask, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
        
    task.is_active = not task.is_active
    
    if task.is_active:
        add_task_job(task)
        from src.scheduler import scheduler
        job = scheduler.get_job(str(task.id))
        task.next_run_at = make_utc_datetime(job.next_run_time) if job and job.next_run_time else None
    else:
        remove_task_job(task.id)
        task.next_run_at = None
        
    db.add(task)
    await db.commit()
    await db.refresh(task)
    return serialize_task(task)

@app.delete("/api/tasks/{task_id}")
async def delete_task(task_id: int, db: AsyncSession = Depends(get_session)):
    """
    Deletes a scheduled task.
    """
    task = await db.get(SearchTask, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
        
    # Remove from scheduler
    remove_task_job(task.id)
    
    # Delete from DB
    await db.delete(task)
    await db.commit()
    return {"message": "Task successfully deleted"}

@app.post("/api/tasks/{task_id}/run")
async def run_task_manually(task_id: int, background_tasks: BackgroundTasks, db: AsyncSession = Depends(get_session)):
    """
    Triggers an immediate background execution of a scheduled task, independent of its schedule.
    """
    task = await db.get(SearchTask, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
        
    # Schedule background execution
    background_tasks.add_task(run_scheduled_search_job, task.id)
    return {"message": f"Deepsearch job triggered in background for task {task_id}."}

@app.get("/api/reports", response_model=None)
async def list_reports(db: AsyncSession = Depends(get_session)):
    """
    Lists all generated search reports.
    """
    statement = select(SearchReport).order_by(SearchReport.created_at.desc())
    results = await db.execute(statement)
    reports = results.scalars().all()
    
    # Parse sources string to JSON list of objects for frontend ease
    serialized_reports = []
    for r in reports:
        try:
            sources_list = json.loads(r.sources)
        except Exception:
            sources_list = []
            
        serialized_reports.append({
            "id": r.id,
            "task_id": r.task_id,
            "query": r.query,
            "llm_choice": r.llm_choice,
            "thinking_markdown": r.thinking_markdown,
            "report_markdown": r.report_markdown,
            "sources": sources_list,
            "sent_to_email": r.sent_to_email,
            "status": r.status,
            "error_message": r.error_message,
            "created_at": format_dt_iso(r.created_at)
        })
        
    return serialized_reports

@app.get("/api/reports/{report_id}", response_model=None)
async def get_report(report_id: int, db: AsyncSession = Depends(get_session)):
    """
    Returns a single report.
    """
    report = await db.get(SearchReport, report_id)
    if not report:
        raise HTTPException(status_code=404, detail="Report not found")
        
    try:
        sources_list = json.loads(report.sources)
    except Exception:
        sources_list = []
        
    return {
        "id": report.id,
        "task_id": report.task_id,
        "query": report.query,
        "llm_choice": report.llm_choice,
        "thinking_markdown": report.thinking_markdown,
        "report_markdown": report.report_markdown,
        "sources": sources_list,
        "sent_to_email": report.sent_to_email,
        "status": report.status,
        "error_message": report.error_message,
        "created_at": format_dt_iso(report.created_at)
    }

@app.delete("/api/reports/{report_id}")
async def delete_report(report_id: int, db: AsyncSession = Depends(get_session)):
    """
    Deletes a generated report from the history logs.
    """
    report = await db.get(SearchReport, report_id)
    if not report:
        raise HTTPException(status_code=404, detail="Report not found")
    await db.delete(report)
    await db.commit()
    return {"message": "Report successfully deleted"}

@app.post("/api/reports/batch-delete")
async def batch_delete_reports(request: BatchDeleteReportsRequest, db: AsyncSession = Depends(get_session)):
    """
    Deletes multiple generated reports from the history logs.
    """
    statement = select(SearchReport).where(SearchReport.id.in_(request.ids))
    result = await db.execute(statement)
    reports_to_delete = result.scalars().all()
    for r in reports_to_delete:
        await db.delete(r)
    await db.commit()
    return {"message": f"Successfully deleted {len(reports_to_delete)} reports"}

# Serve static frontend in production setup
frontend_dist_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "web", "dist")
if os.path.exists(frontend_dist_path):
    logger.info(f"Serving compiled SPA files from: {frontend_dist_path}")
    app.mount("/", StaticFiles(directory=frontend_dist_path, html=True), name="frontend")
else:
    logger.warning(
        f"Production frontend directory not found at '{frontend_dist_path}'. "
        "Frontend should be launched via Dev Server (npm run dev)."
    )
