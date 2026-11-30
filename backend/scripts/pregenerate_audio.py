"""Turn every fixed spoken line (and the demo case) into audio at build time, so replies play instantly."""
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import content, documents, text_to_speech  # noqa: E402
from app.settings import APP_VOICE, DEMO_VOICE, LANGUAGES  # noqa: E402


def main() -> None:
    started = time.time()
    count = 0
    for lang in LANGUAGES:
        for text in documents.all_spoken_lines(lang):
            text_to_speech.ensure_clip(text, APP_VOICE[lang])
            count += 1
        case = content.demo()[lang]
        for text in [case["opening"], *case["answers"].values()]:
            text_to_speech.ensure_clip(text, DEMO_VOICE[lang])
            count += 1
    print(f"made {count} audio clips in {time.time() - started:.0f}s")


if __name__ == "__main__":
    main()
