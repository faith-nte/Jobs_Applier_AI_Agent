from contextlib import closing

import pytest

from aihawk.chrome_scan import ingest
from aihawk.store import Store


@pytest.mark.parametrize(
    ("board", "url"),
    [
        ("linkedin", "https://www.linkedin.com/jobs/view/1234567890/"),
        ("jobserve", "https://www.jobserve.com/gb/en/search-jobs-in-UK/Developer-ABCDEF0123456789AB/"),
        ("indeed", "https://uk.indeed.com/viewjob?jk=1234567890abcdef"),
    ],
)
def test_review_cycle(tmp_path, board, url):
    batch = {"source": board, "jobs": [{"title": "AI Developer", "url": url, "posting": "Today"}], "todayOnly": True}
    path = tmp_path / "tracker"
    with closing(Store(path)) as store:
        role = ingest(store, batch)["roles"][0]
        assert role["id"] == ingest(store, {"action": "list"})["roles"][0]["id"]
        key = role["id"]
        store.set_status(key, "shortlisted")
        for _ in range(2):
            assert ingest(store, {"action": "open-job", "id": key})["status"] == "opened"
        assert not ingest(store, {"action": "list"})["roles"]
        assert ingest(store, {"action": "history"})["total"] == 0
    with closing(Store(path)) as store:
        assert not ingest(store, batch)["roles"]
        assert ingest(store, {"action": "opened"})["total"] == 1
        assert ingest(store, {"action": "restore-job", "id": key})["status"] == "shortlisted"
        assert ingest(store, batch)["added"] == 0
        ingest(store, {"action": "open-job", "id": key})
        assert ingest(store, {"action": "mark-applied", "id": key})["marked"]
        assert ingest(store, {"action": "restore-job", "id": key})["status"] == "submitted"
        assert ingest(store, {"action": "open-job", "id": key})["status"] == "submitted"
        assert not ingest(store, batch)["roles"]
        assert ingest(store, {"action": "opened"})["total"] == 0
        assert ingest(store, {"action": "history"})["total"] == 1
