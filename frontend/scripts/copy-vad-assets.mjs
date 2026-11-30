// Copy the speech-detection model and its WebAssembly runtime next to the page, so the app works
// offline and never loads code from a CDN.
import { copyFileSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

const out = "public/vad";
mkdirSync(out, { recursive: true });
const vad = "node_modules/@ricky0123/vad-web/dist";
for (const f of ["silero_vad_v5.onnx", "silero_vad_legacy.onnx", "vad.worklet.bundle.min.js"]) copyFileSync(join(vad, f), join(out, f));
const ort = "node_modules/onnxruntime-web/dist";
for (const f of readdirSync(ort)) if (/^ort-wasm.*\.(wasm|mjs)$/.test(f)) copyFileSync(join(ort, f), join(out, f));
console.log("speech-detection files copied to", out);
