"""Email adapters.

* console (default): prints the email to the server log AND writes it to backend/dev_outbox/,
  so password-reset links are easy to copy during development. Nothing is sent.
* smtp: sends through any SMTP server (set SMTP_* variables).
"""
import logging
import smtplib
import time
from dataclasses import dataclass
from email.message import EmailMessage
from pathlib import Path

from app.config import BACKEND_DIR, get_settings

log = logging.getLogger("skillcircle.email")

# In-memory copy of what was "sent"; used by the test-suite.
outbox: list["SentEmail"] = []


@dataclass
class SentEmail:
    to: str
    subject: str
    body: str


def send_email(to: str, subject: str, body: str) -> None:
    s = get_settings()
    outbox.append(SentEmail(to, subject, body))
    if len(outbox) > 200:
        del outbox[:100]
    if s.email_backend == "smtp":
        msg = EmailMessage()
        msg["From"], msg["To"], msg["Subject"] = s.email_from, to, subject
        msg.set_content(body)
        with smtplib.SMTP(s.smtp_host, s.smtp_port, timeout=10) as smtp:
            if s.smtp_use_tls:
                smtp.starttls()
            if s.smtp_username:
                smtp.login(s.smtp_username, s.smtp_password)
            smtp.send_message(msg)
        return
    # console backend
    log.warning("DEV EMAIL (not sent) to=%s subject=%s\n%s", to, subject, body)
    if s.environment != "test":
        out_dir = Path(BACKEND_DIR) / "dev_outbox"
        out_dir.mkdir(exist_ok=True)
        safe_to = "".join(c if c.isalnum() else "_" for c in to)[:60]
        (out_dir / f"{int(time.time())}_{safe_to}.txt").write_text(f"To: {to}\nSubject: {subject}\n\n{body}\n")
