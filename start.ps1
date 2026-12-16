$ErrorActionPreference = 'Stop'
$folioRoot = $PSScriptRoot
$folioPy = Join-Path $folioRoot '.venv/Scripts/python.exe'
$folioFront = Join-Path $folioRoot 'frontend'
if (!(Test-Path -LiteralPath $folioPy)) { throw 'Install requirements.txt in .venv first.' }
if (!(Test-Path -LiteralPath (Join-Path $folioFront 'node_modules/vite/bin/vite.js'))) { throw 'Run npm ci in frontend first.' }
$folioLogs = Join-Path $folioRoot '.local'
[IO.Directory]::CreateDirectory($folioLogs) | Out-Null
function Test-FolioPort([int]$Port) {
  $tcp = [Net.Sockets.TcpClient]::new()
  try { $tcp.Connect('127.0.0.1',$Port); return $true } catch { return $false } finally { $tcp.Dispose() }
}
if (!(Test-FolioPort 8000)) {
  Start-Process -FilePath $folioPy -ArgumentList @('-m','uvicorn','backend.main:app','--host','127.0.0.1','--port','8000') -WorkingDirectory $folioRoot -WindowStyle Hidden -RedirectStandardError (Join-Path $folioLogs 'api.err.log') -RedirectStandardOutput (Join-Path $folioLogs 'api.out.log')
}
if (!(Test-FolioPort 5173)) {
  Start-Process -FilePath (Get-Command node.exe).Source -ArgumentList @('node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5173','--strictPort') -WorkingDirectory $folioFront -WindowStyle Hidden -RedirectStandardError (Join-Path $folioLogs 'web.err.log') -RedirectStandardOutput (Join-Path $folioLogs 'web.out.log')
}
Write-Output 'PlanArc: http://127.0.0.1:5173/'

