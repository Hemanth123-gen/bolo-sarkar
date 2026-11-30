"""Bolo-Sarkar server: one WebSocket per conversation, plus the web page, audio clips and the conversations API.

One voice turn: the browser sends her speech (16 kHz PCM) when she stops talking -> speech to text ->
understanding -> rules -> reply lines with pre-made audio. Every turn is logged with its timing.
"""
import asyncio
import base64
import logging
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.staticfiles import StaticFiles

from . import content, speech_to_text, storage, text_to_speech
from .conversation import Conversation, Reply
from .settings import APP_VOICE, AUDIO_CACHE_DIR, DEMO_VOICE, LANGUAGES, MODEL_THREADS, STATIC_DIR

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("bolo-sarkar")
state = {"ready": False}


@asynccontextmanager
async def lifespan(_: FastAPI):
    await asyncio.to_thread(speech_to_text.load)
    for lang in LANGUAGES:  # load the voices now so the first live sentence is fast
        await asyncio.to_thread(text_to_speech.ensure_clip, content.lines()["greeting"][lang], APP_VOICE[lang])
    storage.db()
    state["ready"] = True
    log.info("ready on http://localhost:8000 (model threads: %d)", MODEL_THREADS)
    yield


app = FastAPI(title="Bolo-Sarkar", lifespan=lifespan)


@app.get("/api/health")
def health() -> dict:
    return {"ready": state["ready"], "languages": LANGUAGES, "model_threads": MODEL_THREADS}


@app.get("/api/demo/{lang}")
def demo(lang: str) -> dict:
    if lang not in LANGUAGES:
        raise HTTPException(404)
    case = content.demo()[lang]
    voice = DEMO_VOICE[lang]
    clip = lambda text: {"text": text, "audio": f"/audio/{text_to_speech.ensure_clip(text, voice)}"}  # noqa: E731
    return {"opening": clip(case["opening"]), "answers": {k: clip(v) for k, v in case["answers"].items()}}


@app.get("/api/conversations")
def conversations() -> list[dict]:
    """Each session with its diagnosis title in Telugu, Hindi and English, so the page can show the chosen language."""
    rules = content.rules()
    titles = {r["id"]: r["title"] for r in rules["reasons"] + [rules["fallback"]]}
    return [{**s, "title": titles.get(s["reason_id"])} for s in storage.list_sessions()]


@app.get("/api/conversations/{session_id}")
def conversation_turns(session_id: str) -> list[dict]:
    return storage.get_turns(session_id)


def with_audio(lines: list[dict], lang: str) -> list[dict]:
    return [{**l, "audio": f"/audio/{text_to_speech.ensure_clip(l['text'], APP_VOICE[lang])}"} for l in lines]


@app.websocket("/ws")
async def voice(ws: WebSocket) -> None:
    await ws.accept()
    convo: Conversation | None = None
    session = ""
    cancelled: set[int] = set()

    async def send(reply: Reply, turn: int, heard: str = "", stt_ms: int | None = None, started: float | None = None):
        lines = await asyncio.to_thread(with_audio, reply.lines, convo.lang)
        if turn in cancelled:  # she interrupted: drop this reply
            return
        reply_ms = int((time.perf_counter() - started) * 1000) if started else None
        for l in reply.lines:
            storage.add_turn(session, "app", l["text"], l["en"], convo.facts, None, None)
        if reply.result:
            storage.finish(session, reply.result["reason_id"], reply.result["title"]["en"])
        await ws.send_json({
            "type": "reply", "turn": turn, "session": session, "heard": heard, "lines": lines,
            "asking": reply.asking, "result": reply.result, "command": reply.command, "facts": convo.facts,
            "timing": {"stt_ms": stt_ms, "reply_ms": reply_ms},
        })

    try:
        while True:
            msg = await ws.receive_json()
            kind = msg.get("type")
            turn = int(msg.get("turn", 0))
            if kind == "start":
                lang = msg.get("lang") if msg.get("lang") in LANGUAGES else "te"
                convo = Conversation(lang)
                session = storage.new_session(lang, bool(msg.get("demo")))
                await send(convo.greet(), turn)
            elif kind == "cancel":
                cancelled.add(turn)
            elif convo and kind in ("audio", "text"):
                started = time.perf_counter()
                stt_ms = None
                if kind == "audio":
                    audio = speech_to_text.pcm16_to_float(base64.b64decode(msg["pcm"]))
                    text = await asyncio.to_thread(speech_to_text.transcribe, audio, convo.lang)
                    stt_ms = int((time.perf_counter() - started) * 1000)
                else:
                    text = str(msg.get("text", ""))[:500]
                if turn in cancelled:
                    continue
                reply = convo.hear(text)
                storage.add_turn(session, "user", text, "", convo.facts, stt_ms,
                                 int((time.perf_counter() - started) * 1000))
                await send(reply, turn, heard=text, stt_ms=stt_ms, started=started)
    except WebSocketDisconnect:
        pass


AUDIO_CACHE_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/audio", StaticFiles(directory=AUDIO_CACHE_DIR), name="audio")
if STATIC_DIR.exists():
    app.mount("/", StaticFiles(directory=STATIC_DIR, html=True), name="web")
