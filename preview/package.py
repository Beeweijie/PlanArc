"""Build an allowlisted distribution without reading the adviser's local workspace."""
from pathlib import Path
import os
import re
import shutil
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
RELEASE = "PlanArc-v0.1.0-preview"


def build_preview(destination, *, env=None, hosted=False):
    destination.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=destination) as temp:
        stage = Path(temp)
        site = stage / "site"
        npm = "npm.cmd" if os.name == "nt" else "npm"
        subprocess.run([npm, "run", "build", "--", "--mode", "demo", "--outDir", str(site)],
                       cwd=ROOT / "frontend", check=True, env=env)
        public = ["index.html", "guide.html", "planarc.svg", "fonts/dm-sans.ttf", "fonts/OFL.txt"]
        paths = [site / name for name in public]
        # Only include the fictional screenshots actually referenced by the manual.
        manual = (site / "guide.html").read_text(encoding="utf-8")
        figures = set(re.findall(r'src="/manual/([a-z-]+\.jpg)"', manual))
        if not figures:
            raise ValueError("The user manual has no screenshots.")
        paths.extend(site / "manual" / name for name in figures)
        paths.extend(p for p in (site / "assets").iterdir() if p.suffix in {".js", ".css"})
        sources = sorted((ROOT / "backend").rglob("*.py"))
        sources.extend(ROOT / name for name in (
            "backend/planning/super_products.json", "docs/fictional-retirement-review.wav",
            "preview/__init__.py", "preview/server.py", "preview/seed.py", "requirements.txt"))
        if hosted:
            sources.append(ROOT / "preview/railway.py")
            for name in ("index.html", "signin.css", "signin.js", "landscape.svg"):
                target = destination / "site/login" / name
                target.parent.mkdir(exist_ok=True, parents=True)
                shutil.copyfile(ROOT / "preview/login" / name, target)
            for path in sources:
                dest = destination / path.relative_to(ROOT)
                dest.parent.mkdir(exist_ok=True, parents=True)
                shutil.copyfile(path, dest)
            copy_site(paths, stage, destination)
            return

        guide = destination / "PlanArc-v0.1.0-guide.html"
        subprocess.run(["node", "scripts/standalone.mjs", str(stage / guide.name)],
                       cwd=ROOT / "frontend", check=True)
        archive = destination / (RELEASE + ".zip")
        with ZipFile(stage / archive.name, "w", ZIP_DEFLATED) as bundle:
            for path in sorted(paths):
                bundle.write(path, path.relative_to(stage))
            for path in sources:
                bundle.write(path, path.relative_to(ROOT))
            bundle.write(ROOT / "docs/private-preview.md", "README.md")
        os.replace(stage / archive.name, archive)
        os.replace(stage / guide.name, guide)
        copy_site(paths, stage, destination / "preview")
        print(archive)
        print(guide)


def copy_site(paths, stage, destination):
    for path in paths:
        dest = destination / path.relative_to(stage)
        dest.parent.mkdir(exist_ok=True, parents=True)
        shutil.copyfile(path, dest)


def build_railway(destination, release_id, tag):
    if not re.fullmatch(r"[0-9]+", release_id) or not tag:
        raise ValueError("Supply the GitHub release ID and tag.")
    # Require a new folder so an older build or local workspace can never be uploaded.
    destination.mkdir(parents=True, exist_ok=False)
    env = dict(os.environ, VITE_DEMO_RELEASE=release_id, VITE_DEMO_TAG=tag)
    build_preview(destination, env=env, hosted=True)
    (destination / "release-id").write_text(release_id, encoding="ascii")
    (destination / ".python-version").write_text("3.12\n", encoding="ascii")
    shutil.copyfile(ROOT / "preview/railway.toml", destination / "railway.toml")


def main():
    import argparse

    parser = argparse.ArgumentParser()
    parser.add_argument("--railway", type=Path, help="Stage a Railway release in a new directory")
    args = parser.parse_args()
    if args.railway:
        build_railway(args.railway.resolve(), os.environ["RELEASE_ID"], os.environ["GITHUB_REF_NAME"])
    else:
        build_preview(DIST)


if __name__ == "__main__":
    main()
