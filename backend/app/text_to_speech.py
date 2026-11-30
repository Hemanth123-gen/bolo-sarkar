"""Text to speech with Piper voices.

Every fixed line is made once at build time (scripts/pregenerate_audio.py) and served from disk, so it plays
instantly. Any other line is made live (about 0.1-0.3 s) and cached.
"""
import hashlib
import io
import logging
import threading
import wave
from pathlib import Path

import onnxruntime as ort
from piper import PiperVoice, SynthesisConfig

from .settings import AUDIO_CACHE_DIR, MODEL_THREADS, MODELS_DIR, SPEECH_LENGTH_SCALE

log = logging.getLogger(__name__)
_voices: dict[str, PiperVoice] = {}
_lock = threading.Lock()


def clip_name(text: str, voice: str) -> str:
    key = f"{voice}|{SPEECH_LENGTH_SCALE}|{text.strip()}"
    return hashlib.sha1(key.encode("utf-8")).hexdigest()[:20] + ".wav"


def _voice(name: str) -> PiperVoice:
    if name not in _voices:
        path = MODELS_DIR / "voices" / f"{name}.onnx"
        voice = PiperVoice.load(path)
        so = ort.SessionOptions()
        so.intra_op_num_threads = MODEL_THREADS
        so.inter_op_num_threads = 1
        # Same thread fix as speech-to-text: 0.70 s -> 0.14 s per sentence in our tests.
        voice.session = ort.InferenceSession(str(path), sess_options=so, providers=["CPUExecutionProvider"])
        _voices[name] = voice
    return _voices[name]


def synthesize(text: str, voice: str) -> bytes:
    buf = io.BytesIO()
    with _lock, wave.open(buf, "wb") as wav:
        _voice(voice).synthesize_wav(text, wav, syn_config=SynthesisConfig(length_scale=SPEECH_LENGTH_SCALE))
    return buf.getvalue()


def ensure_clip(text: str, voice: str, cache_dir: Path = AUDIO_CACHE_DIR) -> str:
    """Return the clip file name for this text, making it if needed."""
    name = clip_name(text, voice)
    path = cache_dir / name
    if not path.exists():
        cache_dir.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".tmp")
        tmp.write_bytes(synthesize(text, voice))
        tmp.replace(path)
    return name
