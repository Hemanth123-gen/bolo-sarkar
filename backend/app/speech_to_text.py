"""Speech to text: AI4Bharat IndicConformer (Telugu, Hindi), ONNX int8, run with onnx-asr on CPU."""
import logging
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
        model = onnx_asr.load_model(
            "nemo-conformer-ctc", MODELS_DIR / f"stt-{lang}", quantization="int8", sess_options=_session_options()
        )
        model.recognize(np.zeros(16000, dtype=np.float32), sample_rate=16000)
        _models[lang] = model
        log.info("speech-to-text %s ready in %.1fs (%d threads)", lang, time.time() - started, MODEL_THREADS)


def transcribe(audio: np.ndarray, lang: str) -> str:
    """audio: mono float32 samples in [-1, 1] at 16 kHz."""
    if audio.size < 1600:  # under 0.1 s: nothing useful was said
        return ""
    # A little silence on both sides helps the model with very short answers ("అవును", "हाँ").
    pad = np.zeros(4000, dtype=np.float32)
    return _models[lang].recognize(np.concatenate([pad, audio.astype(np.float32), pad]), sample_rate=16000).strip()


def pcm16_to_float(data: bytes) -> np.ndarray:
    return np.frombuffer(data, dtype="<i2").astype(np.float32) / 32768.0
