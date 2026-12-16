$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    $python = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
    if (-not (Test-Path -LiteralPath $python)) { throw 'Install the project dependencies first. See README.md.' }
    & $python -B -m preview.package
    if ($LASTEXITCODE -ne 0) { throw 'Could not build the preview.' }
    Write-Host 'Open http://127.0.0.1:5181/guide.html in a desktop browser. Press Ctrl+C to stop.'
    & $python -B -m preview.server
    if ($LASTEXITCODE -ne 0) { throw 'Preview stopped. Check whether port 5181 is already in use.' }
} finally {
    Pop-Location
}
