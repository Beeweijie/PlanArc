"""Railway entry point for the invited, fictional desktop demo."""
import json
import os
import re
import secrets
from time import monotonic

import uvicorn
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse, Response

from preview.server import ROOT, prepare_data, preview_app

COOKIE = "__Host-planarc"
PUBLIC_DEMO_PASSWORD = "PlanArc-Demo-2026"  # Published with the shared demo in README.md.
SESSION_SECONDS = 8 * 60 * 60
PUBLIC_FILES = {"/planarc.svg", "/fonts/dm-sans.ttf", "/login/signin.css",
                "/login/signin.js", "/login/landscape.svg"}


async def valid_login(request, password):
    if request.headers.get("content-type", "").split(";")[0].strip() != "application/json":
        return False
    payload = bytearray()
    async for part in request.stream():
        if len(payload) + len(part) > 4096:
            return False
        payload.extend(part)
    try:
        fields = json.loads(payload)
    except (ValueError, RecursionError):
        return False
    return (isinstance(fields, dict) and fields.get("username") == "demo"
            and isinstance(fields.get("password"), str) and fields["password"].isascii()
            and secrets.compare_digest(fields["password"], password))


def create_app(root, volume, domain, password):
    release = (root / "release-id").read_text(encoding="ascii").strip()
    if not re.fullmatch(r"[0-9]+", release):
        raise RuntimeError("Invalid GitHub release ID.")
    if not re.fullmatch(r"[a-z0-9.-]+", domain) or domain == "healthcheck.railway.app":
        raise RuntimeError("Set up a Railway public domain for the demo.")
    if len(password) < 16 or not password.isascii() or not password.isprintable():
        raise RuntimeError("Use a long printable ASCII password for PLANARC_DEMO_PASSWORD.")
    site = root / "site"
    if not all((site / name).is_file() for name in ("index.html", "guide.html", "login/index.html")):
        raise RuntimeError("Missing built demo pages.")
    # Only prefill the public trial. Never interpolate a deployment's private password.
    public_demo = secrets.compare_digest(password, PUBLIC_DEMO_PASSWORD)
    login_html = (site / "login/index.html").read_text(encoding="utf-8").format(
        username="demo" if public_demo else "",
        password=PUBLIC_DEMO_PASSWORD if public_demo else "",
        introduction="Select Sign in to try the demo." if public_demo else "Access your financial adviser workspace.",
    )
    data = volume / "planarc-demo" / release
    data.mkdir(parents=True, exist_ok=True)
    prepare_data(data, release)

    # The single demo instance keeps only opaque, expiring IDs in memory.
    # Restarts invalidate all sessions without touching the sample database.
    sessions = {}

    async def guard(request):
        headers = request.headers
        host = headers.get("host")
        path = request.url.path
        reading = request.method in ("GET", "HEAD")
        if (request.method == "GET" and path == "/health" and
                host in (domain, "healthcheck.railway.app")):
            return JSONResponse({"release": release})
        if host != domain or headers.get("x-forwarded-proto") != "https":
            return JSONResponse({"detail": "Use the HTTPS demo URL."}, status_code=403)
        if not reading and headers.get("origin") != f"https://{domain}":
            return JSONResponse({"detail": "Use the demo site."}, status_code=403)
        token = request.cookies.get(COOKIE, "")
        if path == "/api/session" and request.method == "POST":
            if not await valid_login(request, password):
                return JSONResponse({"detail": "Incorrect username or password."}, status_code=401)
            now = monotonic()
            sessions.pop(token, None)
            while sessions:
                oldest = next(iter(sessions))
                if sessions[oldest] > now and len(sessions) < 2048:
                    break
                del sessions[oldest]
            token = secrets.token_urlsafe(32)
            sessions[token] = now + SESSION_SECONDS
            response = Response(status_code=204)
            response.set_cookie(COOKIE, token, secure=True, httponly=True, samesite="lax",
                                max_age=SESSION_SECONDS, path="/")
            return response
        if path == "/api/session" and request.method == "DELETE":
            sessions.pop(token, None)
            response = Response(status_code=204)
            response.delete_cookie(COOKIE, path="/", secure=True, httponly=True, samesite="lax")
            return response
        if reading and path in PUBLIC_FILES:
            return None
        signed_in = sessions.get(token, 0) > monotonic()
        if reading and path in ("/login", "/login/", "/login/index.html"):
            if signed_in:
                return RedirectResponse("/#workspace", status_code=303)
            return HTMLResponse(login_html)
        if not signed_in:
            if reading and path in ("/", "/index.html", "/guide.html"):
                return RedirectResponse("/login", status_code=303)
            return JSONResponse({"detail": "Sign in to PlanArc."}, status_code=401)
        if not reading and headers.get("x-planarc-release") != release:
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
