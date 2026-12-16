"""Local transcription runs outside the API interpreter. Audio never leaves the host."""
import os
from pathlib import Path
from subprocess import run, TimeoutExpired
import subprocess
import sys
from threading import BoundedSemaphore

from fastapi import HTTPException
from pydantic import TypeAdapter, ValidationError

from backend.core import database
from backend.core.database import transaction
from backend.clients.repository import read
from backend.domain.models import SpeechTurn
from .attachments import require_recording

ROOT = Path(__file__).resolve().parents[2]
ASR = Path(os.environ.get("FOLIO_ASR_HOME", ROOT / ".local"))
LIMIT = BoundedSemaphore(1)


def available():
    return (ASR/"asr-python/faster_whisper").is_dir() and (ASR/"whisper-base.en/model.bin").is_file()


def recording(cid, mid, audio_id):
    with transaction() as db:
        meeting = next((n for n in read(db, cid).meetings if n.id == mid), None)
        if meeting is None or not meeting.audio_id:
            raise HTTPException(404, "Attach and save a recording first.")
        if meeting.audio_id != audio_id:
            raise HTTPException(409, "This recording changed. Reopen the meeting.")
        require_recording(db, cid, audio_id)
    path = database.DATA / "audio" / audio_id
    if not path.is_file():
        raise HTTPException(404, "Recording file unavailable. Attach it again.")
    return path


def transcribe(cid, mid, audio_id, speaker_count=2):
    path = recording(cid, mid, audio_id)
    if not available():
        raise HTTPException(503, "Local speech models are missing. Run setup-speech.ps1 or paste the transcript.")
    if not LIMIT.acquire(blocking=False):
        raise HTTPException(409, "Another meeting is being transcribed. Try again shortly.")
    try:
        result = run([sys.executable, str(Path(__file__).with_name("speech_worker.py")), str(ASR), str(path), str(speaker_count)],
                     stdin=subprocess.DEVNULL, capture_output=True, timeout=1800,
                     creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        if result.returncode:
            raise HTTPException(422, "Could not decode the recording. Check the local speech installation or use a shorter MP3 or WAV file.")
        turns = TypeAdapter(list[SpeechTurn]).validate_json(result.stdout)
        if not turns or len(turns)>4000:
            raise HTTPException(422, "No usable speech detected, or the meeting is too long. Check the recording and retry.")
        recording(cid, mid, audio_id)
        return {"turns": turns, "audio_id": audio_id, "source": "Local Whisper · English"}
    except (ValidationError, ValueError, TimeoutExpired):
        raise HTTPException(422, "The transcript could not be completed. Try a shorter recording.")
    finally:
        LIMIT.release()
