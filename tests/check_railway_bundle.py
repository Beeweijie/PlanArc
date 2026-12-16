"""Smoke-test the actual upload directory without starting a listener."""
import os
from pathlib import Path
from secrets import token_urlsafe
import sys
from tempfile import TemporaryDirectory
import tomllib

from fastapi.testclient import TestClient


def check(root):
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(root))
    from preview.railway import ROOT, create_app

    assert ROOT == root
    assert set(p.name for p in root.iterdir()) == {
        "backend", "preview", "site", "docs", "requirements.txt", "railway.toml", ".python-version", "release-id"}
    for path in root.rglob("*"):
        assert not path.is_symlink() and path.name not in (".local", ".git", "__pycache__", "node_modules")
        assert not path.name.startswith(".env") and ".sqlite" not in path.name
        assert path.suffix.lower() not in (".db", ".log", ".pem", ".key", ".zip", ".onnx")
        if path.suffix.lower() == ".wav":
            assert path == root / "docs/fictional-retirement-review.wav"
    deploy = tomllib.loads((root / "railway.toml").read_text())["deploy"]
    assert deploy["startCommand"] == "python -m preview.railway"
    release = os.environ["RELEASE_ID"]
    host = "planarc-test.up.railway.app"
    password = token_urlsafe(24)
    with TemporaryDirectory() as volume:
        app = create_app(root, Path(volume), host, password)
        with TestClient(app, base_url="https://" + host, headers={"X-Forwarded-Proto": "https"}) as api:
            assert api.get(deploy["healthcheckPath"]).json() == {"release": release}
            login = api.get("/")
            assert login.url.path == "/login" and "Sign in" in login.text
            assert "www-authenticate" not in login.headers
            for path in ("/login/signin.css", "/login/signin.js", "/login/landscape.svg",
                         "/planarc.svg", "/fonts/dm-sans.ttf"):
                assert api.get(path).status_code == 200
            assert api.get("/guide.html").url.path == "/login"
            assert api.get("/api/directory/summary").status_code == 401
            api.headers["Origin"] = "https://" + host
            assert api.post("/api/session", json={"username": "demo", "password": password}).status_code == 204
            assert api.get("/api/directory/summary").json()["total"] == 5
            assert api.get("/api/clients/nora-ellis-demo").json()["client"]["cases"][0]["id"] == "first-home"
            assert api.get("/api/examples/retirement-review.wav").status_code == 200
            for path in ("/", "/guide.html"):
                assert api.get(path).status_code == 200
            scripts = [path.read_text(encoding="utf-8") for path in (root / "site/assets").glob("*.js")]
            assert any("X-PlanArc-Release" in script and release in script for script in scripts)
            assert api.delete("/api/session").status_code == 204
            assert api.get("/api/directory/summary").status_code == 401
    print(f"Verified Railway demo for release {release}.")


if __name__ == "__main__":
    check(Path(sys.argv[1]).resolve())
