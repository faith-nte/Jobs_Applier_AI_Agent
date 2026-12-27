from contextlib import closing
from datetime import UTC, datetime, timedelta

import pytest

from aihawk import postings
from aihawk.chrome_scan import ingest
from aihawk.store import Store

DATE = datetime(2026, 12, 27, 0, 20, tzinfo=UTC)


@pytest.mark.parametrize(
    ("label", "expected"),
    [
        ("Today", "2026-12-27"),
        ("Posted 14 minutes ago", "2026-12-27"),
        ("20 minutes ago", None),
        ("1 hour ago", "2026-12-26"),
        ("1 day ago", None),
        ("Reposted 5 minutes ago", None),
        ("Last 24 hours", None),
        ("27 Dec 2026", "2026-12-27"),
        ("2026-12-27T00:15:00Z", "2026-12-27"),
        ("27/12/2026", "2026-12-27"),
        ("28/13/2026", None),
        ("", None),
    ],
)
def test_date_labels(label, expected):
    assert postings.posted_on(label, DATE) == expected


def test_local_midnight():
    summer = datetime(2026, 7, 2, 23, 30, tzinfo=UTC)
    assert postings.posted_on("2026-07-02T23:05:00Z", summer) == "2026-07-03"
    assert postings.posted_on("1 hour ago", summer) == "2026-07-02"


def test_manual_scan_and_tracking(tmp_path, monkeypatch):
    monkeypatch.setattr(postings, "now", lambda: DATE)
    job = {"title": "AI Developer", "url": "https://www.linkedin.com/jobs/view/1234567890/"}
    batch = {"source": "linkedin", "jobs": [job], "todayOnly": True}
    with closing(Store(tmp_path / "jobs.db")) as store:
        assert not ingest(store, batch)["roles"]
        job["posting"] = "Today"
        response = ingest(store, batch)
        assert len(response["roles"]) == 1 and response["added"] == 0
        job["posting"] = "Reposted 1 minute ago"
        assert not ingest(store, batch)["roles"]
        monkeypatch.setattr(postings, "now", lambda: DATE + timedelta(days=1))
        job["posting"] = "5 minutes ago"
        second = dict(job, url="https://www.linkedin.com/jobs/view/1234567891/")
        assert ingest(store, dict(batch, jobs=[second]))["roles"]
        request = {"action": "mark-applied", "id": "linkedin-1234567891"}
        assert ingest(store, request)["marked"]
        assert not ingest(store, request)["marked"]
        assert not ingest(store, dict(batch, jobs=[second]))["roles"]
        assert ingest(store, {"action": "history"})["total"] == 1


def test_indeed_ids_and_rollover(tmp_path, monkeypatch):
    monkeypatch.setattr(postings, "now", lambda: DATE)
    items = [{"title": "Data Engineer", "url": "https://uk.indeed.com/viewjob?jk=" + str(i) * 16, "posting": "Today"} for i in [1, 2]]
    with closing(Store(tmp_path / "db")) as store:
        batch = {"source": "indeed", "jobs": items, "todayOnly": True}
        assert ingest(store, batch)["added"] == 2
        assert len(ingest(store, batch)["roles"]) == 2
        monkeypatch.setattr(postings, "now", lambda: DATE + timedelta(days=1))
        old = dict(batch, jobs=[dict(item, posting="") for item in items])
        assert not ingest(store, old)["roles"]
        assert len(ingest(store, {"action": "list"})["roles"]) == 2


def test_history_and_day_gate(tmp_path, monkeypatch):
    monkeypatch.setattr(postings, "now", lambda: DATE)
    with closing(Store(tmp_path / "jobs.db")) as store:
        job = {"title": "FDE", "url": "https://www.linkedin.com/jobs/view/9876543210/"}
        batch = {"source": "linkedin", "jobs": [job], "todayOnly": True}
        ingest(store, batch)
        lookup = {"action": "lookup", "ref": "9876543210"}
        assert ingest(store, lookup)["posted"] is None
        listing = ingest(store, {"action": "list"})["roles"][0]
        assert listing["posted"] is None
        ingest(store, dict(batch, jobs=[dict(job, posting="Today")]))
        assert ingest(store, lookup)["posted"] == ingest(store, lookup)["today"]
        monkeypatch.setattr(postings, "now", lambda: DATE + timedelta(days=1))
        assert ingest(store, lookup)["posted"] != ingest(store, lookup)["today"]


def test_jobserve_already_submitted(tmp_path):
    key = "ABCDEF0123456789AB"
    job = {"url": "https://www.jobserve.com/gb/en/search-jobs-in-UK/Developer-" + key + "/", "title": "Developer", "posting": "Today"}
    with closing(Store(tmp_path / "data")) as store:
        ingest(store, {"source": "jobserve", "jobs": [job]})
        store.set_status("jobserve-" + key, "submitted")
        assert not ingest(store, {"action": "mark-applied", "id": "jobserve-" + key})["marked"]
        assert not ingest(store, {"source": "jobserve", "todayOnly": True, "jobs": [job]})["roles"]
