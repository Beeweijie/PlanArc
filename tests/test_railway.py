import os
from pathlib import Path
from secrets import token_urlsafe
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend.core import database
from preview.package import build_railway
from preview.railway import COOKIE, SESSION_SECONDS, create_app


class RailwayTests(TestCase):
    host = "planarc-test.up.railway.app"
    origin = "https://" + host
    path = "/api/clients/retirement-outlook-demo"

    def setUp(self):
        self.root = Path(self.enterContext(TemporaryDirectory()))
        self.volume = self.root / "volume"
        self.password = token_urlsafe(24)
        self.enterContext(patch.dict(os.environ))
        self.enterContext(patch.object(database, "DATA"))
        (self.root / "site").mkdir()
        (self.root / "site/login").mkdir()
        (self.root / "site/login/index.html").write_text("PlanArc sign in")
        for name in ("index.html", "guide.html", "test.js"):
            (self.root / "site" / name).write_text("test")

    def start(self, release="101"):
        (self.root / "release-id").write_text(release)
        # Production uses a separate interpreter per deployment.
        database.DATA = self.volume / "planarc-demo" / release
        app = create_app(self.root, self.volume, self.host, self.password)
        return TestClient(app, base_url=self.origin, headers={
            "X-Forwarded-Proto": "https", "Origin": self.origin, "X-PlanArc-Release": release})

    def login(self, api):
        response = api.post("/api/session", json={"username": "demo", "password": self.password})
        self.assertEqual(response.status_code, 204)
        for flag in ("Secure", "HttpOnly", "SameSite=lax", "Path=/"):
            self.assertIn(flag, response.headers["set-cookie"])
        return api.cookies[COOKIE]

    def test_public_login_and_protected_workspace(self):
        with self.start() as api:
            self.assertEqual(api.get("/health", headers={"host": "healthcheck.railway.app"}).json(),
                             {"release": "101"})
            for path in ("/", "/index.html", "/guide.html"):
                response = api.get(path)
                self.assertEqual(response.url.path, "/login")
                self.assertIn("PlanArc sign in", response.text)
                self.assertNotIn("www-authenticate", response.headers)
            for path in ("/test.js", self.path, "/api/examples/retirement-review.wav"):
                response = api.get(path)
                self.assertEqual(response.status_code, 401)
                self.assertNotIn("www-authenticate", response.headers)
            self.assertEqual(api.post(self.path + "/selection").status_code, 401)
            self.assertEqual(api.get(self.path, auth=("demo", self.password)).status_code, 401)
            self.login(api)
            self.assertEqual(api.get("/login", follow_redirects=False).headers["location"], "/#workspace")
            self.assertEqual(api.get("/guide.html").status_code, 200)
            self.assertEqual(api.get("/", headers={"host": "healthcheck.railway.app"}).status_code, 403)
            self.assertEqual(api.get("/", headers={"x-forwarded-proto": "http"}).status_code, 403)
            self.assertEqual(api.get(self.path).headers["cache-control"], "no-store")
            for origin in ("null", "http://" + self.host, "https://other.example"):
                self.assertEqual(api.post(self.path + "/selection", headers={"origin": origin}).status_code, 403)
            self.assertEqual(api.post(self.path + "/audio", content=b"test").status_code, 403)
            caps = api.get(self.path + "/meetings/car-review/capabilities").json()
            self.assertEqual(caps, dict(speech=False, semantic=False, openai=False, codex=False))

    def test_only_public_demo_credentials_are_prefilled(self):
        template = Path(__file__).resolve().parents[1] / "preview/login/index.html"
        (self.root / "site/login/index.html").write_bytes(template.read_bytes())
        with self.start() as api:
            page = api.get("/login").text
            self.assertIn('name="username" value=""', page)
            self.assertIn('name="password" value=""', page)
            self.assertNotIn(self.password, page)
            self.assertNotIn("PlanArc-Demo-2026", page)

        self.password = "PlanArc-Demo-2026"
        with self.start() as api:
            for path in ("/", "/login/", "/login/index.html"):
                page = api.get(path).text
                self.assertIn('name="username" value="demo"', page)
                self.assertIn('type="password" name="password" value="PlanArc-Demo-2026"', page)
            self.assertEqual(api.get(self.path).status_code, 401)
            self.login(api)
            self.assertEqual(api.get(self.path).status_code, 200)

    def test_sign_in_errors_and_origin(self):
        with self.start() as api:
            credentials = {"username": "demo", "password": self.password}
            for body in ({}, [], {**credentials, "username": "other"},
                         {**credentials, "password": "wrong"}, {**credentials, "password": "x" * 5000}):
                result = api.post("/api/session", json=body)
                self.assertEqual(result.status_code, 401)
                self.assertNotIn("www-authenticate", result.headers)
                self.assertNotIn(COOKIE, api.cookies)
            for origin in ("null", "https://other.example"):
                self.assertEqual(api.post("/api/session", headers={"origin": origin},
                                          json=credentials).status_code, 403)
            self.assertEqual(api.get(self.path).status_code, 401)

    def test_sign_out_revokes_the_session_and_sessions_expire(self):
        with self.start() as api:
            old = self.login(api)
            self.assertEqual(api.get(self.path).status_code, 200)
            self.assertEqual(api.delete("/api/session", headers={"origin": "null"}).status_code, 403)
            self.assertEqual(api.get(self.path).status_code, 200)
            self.assertEqual(api.delete("/api/session").status_code, 204)
            self.assertNotIn(COOKIE, api.cookies)
            self.assertEqual(api.get(self.path, headers={"cookie": f"{COOKIE}={old}"}).status_code, 401)
            with patch("preview.railway.monotonic", return_value=50):
                self.assertNotEqual(old, self.login(api))
            with patch("preview.railway.monotonic", return_value=51 + SESSION_SECONDS):
                self.assertEqual(api.get(self.path).status_code, 401)
                self.assertEqual(api.get("/").url.path, "/login")

    def test_restart_new_release_and_rollback(self):
        def choices(api):
            return api.get(self.path).json()["client"]["choices"]

        select = self.path + "/selection?case_id=car"
        body = {"plan_id": "car-18000", "compared_id": "car-28000", "revision": 1,
                "keep_current": False, "rationale": "Fictional release test"}
        with self.start() as api:
            self.login(api)
            self.assertEqual(len(choices(api)), 1)
            self.assertEqual(api.post(select, json=body).status_code, 200)
        with self.start() as api:
            self.login(api)
            self.assertEqual(len(choices(api)), 2)
        with self.start("102") as api:
            self.login(api)
            self.assertEqual(api.post(select, headers={"X-PlanArc-Release": "101"}, json=body).status_code, 409)
            del api.headers["X-PlanArc-Release"]
            self.assertEqual(api.post(select, json=body).status_code, 409)
            self.assertEqual(len(choices(api)), 1)
        with self.start("101") as api:
            self.login(api)
            self.assertEqual(len(choices(api)), 2)

    def test_refuse_invalid_configuration_and_unrelated_data(self):
        for release in ("../outside", "a"):
            with self.assertRaises(RuntimeError):
                self.start(release)
        (self.root / "release-id").write_text("101")
        for domain, password in [("", self.password), (self.host, ""), (self.host, "short")]:
            with self.assertRaises(RuntimeError):
                create_app(self.root, self.volume, domain, password)
        self.assertFalse(self.volume.exists())
        data = self.volume / "planarc-demo" / "101"
        data.mkdir(parents=True)
        (data / "keep").write_text("keep")
        with self.assertRaises(RuntimeError):
            self.start()
        self.assertEqual(list(data.iterdir()), [data / "keep"])
        with self.assertRaises(FileExistsError):
            build_railway(self.root, "101", "v0.1.0")
