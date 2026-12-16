# Windows x64, Python 3.12. Speech and intent models are local and optional.
$ErrorActionPreference = 'Stop'
$python = Join-Path $PSScriptRoot '.venv/Scripts/python.exe'
$models = Join-Path $PSScriptRoot '.local'
if ($env:FOLIO_ASR_HOME) { $models = $env:FOLIO_ASR_HOME }
$libs = Join-Path $models 'asr-python'
if (!(Test-Path -LiteralPath $python)) { throw 'Create the project virtual environment first.' }
New-Item -ItemType Directory -Path $models -Force | Out-Null
& $python -m pip install --upgrade --target $libs --only-binary=:all: 'faster-whisper==1.2.1' 'av==16.1.0' 'sherpa-onnx==1.13.3' 'onnxruntime==1.32.0' 'tokenizers==0.23.3'
if ($LASTEXITCODE -ne 0) { throw 'Speech dependencies could not be installed.' }
function Install-FolioModelFile([string]$url,[string]$file,[string]$sha) {
    $target = Join-Path $models $file
    if ((Test-Path -LiteralPath $target) -and ((Get-FileHash -LiteralPath $target).Hash -eq $sha)) { return }
    New-Item -ItemType Directory -Path (Split-Path -Parent $target) -Force | Out-Null
    $download = $target + '.part'
    Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $download -TimeoutSec 360
    if ((Get-FileHash -LiteralPath $download).Hash -ne $sha) { throw "Verify the updated model before use ($file)." }
    Move-Item -LiteralPath $download -Destination $target -Force
}
$whisper = 'https://huggingface.co/Systran/faster-whisper-base.en/resolve/main'
$intent = 'https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/resolve/main'
Install-FolioModelFile "$whisper/config.json" 'whisper-base.en/config.json' 'F3BC3821E9FC76A27BAE538E11AE5B677DCDD352B4600429CE7951D398569AEB'
Install-FolioModelFile "$whisper/model.bin" 'whisper-base.en/model.bin' '2A166925539A16005F14FF328359F9B9ADB9DC4FB631BB3B227526862E93E2EF'
Install-FolioModelFile "$whisper/tokenizer.json" 'whisper-base.en/tokenizer.json' '929C5252409436DCE1B38A75D1ABBCB5E132D170D8E324E4E04ED915FA2D22DF'
Install-FolioModelFile "$whisper/vocabulary.txt" 'whisper-base.en/vocabulary.txt' 'FF77588746D3A2595D32AB5B69FFD7B95CE2441AC57533CB66FC3EB575A115CF'
Install-FolioModelFile "$intent/tokenizer.json" 'intent-model/tokenizer.json' 'BE50C3628F2BF5BB5E3A7F17B1F74611B2561A3A27EEAB05E5AA30F411572037'
Install-FolioModelFile "$intent/onnx/model_quint8_avx2.onnx" 'intent-model/model_quint8_avx2.onnx' 'B941BF19F1F1283680F449FA6A7336BB5600BDCD5F84D10DDC5CD72218A0FD21'
Install-FolioModelFile 'https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx' 'speakers.onnx' '98DAF9BCF1C8ABF3DB374FEC4C27A5EDA7C58705BB3F180D057B085A72A88BB5'
Write-Output 'Local speech and intent models ready.'
