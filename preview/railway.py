"""Railway entry point for the invited, fictional desktop demo."""
import base64
import os
import re
import secrets

import uvicorn
from fastapi.responses import JSONResponse

from preview.server import ROOT, prepare_data, preview_app


def create_app(root, volume, domain, password):
    release = (root / "release-id").read_text(encoding="ascii").strip()
    if not re.fullmatch(r"[0-9]+", release):
        raise RuntimeError("Invalid GitHub release ID.")
    if not re.fullmatch(r"[a-z0-9.-]+", domain) or domain == "healthcheck.railway.app":
        raise RuntimeError("Set up a Railway public domain for the demo.")
    if len(password) < 16 or not password.isascii() or not password.isprintable():
        raise RuntimeError("Use a long printable ASCII password for PLANARC_DEMO_PASSWORD.")
    expected = b"Basic " + base64.b64encode(f"demo:{password}".encode("ascii"))
    site = root / "site"
    if not all((site / name).is_file() for name in ("index.html", "guide.html")):
        raise RuntimeError("Missing built demo pages.")
    data = volume / "planarc-demo" / release
    data.mkdir(parents=True, exist_ok=True)
    prepare_data(data, release)

    def guard(request):
        headers = request.headers
        host = headers.get("host")
        if (request.method == "GET" and request.url.path == "/health" and
                host in (domain, "healthcheck.railway.app")):
            return JSONResponse({"release": release})
        if host != domain or headers.get("x-forwarded-proto") != "https":
            return JSONResponse({"detail": "Use the HTTPS demo URL."}, status_code=403)
        if not secrets.compare_digest(headers.get("authorization", "").encode(), expected):
            return JSONResponse({"detail": "Sign in to the shared demo."}, status_code=401,
                                headers={"WWW-Authenticate": 'Basic realm="PlanArc demo"'})
        if request.method not in ("GET", "HEAD"):
            if headers.get("origin") != f"https://{domain}":
                return JSONResponse({"detail": "Use the demo site."}, status_code=403)
            if headers.get("x-planarc-release") != release:
                return JSONResponse({"detail": "A new demo is live. Reload before editing."}, status_code=409)

    return preview_app(site, guard)


def main():
    from pathlib import Path

    if not os.getenv("RAILWAY_ENVIRONMENT_ID") or os.getenv("RAILWAY_VOLUME_MOUNT_PATH") != "/data":
        raise SystemExit("Attach a Railway demo volume at /data before deployment.")
    app = create_app(ROOT, Path("/data"), os.getenv("RAILWAY_PUBLIC_DOMAIN", ""),
                     os.getenv("PLANARC_DEMO_PASSWORD", ""))
    uvicorn.run(app, host="0.0.0.0", port=int(os.environ["PORT"]), proxy_headers=False, access_log=False)


if __name__ == "__main__":
    main()
