import json
import struct
from contextlib import closing
from io import BytesIO

import pytest

from aihawk.chrome_scan import ingest, receive
from aihawk.store import Store


def batch(*jobs):
    return {"source": "linkedin", "jobs": [dict(row,easyApply=True) for row in jobs]}


def test_scan_dedupe_and_history(tmp_path):
    job = {"title": "AI Engineer", "url": "https://www.linkedin.com/jobs/view/1234567890/"}
    applied = dict(job, url="https://www.linkedin.com/jobs/view/1234567891/", applied=True)
    with closing(Store(tmp_path / "db")) as store:
        result = ingest(store, batch(job, job, applied))
        assert result == {"ok": True, "total": 2, "added": 1, "skipped": 1, "roles": [job]}
        assert ingest(store, batch(job))["added"] == 0
        store.set_status("linkedin-1234567890", "submitted")
        assert not ingest(store, batch(job))["roles"]
        assert store.get("linkedin-1234567890").status == "submitted"


def test_jobserve_import(tmp_path):
    ref = "ABCD12345678901234"
    job = {"url": "https://www.jobserve.com/gb/en/search-jobs-in-UK/Developer-" + ref + "/", "title": "Developer"}
    with closing(Store(tmp_path / "db")) as store:
        ingest(store, {"source": "jobserve", "jobs": [job]})
        store.set_status("jobserve-" + ref, "unconfirmed")
        assert not ingest(store, {"source": "jobserve", "jobs": [job]})["roles"]


def test_untrusted_link(tmp_path):
    with closing(Store(tmp_path / "db")) as store, pytest.raises(ValueError):
        ingest(store, batch({"url": "https://www.linkedin.com.other/jobs/view/1234567890/", "title": "Fake"}))


def test_framing():
    raw = json.dumps(batch()).encode()
    assert receive(BytesIO(struct.pack("=I", len(raw)) + raw)) == batch()
    with pytest.raises(ValueError):
        receive(BytesIO(struct.pack("=I", len(raw) + 1) + raw))
