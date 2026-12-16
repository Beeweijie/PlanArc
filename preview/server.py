"""A disposable, loopback-only preview. Start with python -m preview.server."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory

import uvicorn
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

ROOT = Path(__file__).resolve().parents[1]
HOST, PORT = "127.0.0.1", 5181
ADDRESS = f"{HOST}:{PORT}"


def create_app(data, site):
    if any(data.iterdir()):
        raise RuntimeError("Preview requires a new, empty temporary data directory.")
    prepare_data(data)

    async def local_only(request):
        writing = request.method not in ("GET", "HEAD")
        if (request.headers.get("host") != ADDRESS or
                (writing and request.headers.get("origin") != f"http://{ADDRESS}")):
            return JSONResponse({"detail": "Use the local preview address."}, status_code=403)

    return preview_app(site, local_only)


def prepare_data(data, release_id=None):
    # Bind SQLite before loading any backend module. Never adopt an adviser database.
    os.environ["FOLIO_DATA"] = str(data)
    from backend.core import database
    if database.DATA.resolve() != data.resolve():
        raise RuntimeError("Backend already bound to a different data directory.")
    if any(data.iterdir()):
        if release_id and (data / "folio.sqlite").is_file():
            with database.transaction() as db:
                if db.execute("SELECT id FROM demo_release").fetchall() == [(release_id,)]:
                    return
        raise RuntimeError("Refusing to open unrelated preview data.")

    from backend.bootstrap import initialise
    from preview.seed import jamie, nora

    initialise()
    sample = jamie()
    walkthrough = nora()
    with database.transaction(write=True) as db:
        db.execute("UPDATE clients SET doc=? WHERE id=?", (sample.model_dump_json(), sample.id))
        db.execute("UPDATE client_directory SET favourite=1 WHERE id=?", (sample.id,))
        db.execute("INSERT INTO clients(id,rev,doc) VALUES(?,?,?)",
                   (walkthrough.id, walkthrough.revision, walkthrough.model_dump_json()))
        if release_id:
            db.execute("CREATE TABLE demo_release (id TEXT PRIMARY KEY)")
            db.execute("INSERT INTO demo_release VALUES (?)", (release_id,))


def preview_app(site, guard):
    from backend.main import clients, cases, meetings, financial_files, planning, super_products
    from backend.meetings import ai_routes

    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

    @app.middleware("http")
    async def protect_preview(request: Request, call_next):
        response = await guard(request)
        if response is None:
            response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        response.headers["Permissions-Policy"] = "microphone=(), camera=()"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
            "frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'")
        return response

    @app.post("/api/clients/{cid}/audio")
    def no_upload(cid: str):
        raise HTTPException(403, "Audio uploads are disabled in this preview.")

    # Deliberately omit transcription and all remote and CLI analysis routes.
    prefix = "/api/clients/{cid}/meetings/{mid}"

    @app.get(prefix + "/capabilities")
    def capabilities(cid: str, mid: str):
        return dict(speech=False, semantic=False, codex=False, openai=False)

    @app.post(prefix + "/draft")
    def local_draft(cid: str, mid: str, request: ai_routes.RequestDraft):
        if request.mode != "local":
            raise HTTPException(403, "Only local rules are enabled in this preview.")
        return ai_routes.assistant(cid, mid, request)

    app.post(prefix + "/review")(ai_routes.review)
    app.post(prefix + "/approve", status_code=201)(ai_routes.approve)
    for router in (clients, cases, meetings, financial_files, planning, super_products):
        app.include_router(router)
    app.mount("/", StaticFiles(directory=site, html=True))
    return app


def main():
    site = ROOT / "site"
    if not site.exists():
        site = ROOT / "dist" / "preview" / "site"
    if not (site / "guide.html").exists():
        raise SystemExit("Build the preview with python -m preview.package first.")
    with TemporaryDirectory(prefix="folio-preview-") as temp:
        app = create_app(Path(temp), site)
        uvicorn.run(app, host=HOST, port=PORT, proxy_headers=False, access_log=False)


if __name__ == "__main__":
    main()
