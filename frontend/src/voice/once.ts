import type { MicVAD } from "@ricky0123/vad-web";
import { startMic } from "./mic";

type Options = {
  timeoutMs?: number;   // give up if she says nothing for this long
  joinMs?: number;      // numbers are said with pauses: pieces that follow within this time are joined into one answer
  onHearing?: () => void;
};

/**
 * Listen for one short answer (a name, a number, yes / no) and stop. Resolves with 16 kHz samples, or null if she
 * said nothing before the timeout or the recording was cancelled, or "noMic" if the microphone could not be opened. A fresh microphone stream is opened each time
 * and always closed afterwards.
 */
export function recordOnce({ timeoutMs = 9000, joinMs = 0, onHearing }: Options = {}): {
  done: Promise<Float32Array | null | "noMic">; cancel: () => void;
} {
  let vad: MicVAD | null = null;
  let finished = false;
  let resolve!: (v: Float32Array | null | "noMic") => void;
  const done = new Promise<Float32Array | null | "noMic">((r) => { resolve = r; });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const pieces: Float32Array[] = [];

  const joined = () => {
    if (!pieces.length) return null;
    const out = new Float32Array(pieces.reduce((n, p) => n + p.length + 3200, 0));
    let at = 0;
    for (const p of pieces) { out.set(p, at); at += p.length + 3200; } // 0.2 s of silence between pieces
    return out;
  };
  const finish = (value: Float32Array | null | "noMic") => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    const v = vad;
    vad = null;
    v?.destroy();
    resolve(value);
  };
  const arm = (ms: number, then: () => void) => { clearTimeout(timer); timer = setTimeout(then, ms); };

  startMic({
    onSpeechStart: () => { arm(25000, () => finish(joined())); onHearing?.(); },
    onSpeechEnd: (audio) => {
      pieces.push(audio);
      if (!joinMs) finish(joined());
      else arm(joinMs, () => finish(joined()));
    },
    onMisfire: () => arm(pieces.length ? Math.max(joinMs, 600) : timeoutMs, () => finish(joined())),
    onSilentMic: () => { if (!pieces.length) finish("noMic"); }, // volume 0 or muted: waiting would never help
  }).then((v) => {
    if (finished) v.destroy();
    else { vad = v; arm(timeoutMs, () => finish(null)); }
  }).catch(() => finish("noMic")); // blocked or no microphone: say so instead of waiting

  return { done, cancel: () => finish(null) };
}
