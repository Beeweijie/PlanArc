from fastapi import HTTPException


def require_recording(db, client_id, audio_id):
    if audio_id and not db.execute(
        "SELECT 1 FROM audio WHERE id=? AND client=?", (audio_id, client_id)
    ).fetchone():
        raise HTTPException(422, "Choose a recording attached to this client.")
