"""Queryable contact information for the local adviser's workspace."""
from backend.core.search import fold

from fastapi import HTTPException

DIRECTORY_COLUMNS = "id,name,phone,email,favourite,version,preferred_name,alternative_phone"


def phone_key(value):
    digits = "".join(c for c in value if c.isdecimal())
    if digits.startswith("0061"):
        return "0" + digits[4:].lstrip("0")
    if digits.startswith("61"):
        return "0" + digits[2:].lstrip("0")
    return digits


def setup(db):
    db.execute("""CREATE TABLE IF NOT EXISTS client_directory (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT NOT NULL,
        favourite INTEGER NOT NULL DEFAULT 0, version INTEGER NOT NULL DEFAULT 1,
        preferred_name TEXT NOT NULL DEFAULT '', alternative_phone TEXT NOT NULL DEFAULT '')""")
    if "preferred_name" not in {row[1] for row in db.execute("PRAGMA table_info(client_directory)")}:
        db.execute("ALTER TABLE client_directory ADD COLUMN preferred_name TEXT NOT NULL DEFAULT ''")
        db.execute("ALTER TABLE client_directory ADD COLUMN alternative_phone TEXT NOT NULL DEFAULT ''")
        db.execute("DROP TRIGGER IF EXISTS directory_insert")
        db.execute("DROP TRIGGER IF EXISTS directory_update")
    db.execute("""CREATE TABLE IF NOT EXISTS client_groups (
        client_id TEXT NOT NULL, label TEXT NOT NULL COLLATE NOCASE, PRIMARY KEY(client_id, label))""")
    db.execute("CREATE INDEX IF NOT EXISTS directory_names ON client_directory(name COLLATE NOCASE, id)")
    db.execute("CREATE INDEX IF NOT EXISTS directory_favourites ON client_directory(favourite,name COLLATE NOCASE,id)")
    db.execute("CREATE INDEX IF NOT EXISTS directory_labels ON client_groups(label,client_id)")
    columns = "name,phone,email,preferred_name,alternative_phone"
    fields = ",".join(f"coalesce(json_extract(doc,'$.{col}'),'')" for col in columns.split(","))
    db.execute(f"""INSERT INTO client_directory(id,{columns})
        SELECT id,{fields} FROM clients c WHERE NOT EXISTS (SELECT 1 FROM client_directory d WHERE d.id=c.id)""")
    new_fields = fields.replace("doc,", "new.doc,")
    db.execute(f"""CREATE TRIGGER IF NOT EXISTS directory_insert AFTER INSERT ON clients BEGIN
        INSERT INTO client_directory(id,{columns}) VALUES (new.id,{new_fields}); END""")
    db.execute(f"""CREATE TRIGGER IF NOT EXISTS directory_update AFTER UPDATE OF doc ON clients BEGIN
        UPDATE client_directory SET ({columns})=({new_fields}),version=version+1
        WHERE id=new.id AND ({columns}) IS NOT ({new_fields}); END""")


def entries(db, rows):
    items = [dict(id=i, name=n, phone=p, email=e, favourite=bool(f), version=v, groups=[],
                  preferred_name=preferred, alternative_phone=alt)
             for i, n, p, e, f, v, preferred, alt in rows]
    by_id = {item["id"]: item for item in items}
    if by_id:
        placeholders = ",".join("?" for _ in by_id)
        for cid, label in db.execute(f"""SELECT client_id,label FROM client_groups
                WHERE client_id IN ({placeholders}) ORDER BY label""", list(by_id)):
            by_id[cid]["groups"].append(label)
    return items


def entry(db, cid):
    rows = entries(db, db.execute(f"SELECT {DIRECTORY_COLUMNS} FROM client_directory WHERE id=?", (cid,)))
    if not rows:
        raise HTTPException(404, "Client not found.")
    return rows[0]


def replace_groups(db, cid, labels):
    canonical = {s.casefold(): s for (s,) in db.execute("SELECT DISTINCT label FROM client_groups")}
    db.execute("DELETE FROM client_groups WHERE client_id=?", (cid,))
    db.executemany("INSERT INTO client_groups(client_id,label) VALUES(?,?)",
                   [(cid, canonical.get(label.casefold(), label)) for label in labels])


def search(db, name, phone, email, favourite, group, page, size):
    db.create_function("fold", 1, fold, deterministic=True)
    db.create_function("phone_key", 1, phone_key, deterministic=True)
    terms, values = [], []
    for word in fold(name).split():
        terms.append("instr(fold(name || ' ' || preferred_name), ?) > 0")
        values.append(word)
    if phone.strip():
        terms.append("(instr(phone_key(phone), ?) > 0 OR instr(phone_key(alternative_phone), ?) > 0)")
        values.extend([phone_key(phone) or "invalid"] * 2)
    if email.strip():
        terms.append("instr(lower(email), ?) > 0")
        values.append(email.strip().lower())
    if favourite:
        terms.append("favourite=1")
    if group:
        terms.append("id IN (SELECT client_id FROM client_groups WHERE label=?)")
        values.append(group)
    where = " WHERE " + " AND ".join(terms) if terms else ""
    total = db.execute("SELECT count(*) FROM client_directory" + where, values).fetchone()[0]
    page = min(page, max(1, (total + size - 1) // size))
    rows = db.execute(f"SELECT {DIRECTORY_COLUMNS} FROM client_directory"
                      + where + " ORDER BY name COLLATE NOCASE,id LIMIT ? OFFSET ?", [*values, size, (page-1)*size])
    return dict(items=entries(db, rows), total=total, page=page)
