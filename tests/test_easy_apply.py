import base64
import json
from contextlib import closing

import pytest

from aihawk.easy_apply import PART, handle, history
from aihawk.store import Store

REF = "1234567890"
ROLE = {"ref": REF, "title": "AI Engineer", "company": "Example", "evidence": "sent", "action": "confirm"}


def test_confirm_dedupe(tmp_path):
    with closing(Store(tmp_path / "tracker")) as store:
        assert not handle(store, {"action": "lookup", "ref": REF})["blocked"]
        with pytest.raises(ValueError):
            handle(store, dict(ROLE, evidence="clicked"))
        with pytest.raises(ValueError):
            handle(store, dict(ROLE, ref="1234/../"))
        assert not history(store)
        assert handle(store, ROLE)["recorded"]
        original = history(store)
        assert not handle(store, dict(ROLE, title="wrong role"))["recorded"]
        assert handle(store, {"action": "lookup", "ref": REF})["blocked"]
        assert len(original) == 1 and original == history(store)
        assert original[0]["company"] == "Example"
        assert original[0]["date"] and original[0]["url"].endswith("/1234567890/")


def test_profile(tmp_path):
    cv = tmp_path / "master.pdf"
    cv.write_bytes(b"%PDF-" + b"a" * PART)
    (tmp_path / "local.json").write_text(json.dumps({"cv": "master.pdf"}))
    row = {"question": "City *", "answer": "London"}
    assert handle(None, {"action": "answers"}, tmp_path)["answers"] == {}
    saved = handle(None, {"action": "save-answers", "answers": [row]}, tmp_path)
    assert saved["answers"] == {"city": "London"}
    with pytest.raises(ValueError):
        handle(None, {"action": "save-answers", "answers": [row, row]}, tmp_path)
    assert (tmp_path / "approved.json").stat().st_mode & 0o077 == 0
    with closing(Store(tmp_path / "tracker")) as store:
        parts = [handle(store, {"action": "cv", "ref": REF, "offset": pos}, tmp_path) for pos in (0, PART)]
        assert b"".join(base64.b64decode(r["chunk"]) for r in parts) == cv.read_bytes()
        handle(store, ROLE)
        with pytest.raises(ValueError):
            handle(store, {"action": "cv", "ref": REF}, tmp_path)
