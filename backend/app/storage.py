"""SQLite storage for the Conversations page: every turn, what was heard, the reply, and how long it took."""
import json
import sqlite3
import threading
import time
import uuid

from .settings import DATA_DIR

_lock = threading.Lock()
_db: sqlite3.Connection | None = None


def db() -> sqlite3.Connection:
    global _db
    if _db is None:
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        _db = sqlite3.connect(DATA_DIR / "bolo-sarkar.db", check_same_thread=False)
        _db.row_factory = sqlite3.Row
        _db.executescript(
            """
            CREATE TABLE IF NOT EXISTS sessions (
                id TEXT PRIMARY KEY, lang TEXT, started_at REAL, demo INTEGER DEFAULT 0,
                reason_id TEXT, reason_title TEXT);
            CREATE TABLE IF NOT EXISTS turns (
                id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT, at REAL, speaker TEXT,
                text TEXT, en TEXT, facts TEXT, stt_ms INTEGER, reply_ms INTEGER);
            """
        )
    return _db


def new_session(lang: str, demo: bool = False) -> str:
    sid = uuid.uuid4().hex[:12]
    with _lock:
        db().execute("INSERT INTO sessions (id, lang, started_at, demo) VALUES (?, ?, ?, ?)", (sid, lang, time.time(), int(demo)))
        db().commit()
    return sid


def add_turn(session_id: str, speaker: str, text: str, en: str = "", facts: dict | None = None,
             stt_ms: int | None = None, reply_ms: int | None = None) -> None:
    with _lock:
        db().execute(
            "INSERT INTO turns (session_id, at, speaker, text, en, facts, stt_ms, reply_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (session_id, time.time(), speaker, text, en, json.dumps(facts or {}, ensure_ascii=False), stt_ms, reply_ms),
        )
        db().commit()


def finish(session_id: str, reason_id: str, title: str) -> None:
    with _lock:
        db().execute("UPDATE sessions SET reason_id = ?, reason_title = ? WHERE id = ?", (reason_id, title, session_id))
        db().commit()


def list_sessions(limit: int = 50) -> list[dict]:
    rows = db().execute(
        """SELECT s.*, COUNT(t.id) AS turns, AVG(t.reply_ms) AS avg_reply_ms
           FROM sessions s LEFT JOIN turns t ON t.session_id = s.id
           GROUP BY s.id HAVING turns > 1 ORDER BY s.started_at DESC LIMIT ?""",
        (limit,),
    ).fetchall()
    return [dict(r) for r in rows]


def get_turns(session_id: str) -> list[dict]:
    rows = db().execute("SELECT * FROM turns WHERE session_id = ? ORDER BY id", (session_id,)).fetchall()
    return [{**dict(r), "facts": json.loads(r["facts"] or "{}")} for r in rows]
