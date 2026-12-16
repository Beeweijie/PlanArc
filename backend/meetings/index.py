"""A date-ordered index of meeting titles. Notes live on their client records."""
from backend.core.search import fold


def setup(db):
    existing = db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='meeting_log'").fetchone()
    db.execute("""CREATE TABLE IF NOT EXISTS meeting_log (
        client_id TEXT NOT NULL, meeting_id TEXT NOT NULL, day TEXT NOT NULL, title TEXT NOT NULL,
        PRIMARY KEY(client_id,meeting_id))""")
    db.execute("CREATE INDEX IF NOT EXISTS meeting_dates ON meeting_log(day DESC,client_id,meeting_id)")
    fields = "m.value ->> '$.id', m.value ->> '$.day', m.value ->> '$.title'"
    if not existing:
        db.execute(f"""INSERT INTO meeting_log SELECT c.id,{fields}
            FROM clients c, json_each(c.doc,'$.meetings') m""")
    insert = f"""INSERT INTO meeting_log SELECT new.id,{fields} FROM json_each(new.doc,'$.meetings') m;"""
    db.execute(f"CREATE TRIGGER IF NOT EXISTS meetings_insert AFTER INSERT ON clients BEGIN {insert} END")
    db.execute(f"""CREATE TRIGGER IF NOT EXISTS meetings_update AFTER UPDATE OF doc ON clients
        WHEN json_extract(new.doc,'$.meetings') IS NOT json_extract(old.doc,'$.meetings') BEGIN
        DELETE FROM meeting_log WHERE client_id=new.id; {insert} END""")


def search(db, query, page, size):
    db.create_function("fold", 1, fold, deterministic=True)
    source = " FROM meeting_log m JOIN client_directory c ON c.id=m.client_id"
    words = fold(query).split()
    if words:
        source += " WHERE " + " AND ".join("instr(fold(c.name || ' ' || m.title),?)>0" for _ in words)
    total = db.execute("SELECT count(*)" + source, words).fetchone()[0]
    page = min(page, max(1, (total + size - 1) // size))
    rows = db.execute("""WITH page AS (
                      SELECT m.meeting_id,m.title,m.day,c.id,c.name,c.phone,c.email""" + source
                      + """ ORDER BY m.day DESC,m.client_id,m.meeting_id LIMIT ? OFFSET ?)
                      SELECT p.*, coalesce(n.value ->> '$.audio_id','') != '',
                             coalesce(json_array_length(n.value,'$.transcript'),0),
                             (SELECT count(*) FROM json_each(d.doc,'$.plans') f
                              WHERE f.value ->> '$.meeting_id'=p.meeting_id AND f.value ->> '$.kind'='Plan')
                      FROM page p JOIN clients d ON p.id=d.id JOIN json_each(d.doc,'$.meetings') n
                      ON n.value ->> '$.id'=p.meeting_id
                      ORDER BY p.day DESC,p.id,p.meeting_id""", [*words, size, (page-1)*size])
    return dict(total=total, page=page, items=[
        dict(id=mid, title=title, day=day, client_id=cid, client_name=name, phone=phone, email=email,
             recording=bool(audio), turns=turns, plans=plans)
        for mid,title,day,cid,name,phone,email,audio,turns,plans in rows])
