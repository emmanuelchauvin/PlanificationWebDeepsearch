import datetime
import json
import logging
from typing import Optional
from sqlmodel import select
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger
from apscheduler.triggers.interval import IntervalTrigger

from src.models import async_session_maker, SearchTask, SearchReport

logger = logging.getLogger("scheduler")

# Create global AsyncIOScheduler
scheduler = AsyncIOScheduler()

def make_utc_datetime(dt: Optional[datetime.datetime]) -> Optional[datetime.datetime]:
    """Helper to convert a timezone-aware datetime to timezone-naive UTC for SQLite compatibility."""
    if dt is None:
        return None
    if dt.tzinfo is not None:
        return dt.astimezone(datetime.timezone.utc).replace(tzinfo=None)
    return dt

def parse_periodicity_trigger(expression: str):
    """
    Parses a scheduling expression.
    - If it starts with "weeks:", parses as week-based trigger (e.g. weeks:2:mon:10:00).
    - If it has 5 parts (separated by spaces), treats it as a standard cron expression.
    - Otherwise, parses it as an interval (in seconds, minutes, hours, or days).
    """
    expression = expression.strip()
    
    # 1. Custom N-weeks trigger (e.g., weeks:2:mon:10:00)
    if expression.lower().startswith("weeks:"):
        try:
            parts = expression.split(":")
            # Format: weeks:N:day_of_week:hour:minute
            weeks_count = int(parts[1])
            day_of_week = parts[2].lower() # mon, tue, wed, thu, fri, sat, sun
            
            # Map day name to 3 letter abbreviation if full name was passed
            day_map = {
                "lundi": "mon", "mardi": "tue", "mercredi": "wed", "jeudi": "thu", "vendredi": "fri", "samedi": "sat", "dimanche": "sun",
                "monday": "mon", "tuesday": "tue", "wednesday": "wed", "thursday": "thu", "friday": "fri", "saturday": "sat", "sunday": "sun",
                "mon": "mon", "tue": "tue", "wed": "wed", "thu": "thu", "fri": "fri", "sat": "sat", "sun": "sun"
            }
            mapped_day = day_map.get(day_of_week, day_of_week[:3])
            
            time_part = parts[3:]
            hour = int(time_part[0])
            minute = int(time_part[1])
            
            logger.info(f"Setting N-weeks trigger: every {weeks_count} weeks on {mapped_day} at {hour:02d}:{minute:02d}")
            # week="*/N" in APScheduler triggers every N weeks
            return CronTrigger(week=f"*/{weeks_count}", day_of_week=mapped_day, hour=hour, minute=minute)
        except Exception as e:
            logger.error(f"Error parsing weeks schedule '{expression}': {e}")
            raise ValueError(f"Format de planification invalide: {e}. Attendu: weeks:N:jour:heure:minute")

    # 1.5 Custom N-hours trigger (e.g., hours:3)
    if expression.lower().startswith("hours:"):
        try:
            parts = expression.split(":")
            hours_count = int(parts[1])
            logger.info(f"Setting N-hours trigger: every {hours_count} hours")
            return IntervalTrigger(hours=hours_count)
        except Exception as e:
            logger.error(f"Error parsing hours schedule '{expression}': {e}")
            raise ValueError(f"Format d'intervalle d'heures invalide. Attendu: hours:N")

    # 1.6 Custom N-minutes trigger (e.g., minutes:15)
    if expression.lower().startswith("minutes:"):
        try:
            parts = expression.split(":")
            minutes_count = int(parts[1])
            logger.info(f"Setting N-minutes trigger: every {minutes_count} minutes")
            return IntervalTrigger(minutes=minutes_count)
        except Exception as e:
            logger.error(f"Error parsing minutes schedule '{expression}': {e}")
            raise ValueError(f"Format d'intervalle de minutes invalide. Attendu: minutes:N")

    # 2. Cron Expression Check
    if len(expression.split()) >= 5:
        try:
            return CronTrigger.from_crontab(expression)
        except Exception as e:
            logger.error(f"Error parsing cron tab expression '{expression}': {e}")
            raise ValueError(f"Invalid cron expression: {e}")
            
    # 3. Interval Check (e.g., 60, 60s, 5m, 1h, 2d)
    try:
        if expression.endswith("s"):
            seconds = int(expression[:-1])
        elif expression.endswith("m"):
            seconds = int(expression[:-1]) * 60
        elif expression.endswith("h"):
            seconds = int(expression[:-1]) * 3600
        elif expression.endswith("d"):
            seconds = int(expression[:-1]) * 86400
        else:
            seconds = int(expression)
        return IntervalTrigger(seconds=seconds)
    except Exception as e:
        logger.error(f"Error parsing interval expression '{expression}': {e}")
        # Default to 1 hour if parsing fails
        return IntervalTrigger(hours=1)

