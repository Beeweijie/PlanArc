import os
from pathlib import Path
from secrets import token_urlsafe
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend.core import database
from preview.package import build_railway
from preview.railway import create_app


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
        for name in ("index.html", "guide.html", "test.js"):
            (self.root / "site" / name).write_text("test")

    def start(self, release="101"):
        (self.root / "release-id").write_text(release)
        # Production uses a separate interpreter per deployment.
        database.DATA = self.volume / "planarc-demo" / release
        app = create_app(self.root, self.volume, self.host, self.password)
        return TestClient(app, base_url=self.origin, headers={
            "X-Forwarded-Proto": "https", "Origin": self.origin, "X-PlanArc-Release": release})

    def test_only_health_is_public(self):
        with self.start() as api:
            self.assertEqual(api.get("/health", headers={"host": "healthcheck.railway.app"}).json(),
                             {"release": "101"})
            for path in ("/", "/guide.html", "/test.js", self.path, "/api/examples/retirement-review.wav"):
                self.assertEqual(api.get(path).status_code, 401)
            self.assertEqual(api.post(self.path + "/selection").status_code, 401)
            self.assertEqual(api.get("/", auth=("demo", "wrong")).status_code, 401)
            api.auth = ("demo", self.password)
            self.assertEqual(api.get("/guide.html").status_code, 200)
            self.assertEqual(api.get("/", headers={"host": "healthcheck.railway.app"}).status_code, 403)
            self.assertEqual(api.get("/", headers={"x-forwarded-proto": "http"}).status_code, 403)
            self.assertEqual(api.get(self.path).headers["cache-control"], "no-store")
            for origin in ("null", "http://" + self.host, "https://other.example"):
                self.assertEqual(api.post(self.path + "/selection", headers={"origin": origin}).status_code, 403)
            self.assertEqual(api.post(self.path + "/audio", content=b"test").status_code, 403)
            caps = api.get(self.path + "/meetings/car-review/capabilities").json()
            self.assertEqual(caps, dict(speech=False, semantic=False, openai=False, codex=False))

    def test_restart_new_release_and_rollback(self):
        def choices(api):
            return api.get(self.path).json()["client"]["choices"]

        select = self.path + "/selection?case_id=car"
        body = {"plan_id": "car-18000", "compared_id": "car-28000", "revision": 1,
                "keep_current": False, "rationale": "Fictional release test"}
        with self.start() as api:
            api.auth = ("demo", self.password)
            self.assertEqual(len(choices(api)), 1)
            self.assertEqual(api.post(select, json=body).status_code, 200)
        with self.start() as api:
            api.auth = ("demo", self.password)
            self.assertEqual(len(choices(api)), 2)
        with self.start("102") as api:
            api.auth = ("demo", self.password)
            self.assertEqual(api.post(select, headers={"X-PlanArc-Release": "101"}, json=body).status_code, 409)
            del api.headers["X-PlanArc-Release"]
            self.assertEqual(api.post(select, json=body).status_code, 409)
            self.assertEqual(len(choices(api)), 1)
        with self.start("101") as api:
            api.auth = ("demo", self.password)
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
