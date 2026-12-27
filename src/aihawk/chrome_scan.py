"""One local Chrome native message per click. No server, account access or submissions."""

import json
import os
import re
import struct
import sys
from contextlib import closing
from urllib.parse import urlparse

from aihawk import easy_apply, postings
from aihawk.database import Job
from aihawk.jobserve import HOME, reference
from aihawk.store import Store

HOST = "local.aihawk.scan"
MAX_BYTES = 512 * 1024


def listing(source, row):
    if not isinstance(row, dict):
        raise TypeError("Invalid row")
    title, url = row.get("title"), row.get("url")
    if not isinstance(url, str) or len(url) > 1024 or not isinstance(title, str):
        raise ValueError("Invalid fields")
    title = " ".join(title.split())[:180]
    if not title or any(ord(c) < 32 for c in url + title):
        raise ValueError("Unexpected characters")
    if source == "linkedin":
        match = re.fullmatch(r"https://www\.linkedin\.com/jobs/view/([0-9]{6,16})/", url)
        ref = match[1] if match else None
    elif source == "indeed":
        match = re.fullmatch(r"https://uk\.indeed\.com/viewjob\?jk=([0-9a-f]{16})", url)
        ref = match[1] if match else None
    elif source == "jobserve":
        ref = reference(url)
        if urlparse(url).query or urlparse(url).fragment:
            raise ValueError("Unexpected query")
    else:
        raise ValueError("Unknown source")
    if not ref:
        raise ValueError("Unexpected listing address")
    return Job(source + "-" + ref, "", title, "", url, url, "")


def saved_jobs(store, opened=False):
    dates = postings.dates(store)
    roles = []
    stages = ("opened",) if opened else ("new", "shortlisted", "scored")
    for status in stages:
        for entry in reversed(store.with_status(status)):
            job = entry.job
            source = job.id.partition("-")[0]
            if source not in ("linkedin", "jobserve", "indeed"):
                continue
            try:
                verified = listing(source, {"title": job.title, "url": job.url})
            except (TypeError, ValueError):
                continue
            if verified.id != job.id:
                continue
            title = verified.title
            if re.fullmatch(r"Share (negative|positive) feedback", title, re.IGNORECASE):
                title = "Title unavailable · " + job.id.partition("-")[2]
            roles.append({"source": source, "title": title, "url": job.url, "id": job.id, "posted": dates.get(job.id)})
    return roles


def ingest(store, request):
    if request.get("action") == "lookup":
        result = easy_apply.handle(store, request)
        result["posted"] = postings.dates(store).get("linkedin-" + request["ref"])
        result["today"] = postings.day(postings.now())
        return result
    if request.get("action") in ("open-job","restore-job"):
        return postings.review(store, request)
    if request.get("action") == "mark-applied":
        return postings.mark(store, request)
    if request.get("action") in ("lookup", "confirm", "cv", "answers", "save-answers"):
        return easy_apply.handle(store, request)
    if request.get("action") in ("list", "history","opened"):
        roles = easy_apply.history(store) if request["action"] == "history" else saved_jobs(store, opened=request["action"] == "opened")
        start = request.get("offset", 0)
        if type(start) is not int or start < 0:
            raise ValueError("Invalid offset")
        return {"ok": True, "roles": roles[start : start + 200], "total": len(roles)}

    rows = request.get("jobs")
    if not isinstance(rows, list) or not 1 <= len(rows) <= 200:
        raise ValueError("Invalid batch")
    jobs = {}
    applied = set()
    labels = {}
    for row in rows:
        job = listing(request.get("source"), row)
        jobs.setdefault(job.id, job)
        if row.get("posting"):
            labels[job.id] = row["posting"]
        if row.get("applied") is True:
            applied.add(job.id)
    candidates = [job for key, job in jobs.items() if key not in applied]
    added = store.add_all(candidates) if candidates else 0
    observed = postings.now()
    today = postings.day(observed)
    if labels:
        postings.save_dates(store, labels, observed)
    dates = postings.dates(store)
    roles = []
    for job in candidates:
        existing = store.get(job.id)
        if existing and existing.status in {"new", "shortlisted", "scored"}:
            output = {"title": job.title, "url": job.url}
            if request.get("todayOnly"):
                if dates.get(job.id) != today:
                    continue
                output["posted"] = today
                output["id"] = job.id
            roles.append(output)
    return {"ok": True, "total": len(jobs), "added": added, "skipped": len(jobs) - len(roles), "roles": roles}


def receive(stream):
    header = stream.read(4)
    if len(header) != 4:
        raise ValueError("Missing header")
    size = struct.unpack("=I", header)[0]
    if not 0 < size <= MAX_BYTES:
        raise ValueError("Unexpected length")
    data = stream.read(size)
    if len(data) != size:
        raise ValueError("Incomplete request")
    request = json.loads(data)
    if not isinstance(request, dict):
        raise TypeError("Expected object")
    return request


def main():
    os.umask(0o077)
    try:
        request = receive(sys.stdin.buffer)
        with closing(Store(HOME / "data/jobs.db")) as store:
            response = ingest(store, request)
    except (ValueError, TypeError):
        response = {"ok": False, "error": "Unrecognised listing. Check the search tab and try again."}
    except Exception:  # noqa: BLE001 - return a generic error without exposing private paths
        response = {"ok": False, "error": "Could not save jobs. Check the local tracker and try again."}
    payload = json.dumps(response, ensure_ascii=False).encode()
    sys.stdout.buffer.write(struct.pack("=I", len(payload)) + payload)
    sys.stdout.buffer.flush()


if __name__ == "__main__":
    main()
