# PlanArc on Railway

The [GitHub Actions workflow](../.github/workflows/railway-release.yml) deploys the desktop demo when a maintainer publishes a [stable GitHub Release](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#release). Pushes, tags alone, pull requests, drafts and releases marked **Pre-release** do not deploy. Check the Pre-release box for a beta. The workflow checks that flag independently of the tag name.

## Verify locally

After installing the [project dependencies](../README.md#run-from-source-on-windows), run these commands from the project root in PowerShell. They build in a new ignored folder, then test the packaged app in memory. They do not upload anything or open a port.

```powershell
.\.venv\Scripts\python.exe -B -m unittest discover -s tests
node --test frontend/tests/*.test.js
npm.cmd --prefix frontend run lint
$env:RELEASE_ID = '12345'
$env:GITHUB_REF_NAME = 'v0.1.0'
$bundle = Join-Path '.local' ('railway-check-' + [guid]::NewGuid())
.\.venv\Scripts\python.exe -B -m preview.package --railway $bundle
.\.venv\Scripts\python.exe -B tests\check_railway_bundle.py $bundle
```

Use `start-preview.ps1` for the disposable local version. Its database still resets on every start. The Railway package has a separate entry point and expects Railway environment variables.

## Set up hosting once

1. Review the public repository contents and workflow before enabling deployment. Keep personal data, private credentials, local backups and working files out of Git. Only include fictional recordings. Restrict release and tag creation to trusted maintainers.
2. In Railway create an empty project with **one empty service** called `planarc`. Leave branch-based GitHub deployments disabled. The workflow uses [Railway CLI](https://docs.railway.com/cli/deploying) to upload only its fresh staging directory. For a different service name set the Actions repository variable `RAILWAY_SERVICE`.
3. Attach a dedicated [volume](https://docs.railway.com/volumes) at `/data`. For the public fictional demo, set `PLANARC_DEMO_PASSWORD` to the [published demo password](../README.md#planarc-demo-login). Anyone with the README can view and edit the shared records. Never reuse that password elsewhere. For an invitation-only demo, use a separate random password of at least 16 printable ASCII characters and share it privately.
4. Choose **Settings → Networking → Public Networking → Generate Domain**. [Railway manages HTTPS](https://docs.railway.com/networking/public-networking). Use the service's injected `PORT` as the target and keep one public domain. Railway supplies `RAILWAY_PUBLIC_DOMAIN`. Redeploy if the domain changes. The app refuses to start without the domain, password or volume.
5. Create a [project token](https://docs.railway.com/integrations/api) for the demo environment in Railway project settings. Save it as the GitHub Actions repository secret `RAILWAY_TOKEN`. This token authorizes deployment. It is separate from the visitor password.

## Publish and check

Publish a formal release from a reviewed commit that includes the workflow. GitHub checks out that exact commit, runs tests and lint, builds the fictional demo, verifies the isolated package and runs the CLI from that directory. A failing check stops the upload. Railpack installs the Python requirements and uses the packaged [service configuration](../preview/railway.toml).

Check the Actions run and Railway deployment status. The unauthenticated `/health` endpoint returns only the numeric release ID. Railway checks it during startup. With an attached volume, [a deployment can briefly interrupt service](https://docs.railway.com/deployments/healthchecks).

In a fresh desktop browser session, open `https://<generated-domain>/guide.html`. Confirm that cancelling the login prompt blocks the guide, assets and API. Sign in as `demo`, check the version and complete the [decision workflow checks](release-v0.1.md). Recording uploads, speech transcription and external AI stay disabled.

## Data and recovery

Everyone sees the same fictional records. Each new release ID seeds a fresh SQLite database at `/data/planarc-demo/<release-id>/folio.sqlite`. Restarting or redeploying that release reuses its database. A new release leaves earlier databases on the volume for rollback. Old browser tabs must reload before writing. Watch volume usage as releases accumulate.

To recover, redeploy an available previous build in Railway and verify its release ID and sample records. To stop sharing, remove the public domain. Disable the workflow and revoke the project token to stop deployments.
