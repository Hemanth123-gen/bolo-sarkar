"""End-to-end check over the real WebSocket: speaks the demo case (audio, not text) to a running server and
reports what was heard, the diagnosis, and how long each reply took.

Run while the app is up:  docker compose exec bolo-sarkar python scripts/check_latency.py
"""
import asyncio
import base64
import io
import json
import statistics
import sys
import time
import urllib.request
import wave

import numpy as np
import websockets

BASE = "localhost:8000"


def wav_to_pcm16k(url: str) -> bytes:
    with urllib.request.urlopen(f"http://{BASE}{url}") as resp, wave.open(io.BytesIO(resp.read())) as w:
        rate = w.getframerate()
        audio = np.frombuffer(w.readframes(w.getnframes()), "<i2").astype(np.float32)
    resampled = np.interp(np.arange(0, len(audio), rate / 16000), np.arange(len(audio)), audio)
    return resampled.astype("<i2").tobytes()


async def run(lang: str) -> bool:
    demo = json.load(urllib.request.urlopen(f"http://{BASE}/api/demo/{lang}"))
    async with websockets.connect(f"ws://{BASE}/ws", max_size=None) as ws:
        await ws.send(json.dumps({"type": "start", "lang": lang, "turn": 0}))
        reply = json.loads(await ws.recv())
        clip, turn, times = demo["opening"], 0, []
        while True:
            turn += 1
            pcm = wav_to_pcm16k(clip["audio"])
            started = time.perf_counter()
            await ws.send(json.dumps({"type": "audio", "turn": turn, "pcm": base64.b64encode(pcm).decode()}))
            reply = json.loads(await ws.recv())
            ms = (time.perf_counter() - started) * 1000
            times.append(ms)
            print(f"  said : {clip['text']}\n  heard: {reply['heard']}\n  reply in {ms:.0f} ms (speech-to-text {reply['timing']['stt_ms']} ms)"
                  f" -> {'RESULT ' + reply['result']['reason_id'] if reply['result'] else 'asks ' + str(reply['asking'])}")
            if reply["result"] or turn > 10:
                break
            clip = demo["answers"][reply["asking"]]
    ok = bool(reply["result"]) and reply["result"]["reason_id"] == "mapping_correction"
    print(f"[{lang}] {'PASS' if ok else 'FAIL'}: {turn} turns, server reply avg {statistics.mean(times):.0f} ms, max {max(times):.0f} ms"
          f" (+0.6 s end-of-speech wait in the browser)\n")
    return ok


if __name__ == "__main__":
    results = [asyncio.run(run(lang)) for lang in (sys.argv[1:] or ["te", "hi"])]
    sys.exit(0 if all(results) else 1)
