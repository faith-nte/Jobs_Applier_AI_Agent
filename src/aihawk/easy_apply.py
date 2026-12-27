"""Local-only LinkedIn Easy Apply operations for the Chrome receiver."""

import base64
import hashlib
import json
import os
import re
import tempfile
from datetime import UTC, datetime
from pathlib import Path

from aihawk.database import Job
from aihawk.jobserve import HOME

PART = 480 * 1024
NOT_REVIEWABLE = {"submitted", "unconfirmed", "uncertain", "pending"}
CONFIRMATIONS = {"sent", "submitted", "received", "applied"}


def clean(value: str, limit: int) -> str:
    if not isinstance(value, str) or len(value) > limit:
        raise ValueError("Invalid field")
    return " ".join(value.split())


def master(home: Path):
    path = (home / json.loads((home / "local.json").read_text())["cv"]).resolve(strict=True)
    if path.suffix.lower() != ".pdf" or not 0 < path.stat().st_size <= 2 * 1024 * 1024:
        raise ValueError("Expected a PDF up to 2 MiB")
    return path


def settings(home, request):
    path = home / "approved.json"
    if request["action"] == "save-answers":
        rows = request.get("answers")
        if not isinstance(rows, list) or len(rows) > 60:
            raise ValueError("Invalid answers")
        values = {}
        for row in rows:
            question = clean(row["question"], 300).rstrip(" *").casefold()
            answer = clean(row["answer"], 300)
            if not question or not answer or question in values:
                raise ValueError("Blank or duplicate answer")
            values[question] = answer
        with tempfile.NamedTemporaryFile(mode="w", dir=home, delete=False) as tmp:
            json.dump(values, tmp)
        os.replace(tmp.name, path)
    return {"ok": True, "answers": json.loads(path.read_text()) if path.exists() else {}, "cv": master(home).name}


def handle(store, request, home=HOME):
    action = request["action"]
    if action in ("answers", "save-answers"):
        return settings(home, request)
    ref = request.get("ref")
    if not isinstance(ref, str) or not re.fullmatch("[0-9]{6,16}", ref):
        raise ValueError("Invalid LinkedIn reference")
    key = "linkedin-" + ref
    url = f"https://www.linkedin.com/jobs/view/{ref}/"
    existing = store.get(key)
    if action == "lookup":
        return {"ok": True, "status": existing.status if existing else "untracked", "blocked": bool(existing and existing.status in NOT_REVIEWABLE)}
    if action == "confirm":
        if request.get("evidence") not in CONFIRMATIONS:
            raise ValueError("Missing confirmation")
        title = clean(request.get("title"), 180)
        company = clean(request.get("company", ""), 160)
        if not title:
            raise ValueError("Missing job title")
        if not existing:
            store.add(Job(key, company, title, "", url, url, ""))
        now = datetime.now(UTC).isoformat(timespec="seconds")
        with store._db:
            result = store._db.execute(
                """UPDATE jobs SET status='submitted', sent_at=?, updated=?, final_url=?,
                   verdict='submitted', verdict_evidence=?, title=?, company=COALESCE(NULLIF(?,''),company)
                   WHERE id=? AND url=? AND status!='submitted'""",
                (now, now, url, "LinkedIn: " + request["evidence"], title, company, key, url),
            )
        item = store.get(key)
        if not item or item.status != "submitted":
            raise ValueError("Ambiguous listing")
        return {"ok": True, "recorded": result.rowcount == 1}
    if action == "cv":
        if existing and existing.status in NOT_REVIEWABLE:
            raise ValueError("Duplicate")
        path = master(home)
        data = path.read_bytes()
        offset = request.get("offset", 0)
        if not data.startswith(b"%PDF-") or type(offset) is not int or not 0 <= offset < len(data) or offset % PART:
            raise ValueError("Invalid PDF request")
        return {
            "ok": True,
            "name": path.name,
            "size": len(data),
            "digest": hashlib.sha256(data).hexdigest(),
            "chunk": base64.b64encode(data[offset : offset + PART]).decode("ascii"),
        }
    raise ValueError("Unknown action")


def history(store):
    confirmed = [
        {
            "source": row.job.id.partition("-")[0],
            "title": row.job.title,
            "url": row.job.url,
            "company": row.job.company,
            "date": row.proof.at,
        }
        for row in store.sent()
        if row.status == "submitted" and row.job.id.startswith(("linkedin-", "jobserve-", "indeed-"))
    ]

    click_times = dict(store._db.execute("SELECT id,updated FROM jobs WHERE status='applied'"))
    clicked = [
        {
            "source": row.job.id.partition("-")[0],
            "id": row.job.id,
            "byClick": True,
            "title": row.job.title,
            "url": row.job.url,
            "company": row.job.company,
            "date": click_times[row.job.id],
        }
        for row in store.with_status("applied")
        if row.job.id.startswith("linkedin-")
    ]
    return sorted(confirmed + clicked, key=lambda item: item["date"] or "", reverse=True)
