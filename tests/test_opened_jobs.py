from contextlib import closing

import pytest

from aihawk.chrome_scan import ingest
from aihawk.store import Store


def test_click_to_apply_and_restore(tmp_path):
    role = {"title": "AI Consultant", "url": "https://www.linkedin.com/jobs/view/1234567890/", "posting": "Today", "easyApply": True}
    batch = {"source": "linkedin", "jobs": [role], "todayOnly": True}
    path = tmp_path / "test"
    with closing(Store(path)) as store:
        key = ingest(store, batch)["roles"][0]["id"]
        store.set_status(key, "shortlisted")
        for _ in range(2):
            assert ingest(store, {"action": "open-job", "id": key})["status"] == "applied"
        assert not ingest(store, {"action": "list"})["roles"]
        assert ingest(store, {"action": "history"})["total"] == 1
        assert ingest(store, {"action": "history"})["roles"][0]["byClick"]
        assert not store.sent()
    with closing(Store(path)) as store:
        assert not ingest(store, batch)["roles"]
        assert ingest(store, {"action": "restore-job", "id": key})["status"] == "shortlisted"
        assert ingest(store, {"action": "history"})["total"] == 0
        assert ingest(store, batch)["added"] == 0
        ingest(store, {"action": "open-job", "id": key})
        assert ingest(store, {"action": "mark-applied", "id": key})["marked"]
        assert ingest(store, {"action": "restore-job", "id": key})["status"] == "submitted"
        assert ingest(store, {"action": "open-job", "id": key})["status"] == "submitted"
        assert not ingest(store, batch)["roles"]
        history = ingest(store, {"action": "history"})
        assert history["total"] == 1 and not history["roles"][0].get("byClick")


def test_strict_gate(tmp_path):
    url = "https://www.linkedin.com/jobs/view/"
    with closing(Store(tmp_path / "tracker")) as store:
        for i, attrs in enumerate([{}, {"easyApply": "true"}, {"external": True, "easyApply": True}, {"applied": True, "easyApply": True}]):
            job = dict(attrs, url=url + str(1234567890 + i) + "/", title="Engineer")
            assert not ingest(store, {"source": "linkedin", "easyOnly": False, "jobs": [job]})["added"]
        with pytest.raises(ValueError):
            ingest(store, {"action": "confirm", "ref": "1234567890", "evidence": "sent", "title": "Not scanned"})
        assert store._db.execute("SELECT count(*) FROM jobs").fetchone()[0] == 0
