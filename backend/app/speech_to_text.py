"""Speech to text, ONNX int8 on CPU with onnx-asr: AI4Bharat IndicConformer (Telugu, Hindi), Whisper base (English)."""
import logging
import re
import time

import numpy as np
import onnx_asr
import onnxruntime as ort

from .settings import LANGUAGES, MODEL_THREADS, MODELS_DIR

log = logging.getLogger(__name__)
_models: dict = {}


def _session_options() -> ort.SessionOptions:
    so = ort.SessionOptions()
    so.intra_op_num_threads = MODEL_THREADS
    so.inter_op_num_threads = 1
    return so


def load() -> None:
    """Load every language model once at startup and warm it up, so the first real request is fast."""
    for lang in LANGUAGES:
        started = time.time()
        kind = "whisper-ort" if lang == "en" else "nemo-conformer-ctc"
        model = onnx_asr.load_model(kind, MODELS_DIR / f"stt-{lang}", quantization="int8", sess_options=_session_options())
        model.recognize(np.zeros(16000, dtype=np.float32), sample_rate=16000, **_options(lang))
        _models[lang] = model
        log.info("speech-to-text %s ready in %.1fs (%d threads)", lang, time.time() - started, MODEL_THREADS)


def _options(lang: str) -> dict:
    return {"language": "en"} if lang == "en" else {}  # Whisper: fix the language, never guess it


def transcribe(audio: np.ndarray, lang: str) -> str:
    """audio: mono float32 samples in [-1, 1] at 16 kHz."""
    if audio.size < 1600:  # under 0.1 s: nothing useful was said
        return ""
    # A little silence on both sides helps the model with very short answers ("అవును", "हाँ").
    pad = np.zeros(4000, dtype=np.float32)
    text = _models[lang].recognize(np.concatenate([pad, audio.astype(np.float32), pad]), sample_rate=16000, **_options(lang))
    return clean(text)


def clean(text: str) -> str:
    """Whisper marks noise as '[BLANK_AUDIO]', '[MUSIC]', '(humming)': drop those, so humming is ignored as usual."""
    return re.sub(r"\[[^\]]*\]|\([^)]*\)|\*[^*]*\*", " ", text).strip()


def pcm16_to_float(data: bytes) -> np.ndarray:
    return np.frombuffer(data, dtype="<i2").astype(np.float32) / 32768.0
