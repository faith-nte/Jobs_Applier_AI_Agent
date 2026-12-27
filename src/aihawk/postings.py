"""Publication evidence is independent of the date a listing entered the tracker."""

import re
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

LONDON = ZoneInfo("Europe/London")
TABLE = """CREATE TABLE IF NOT EXISTS board_publication (
    id TEXT PRIMARY KEY REFERENCES jobs(id), published TEXT, label TEXT, observed TEXT NOT NULL
)"""


def now():
    return datetime.now(UTC)


def day(at):
    return at.astimezone(LONDON).date().isoformat()


def posted_on(label, at):
    """Use a calendar date, or the whole possible range of a rounded relative age."""
    if not isinstance(label, str) or len(label) > 120:
        return None
    value = " ".join(label.lower().split())
    if re.search(r"\bre-?posted\b", value):
        return None
    value = re.sub(r"^(?:posted|published|listed)(?: on)?[: ]+", "", value)
    if value in ("today", "just posted", "just now", "moments ago"):
        return day(at)
    if value == "yesterday":
        return (at.astimezone(LONDON).date() - timedelta(days=1)).isoformat()
    match = re.fullmatch(r"(\d{1,3})\s*(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d)(?: ago)?", value)
    if match:
        n, unit = int(match[1]), match[2][0]
        step = timedelta(seconds={"s": 1, "m": 60, "h": 3600, "d": 86400}[unit])
        latest = at.astimezone(UTC) - n * step
        earliest = latest - step + timedelta(microseconds=1)
        return day(latest) if day(latest) == day(earliest) else None
    try:
        stamp = datetime.fromisoformat(value.replace("z", "+00:00"))
        if stamp.tzinfo:
            return day(stamp) if stamp <= at else None
        if len(value) == 10:
            return stamp.date().isoformat()
    except ValueError:
        pass
    for fmt in ("%d %b %Y", "%d %B %Y", "%d/%m/%Y"):
        try:
            return datetime.strptime(value, fmt).date().isoformat()
        except ValueError:
            continue
    return None


def dates(store):
    store._db.execute(TABLE)
    return dict(store._db.execute("SELECT id,published FROM board_publication"))


def save_dates(store, rows, observed):
    store._db.execute(TABLE)
    with store._db:
        for key, raw in rows.items():
            if not isinstance(raw, str) or not raw.strip() or len(raw) > 120:
                continue
            stamp = posted_on(raw, observed)
            if not stamp and not re.search(r"\bre-?posted\b", raw, re.IGNORECASE):
                continue
            store._db.execute(
                """INSERT INTO board_publication(id,published,label,observed)
                SELECT id,?,?,? FROM jobs WHERE id=?
                ON CONFLICT(id) DO UPDATE SET published=excluded.published,
                label=excluded.label,observed=excluded.observed
                WHERE board_publication.observed<=excluded.observed
                AND (board_publication.published IS NULL OR excluded.published IS NULL
                     OR excluded.published <= board_publication.published)""",
                (stamp, raw, observed.isoformat(), key),
            )


def validated_id(store, request):
    key = request.get("id")
    if not isinstance(key, str) or not re.fullmatch(r"(?:linkedin-\d{6,16}|jobserve-[0-9A-F]{18}|indeed-[a-f0-9]{16})", key):
        raise ValueError("Unknown listing")
    row = store.get(key)
    if not row:
        raise ValueError("No such job")
    return key


def review(store, request):
    """A click means applied locally. Only a manual confirmation or receipt means submitted."""
    key = validated_id(store, request)
    db = store._db
    db.execute("""CREATE TABLE IF NOT EXISTS board_opened (
        id TEXT PRIMARY KEY REFERENCES jobs(id), previous TEXT NOT NULL
    )""")
    stamp = now().isoformat(timespec="seconds")
    with db:
        if request["action"] == "open-job":
            db.execute(
                """INSERT OR REPLACE INTO board_opened(id,previous)
                        SELECT id,status FROM jobs WHERE id=? AND status IN ('new','shortlisted','scored')""",
                (key,),
            )
            db.execute(
                """UPDATE jobs SET status='applied',updated=?
                        WHERE id=? AND status IN ('new','shortlisted','scored')""",
                (stamp, key),
            )
        else:
            db.execute(
                """UPDATE jobs SET status=(SELECT previous FROM board_opened WHERE id=?),updated=?
                        WHERE id=? AND status='applied' AND EXISTS(SELECT 1 FROM board_opened WHERE id=?)""",
                (key, stamp, key, key),
            )
            db.execute("DELETE FROM board_opened WHERE id=?", (key,))
        current = db.execute("SELECT status FROM jobs WHERE id=?", (key,)).fetchone()[0]
    return {"ok": True, "status": current}


def mark(store, request):
    """Record a manual application only when the user marks a known role."""
    key = validated_id(store, request)
    stamp = now().isoformat(timespec="seconds")
    with store._db:
        result = store._db.execute(
            """UPDATE jobs SET status='submitted',sent_at=?,updated=?,final_url=url,
            verdict='submitted',verdict_evidence='Marked applied by user'
            WHERE id=? AND status IN ('new','shortlisted','scored','applied')""",
            (stamp, stamp, key),
        )
    return {"ok": True, "marked": result.rowcount == 1}
