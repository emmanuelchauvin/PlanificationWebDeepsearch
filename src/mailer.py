import os
import asyncio
import logging
import smtplib
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from dotenv import load_dotenv, find_dotenv
import markdown

logger = logging.getLogger("mailer")

# Load environment variables
load_dotenv(find_dotenv(), override=True)

def _send_email_sync(to_email: str, subject: str, html_content: str, text_content: str) -> bool:
    """Synchronous sending logic to be executed in a separate thread."""
    smtp_host = os.getenv("SMTP_HOST")
    smtp_port = os.getenv("SMTP_PORT")
    smtp_username = os.getenv("SMTP_USERNAME")
    smtp_password = os.getenv("SMTP_PASSWORD")
    smtp_from = os.getenv("SMTP_FROM_EMAIL") or smtp_username

    if not smtp_host or not smtp_port:
        logger.warning(
            "SMTP configuration is missing (SMTP_HOST or SMTP_PORT not defined). "
            "Skipping email delivery. Report is saved in the dashboard history."
        )
        return False

    try:
        port = int(smtp_port)
    except ValueError:
        logger.error(f"Invalid SMTP port: {smtp_port}")
        return False

    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = smtp_from
    msg["To"] = to_email

    # Attach text and html parts
    part1 = MIMEText(text_content, "plain", "utf-8")
    part2 = MIMEText(html_content, "html", "utf-8")
    msg.attach(part1)
    msg.attach(part2)

    try:
        # Check port for SSL vs STARTTLS
        if port == 465:
            server = smtplib.SMTP_SSL(smtp_host, port, timeout=10.0)
        else:
            server = smtplib.SMTP(smtp_host, port, timeout=10.0)
            server.ehlo()
            if port == 587 or server.has_extn("STARTTLS"):
                server.starttls()
                server.ehlo()

        if smtp_username and smtp_password:
            server.login(smtp_username, smtp_password)

        server.sendmail(smtp_from, [to_email], msg.as_string())
        server.quit()
        logger.info(f"Successfully sent report email to: {to_email}")
        return True
    except Exception as e:
        logger.error(f"Failed to send email to {to_email}: {e}", exc_info=True)
        return False

async def send_report_email(to_email: str, query: str, report_markdown: str, llm_choice: str) -> bool:
    """
    Converts markdown report to HTML and sends it asynchronously.
    Runs smtplib operations in a background thread to prevent blocking the main event loop.
    """
    if not to_email or "@" not in to_email:
        logger.warning(f"Skipping email delivery: invalid email address '{to_email}'")
        return False

    # Convert markdown to html
    try:
        # Use markdown extensions for better output (tables, code fences, etc.)
        html_report = markdown.markdown(
            report_markdown, 
            extensions=['fenced_code', 'tables', 'codehilite']
        )
    except Exception as e:
        logger.error(f"Failed to parse markdown: {e}")
        html_report = report_markdown.replace("\n", "<br>")

    # Construct premium HTML email body
    email_html = f"""<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <style>
        body {{
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            color: #2d3748;
            line-height: 1.6;
            margin: 0;
            padding: 0;
            background-color: #f7fafc;
        }}
        .container {{
            max-width: 800px;
            margin: 20px auto;
            background: #ffffff;
            padding: 40px;
            border-radius: 12px;
            box-shadow: 0 4px 6px rgba(0, 0, 0, 0.05);
            border: 1px solid #e2e8f0;
        }}
        .header {{
            border-bottom: 2px solid #6b46c1;
            padding-bottom: 20px;
            margin-bottom: 30px;
        }}
        .header h1 {{
            color: #1a202c;
            font-size: 24px;
            margin: 0 0 10px 0;
        }}
        .meta-badge {{
            display: inline-block;
            background: #faf5ff;
            color: #6b46c1;
            border: 1px solid #e9d8fd;
            padding: 4px 12px;
            border-radius: 20px;
            font-size: 12px;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.05em;
        }}
        .report-content {{
            font-size: 16px;
            color: #2d3748;
        }}
        .report-content h1 {{ font-size: 22px; color: #1a202c; margin-top: 24px; }}
        .report-content h2 {{ font-size: 20px; color: #2d3748; border-bottom: 1px solid #edf2f7; padding-bottom: 8px; margin-top: 24px; }}
        .report-content h3 {{ font-size: 18px; color: #4a5568; margin-top: 20px; }}
        .report-content p {{ margin: 0 0 16px 0; }}
        .report-content ul, .report-content ol {{ margin: 0 0 16px 0; padding-left: 24px; }}
        .report-content li {{ margin-bottom: 6px; }}
        .report-content code {{
            background-color: #f7fafc;
            padding: 2px 6px;
            border-radius: 4px;
            font-family: SFMono-Regular, Consolas, "Liberation Mono", Menlo, monospace;
            font-size: 14px;
            color: #805ad5;
        }}
        .report-content pre {{
            background-color: #1a202c;
            color: #f7fafc;
            padding: 16px;
            border-radius: 8px;
            overflow-x: auto;
            border: 1px solid #edf2f7;
            margin-bottom: 16px;
        }}
        .report-content pre code {{
            background-color: transparent;
            padding: 0;
            border-radius: 0;
            color: inherit;
        }}
        .report-content table {{
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 16px;
        }}
        .report-content th, .report-content td {{
            padding: 12px;
            text-align: left;
            border-bottom: 1px solid #e2e8f0;
        }}
        .report-content th {{
            background-color: #f7fafc;
            font-weight: 600;
        }}
        .footer {{
            margin-top: 40px;
            border-top: 1px solid #e2e8f0;
            padding-top: 20px;
            font-size: 12px;
            color: #a0aec0;
            text-align: center;
        }}
        a {{
            color: #6b46c1;
            text-decoration: none;
        }}
        a:hover {{
            text-decoration: underline;
        }}
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>Rapport de Recherche Web Profonde</h1>
            <p style="margin: 5px 0; color: #718096; font-size: 15px;"><strong>Requête :</strong> "{query}"</p>
            <span class="meta-badge">Modèle : {llm_choice}</span>
        </div>
        <div class="report-content">
            {html_report}
        </div>
        <div class="footer">
            <p>Cet email a été envoyé automatiquement suite à votre planification de recherche.</p>
            <p>&copy; 2026 Web Deepsearch - Antigravity Systems.</p>
        </div>
    </div>
</body>
</html>
"""

    text_body = (
        f"Rapport de Recherche Web Profonde\n"
        f"================================\n"
        f"Requête : {query}\n"
        f"Modèle : {llm_choice}\n\n"
        f"{report_markdown}\n\n"
        f"---\n"
        f"Cet email a été envoyé automatiquement. Web Deepsearch."
    )

    subject = f"[Deepsearch] Rapport : {query[:40]}"
    if len(query) > 40:
        subject += "..."

    # Dispatch to asyncio.to_thread
    success = await asyncio.to_thread(
        _send_email_sync, 
        to_email, 
        subject, 
        email_html, 
        text_body
    )
    return success