async def run_scheduled_search_job(task_id: int):
    """
    Executes a scheduled deep search job.
    Fetches the task, executes deepsearch + synthesis, sends mail, and logs the report.
    """
    logger.info(f"Triggering background Search Job for Task ID: {task_id}")
    
    async with async_session_maker() as session:
        # Retrieve the task from the database
        task = await session.get(SearchTask, task_id)
        if not task:
            logger.error(f"Task ID {task_id} not found in database. Removing job.")
            remove_task_job(task_id)
            return
            
        if not task.is_active:
            logger.warning(f"Task ID {task_id} is inactive but triggered. Skipping.")
            remove_task_job(task_id)
            return

        # Perform the actual web search and synthesis
        from src.deepsearch import deep_search_and_synthesize
        from src.mailer import send_report_email

        logger.info(f"Executing deepsearch query: '{task.query}' using LLM: {task.llm_choice}")
        try:
            results = await deep_search_and_synthesize(task.query, task.llm_choice)
            report_text = results["report_markdown"]
            thinking_text = results.get("thinking_markdown")
            sources_list = results["sources"]
            status = "success"
            error_msg = None
        except Exception as e:
            logger.error(f"Execution failed for Task ID {task_id}: {e}", exc_info=True)
            report_text = f"# Deepsearch Job Failure\n\nFailed to run search for query: {task.query}.\n\n**Error:** `{str(e)}`"
            thinking_text = None
            sources_list = []
            status = "error"
            error_msg = str(e)

        # Attempt to email report
        email_success = False
        if status == "success":
            try:
                email_success = await send_report_email(
                    to_email=task.email,
                    query=task.query,
                    report_markdown=report_text,
                    llm_choice=task.llm_choice
                )
                if not email_success:
                    status = "warning"
                    error_msg = "Search completed, but email delivery skipped/failed."
            except Exception as mail_err:
                logger.error(f"Email error for Task ID {task_id}: {mail_err}")
                status = "warning"
                error_msg = f"Email delivery failed: {str(mail_err)}"

        # Save the report in the database with chain of thought
        report = SearchReport(
            task_id=task.id,
            query=task.query,
            llm_choice=task.llm_choice,
            thinking_markdown=thinking_text,
            report_markdown=report_text,
            sources=json.dumps(sources_list),
            sent_to_email=task.email,
            status=status,
            error_message=error_msg
        )
        session.add(report)

        # Update the task status (last run and next run times)
        task.last_run_at = datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)
        
        # Look up job in scheduler to find next run time
        job = scheduler.get_job(str(task.id))
        if job and job.next_run_time:
            task.next_run_at = make_utc_datetime(job.next_run_time)
        else:
            task.next_run_at = None

        await session.commit()
        logger.info(f"Completed Job for Task ID: {task_id}. Report saved with status: {status}")

def add_task_job(task: SearchTask):
    """
    Schedules or updates a task job in the background scheduler.
    """
    job_id = str(task.id)
    
    # Remove existing job if it already exists to avoid conflict
    if scheduler.get_job(job_id):
        scheduler.remove_job(job_id)
        
    if not task.is_active:
        return
        
    try:
        trigger = parse_periodicity_trigger(task.cron_expression)
        scheduler.add_job(
            run_scheduled_search_job,
            trigger=trigger,
            args=[task.id],
            id=job_id,
            replace_existing=True,
            misfire_grace_time=3600
        )
        logger.info(f"Scheduled task {task.id} with periodicity: '{task.cron_expression}'")
    except Exception as e:
        logger.error(f"Failed to schedule job for task {task.id}: {e}")

def remove_task_job(task_id: int):
    """
    Removes a task job from the background scheduler.
    """
    job_id = str(task_id)
    if scheduler.get_job(job_id):
        scheduler.remove_job(job_id)
        logger.info(f"Removed task job {task_id} from scheduler.")

async def start_scheduler():
    """
    Initializes and starts the APScheduler manager.
    Loads all active tasks from the SQLite database and adds them to the scheduler pool.
    """
    if scheduler.running:
        logger.warning("Scheduler is already running.")
        return
        
    # Start scheduler
    scheduler.start()
    logger.info("APScheduler started successfully.")
    
    # Load tasks from SQLite
    async with async_session_maker() as session:
        statement = select(SearchTask).where(SearchTask.is_active == True)
        results = await session.execute(statement)
        active_tasks = results.scalars().all()
        
        logger.info(f"Loading {len(active_tasks)} active tasks from DB into scheduler...")
        for task in active_tasks:
            add_task_job(task)
            
            # Update next_run_at in DB based on loaded job
            job = scheduler.get_job(str(task.id))
            if job and job.next_run_time:
                task.next_run_at = make_utc_datetime(job.next_run_time)
                session.add(task)
        
        await session.commit()

async def shutdown_scheduler():
    """
    Stops the APScheduler manager.
    """
    if scheduler.running:
        scheduler.shutdown()
        logger.info("APScheduler stopped successfully.")
