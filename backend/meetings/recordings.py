from uuid import UUID, uuid4
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse

from backend.clients.repository import require_client
from backend.core import database
from backend.core.database import transaction

router = APIRouter()


@router.get("/api/examples/retirement-review.wav")
def retirement_example():
    path = Path(__file__).resolve().parents[2] / "docs" / "fictional-retirement-review.wav"
    if not path.is_file():
        raise HTTPException(404, "Example audio unavailable.")
    return FileResponse(path, media_type="audio/wav")


@router.post("/api/clients/{cid}/audio",status_code=201)
async def upload(cid:str, request:Request):
    with transaction() as db:
        require_client(db, cid)
    media=request.headers.get("content-type","").split(";")[0]
    if media not in {"audio/mpeg","audio/mp3","audio/mp4","audio/x-m4a","audio/wav","audio/x-wav","audio/wave","audio/webm","audio/ogg","audio/aac","audio/flac","audio/x-flac"}:
        raise HTTPException(415,"Use an MP3, M4A, WAV, AAC, OGG, FLAC or WebM audio file.")
    audio_id=uuid4().hex
    destination=(database.DATA / "audio") / audio_id
    size=0
    try:
        with destination.open("xb") as output:
            async for chunk in request.stream():
                size+=len(chunk)
                if size>50*1024*1024:raise HTTPException(413,"Choose an audio file under 50 MB.")
                output.write(chunk)
        if not size:raise HTTPException(422,"The audio file is empty.")
        with transaction(write=True) as db:
            db.execute("INSERT INTO audio VALUES(?,?,?)",(audio_id,cid,media))
    except Exception:
        destination.unlink(missing_ok=True)
        raise
    return {"audio_id":audio_id}


@router.get("/api/clients/{cid}/audio/{audio_id}")
def get_audio(cid:str,audio_id:UUID):
    with transaction() as db:
        row=db.execute("SELECT media FROM audio WHERE id=? AND client=?",(audio_id.hex,cid)).fetchone()
    if not row:raise HTTPException(404,"Recording not found.")
    return FileResponse((database.DATA / "audio") / audio_id.hex,media_type=row[0],headers={"X-Content-Type-Options":"nosniff"})
