"""Register this checkout as a per-user Chrome native host on Linux."""

import base64
import hashlib
import json
import os
import shlex
from pathlib import Path


def install(root, config):
    key = json.loads((root / "chrome-scan/manifest.json").read_text())["key"]
    prefix = hashlib.sha256(base64.b64decode(key)).hexdigest()[:32]
    extension = prefix.translate(str.maketrans("0123456789abcdef", "abcdefghijklmnop"))
    host = "local.aihawk.scan"
    launcher = root / ".aihawk/scan-host"
    python = root / ".venv/bin/python"
    if not python.is_file():
        raise SystemExit("Install the project environment first")
    launcher.parent.mkdir(parents=True, mode=0o700, exist_ok=True)
    launcher.write_text("#!/bin/sh\nexec " + shlex.quote(str(python)) + " -I -m aihawk.chrome_scan\n")
    launcher.chmod(0o700)
    config.mkdir(parents=True, exist_ok=True)
    target = config / (host + ".json")
    manifest = {
        "name": host,
        "description": "AIHawk local job tracker",
        "path": str(launcher),
        "type": "stdio",
        "allowed_origins": [f"chrome-extension://{extension}/"],
    }
    if target.exists() and json.loads(target.read_text()) != manifest:
        raise SystemExit("A different installation already owns this host")
    target.write_text(json.dumps(manifest, indent=2) + "\n")
    print("Chrome extension ID:", extension)
    print("Load unpacked:", root / "chrome-scan")


if __name__ == "__main__":
    os.umask(0o077)
    install(Path(__file__).resolve().parent, Path.home() / ".config/google-chrome/NativeMessagingHosts")
