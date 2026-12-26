from contextlib import closing
from aihawk.jobserve import Store, reference, save, migrate

REF = "ABCD1234567890ABCD"
URL = "https://www.jobserve.com/gb/en/search-jobs-in-London/Example-" + REF + "/"


def test_jobserve_origin():
    assert reference(URL) == REF
    assert reference(URL.replace("www.jobserve.com", "example.org")) is None
    assert reference(URL.replace("https:", "http:")) is None


def test_duplicate_history(tmp_path):
    history = tmp_path / "history.csv"
    history.write_text(f"Reference,URL,Status\n{REF},{URL},confirmed\n{REF},{URL},uncertain\n")
    with closing(Store(tmp_path / "jobs.db")) as store:
        migrate(store, history)
        migrate(store, history)
        assert save(store, URL, "Example") == "submitted"
        assert len(store.with_status("submitted")) == 1


def test_pending(tmp_path):
    with closing(Store(tmp_path / "jobs.db")) as store:
        assert save(store, URL, "Example", "unconfirmed") == "unconfirmed"
        assert save(store, URL, "Example") == "unconfirmed"
