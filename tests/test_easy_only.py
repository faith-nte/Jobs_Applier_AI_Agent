from contextlib import closing

from aihawk.chrome_scan import ingest
from aihawk.store import Store


def test_preference_only_shows_verified_easy_apply(tmp_path):
    job = {"url": "https://www.linkedin.com/jobs/view/2345678901/", "title": "Engineer", "posting": "Today"}
    verified = dict(job, easyApply=True)
    external = dict(job, external=True, url="https://www.linkedin.com/jobs/view/2345678902/")
    request = {"source": "linkedin", "todayOnly": True, "easyOnly": True}
    queue = {"action": "list", "easyOnly": True}
    path = tmp_path / "tracker"
    with closing(Store(path)) as store:
        ingest(store, {"source": "linkedin", "jobs": [job]})
        assert ingest(store, queue)["total"] == 0
        assert store.get("linkedin-2345678901") is None
        assert not ingest(store, dict(request, jobs=[dict(job, easyApply="true"), external]))["roles"]
        result = ingest(store, dict(request, jobs=[verified, external]))
        assert len(result["roles"]) == 1
        assert result["added"] == 1
        assert store.get("linkedin-2345678902") is None
    with closing(Store(path)) as store:
        assert ingest(store, queue)["total"] == 1
        ingest(store, dict(request, jobs=[dict(job, external=True)]))
        assert not ingest(store, queue)["roles"]
        ingest(store, dict(request, jobs=[dict(verified, applied=True)]))
        assert not ingest(store, queue)["roles"]


def test_never_count_indeed_as_linkedin_easy_apply(tmp_path):
    role = {"url": "https://uk.indeed.com/viewjob?jk=abcdef0123456789", "title": "Engineer", "easyApply": True}
    with closing(Store(tmp_path / "db")) as store:
        assert not ingest(store, {"source": "indeed", "jobs": [role], "easyOnly": True})["added"]
