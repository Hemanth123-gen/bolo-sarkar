import { useEffect, useRef, useState } from "react";
import { type Key, type Lang, en, locale, t } from "../i18n";
import type { Line, Result } from "../useVoice";
import { Player, floatToBase64Pcm16 } from "../voice/audio";
import { recordOnce } from "../voice/once";

// A printable request letter (or complaint). Name, village, Aadhaar last 4 digits and phone can be filled by voice,
// by typing, or left blank to write by hand. Speech recognition gets names and numbers wrong more often than
// ordinary answers, so every value is shown, read back and confirmed; it can always be corrected by typing.
// The values stay in this browser (sessionStorage) and are never sent to be stored.

type Field = "name" | "village" | "aadhaar4" | "phone";
const FIELDS: Field[] = ["name", "village", "aadhaar4", "phone"];
const LABEL: Record<Field, Key> = { name: "name", village: "village", aadhaar4: "aadhaar", phone: "phone" };
const DIGITS: Partial<Record<Field, number>> = { aadhaar4: 4, phone: 10 };
type Values = Record<Field, string>;
type Phase = "asking" | "listening" | "hearing" | "checking" | "confirm";
type FormLines = { questions: Record<Field, Line>; fill_intro: Line; fill_retry: Line; fill_done: Line };
type Heard = { heard: string; value: string; ok: boolean; skip: boolean; confirm: Line | null };
type Outcome = "done" | "skip" | "failed" | "stopped" | "noMic";

const EMPTY: Values = { name: "", village: "", aadhaar4: "", phone: "" };
function loadValues(): Values {
  try { return { ...EMPTY, ...JSON.parse(sessionStorage.getItem("letterFields") || "{}") }; } catch { return EMPTY; }
}

const MicIcon = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
    <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
    <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
  </svg>
);

export default function Letter({ lang, result, kind }: { lang: Lang; result: Result | null; kind: "letter" | "complaint" }) {
  const [english, setEnglish] = useState(false);
  const [values, setValues] = useState<Values>(loadValues);
  const [active, setActive] = useState<Field | null>(null);
  const [phase, setPhase] = useState<Phase | null>(null);
  const [question, setQuestion] = useState<Line | null>(null);
  type Note = "notHeardField" | "checkDigits" | "micBlocked";
  const [notes, setNotes] = useState<Partial<Record<Field, Note>>>({});
  const [guided, setGuided] = useState(false);
  const player = useRef(new Player());
  const run = useRef(0);
  const cancelRec = useRef<(() => void) | null>(null);
  const linesCache = useRef<{ lang: Lang; lines: FormLines } | null>(null);

  useEffect(() => { try { sessionStorage.setItem("letterFields", JSON.stringify(values)); } catch { /* fine */ } }, [values]);
  useEffect(() => () => stopAll(), []); // leaving the page: stop talking and close the microphone

  const setValue = (f: Field, v: string) => setValues((x) => ({ ...x, [f]: v }));
  const setNote = (f: Field, n: Note | null) =>
    setNotes((x) => { const y = { ...x }; if (n) y[f] = n; else delete y[f]; return y; });

  function stopAll() {
    run.current++;
    player.current.stop();
    cancelRec.current?.();
    cancelRec.current = null;
    setActive(null); setPhase(null); setQuestion(null); setGuided(false);
  }

  async function formLines(): Promise<FormLines> {
    if (linesCache.current?.lang !== lang) linesCache.current = { lang, lines: await (await fetch(`/api/form/${lang}`)).json() };
    return linesCache.current.lines;
  }

  async function say(line: Line, ask = false) {
    if (ask) setQuestion(line);
    return player.current.playAll([line.audio!]);
  }

  async function listen(id: number, joinMs: number, timeoutMs = 9000) {
    setPhase("listening");
    const rec = recordOnce({ joinMs, timeoutMs, onHearing: () => { if (id === run.current) setPhase("hearing"); } });
    cancelRec.current = rec.cancel;
    const samples = await rec.done;
    if (cancelRec.current === rec.cancel) cancelRec.current = null;
    return samples;
  }

  async function hear(field: Field, samples: Float32Array, confirm = false) {
    const res = await fetch("/api/form/hear", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lang, field, pcm: floatToBase64Pcm16(samples), confirm }),
    });
    return res.json();
  }

  /** Ask for one field, hear it, read it back and wait for yes / no. Two tries, then leave it for typing. */
  async function fillOne(field: Field, id: number, lines: FormLines): Promise<Outcome> {
    const live = () => id === run.current;
    setActive(field);
    setNote(field, null);
    for (let attempt = 0; attempt < 2; attempt++) {
      setPhase("asking");
      if (!(await say(attempt ? lines.fill_retry : lines.questions[field], true)) || !live()) return "stopped";
      const samples = await listen(id, DIGITS[field] ? 1500 : 0);
      if (!live()) return "stopped";
      if (samples === "noMic") { setNote(field, "micBlocked"); return "noMic"; }
      if (!samples) { setNote(field, "notHeardField"); continue; }
      setPhase("checking");
      const res: Heard = await hear(field, samples);
      if (!live()) return "stopped";
      if (res.skip) return "skip";
      if (!res.value) { setNote(field, "notHeardField"); continue; }
      setValue(field, res.value);
      setNote(field, !res.ok && DIGITS[field] ? "checkDigits" : null);
      setPhase("confirm");
      if (res.confirm && !(await say(res.confirm))) return live() ? "done" : "stopped";
      if (!live()) return "stopped";
      const answer = await listen(id, 0, 7000);
      if (!live()) return "stopped";
      if (!answer || answer === "noMic") { setPhase(null); return "done"; } // no answer or she tapped "Correct": keep it
      setPhase("checking");
      const yn: { answer: string | null } = await hear(field, answer, true);
      if (!live()) return "stopped";
      if (yn.answer !== "no") return "done";
      setValue(field, "");
    }
    return "failed";
  }

  async function startField(field: Field) {
    stopAll();
    const id = run.current;
    const lines = await formLines();
    if (id !== run.current) return;
    await fillOne(field, id, lines);
    if (id === run.current) { setActive(null); setPhase(null); setQuestion(null); }
  }

  async function fillAll() {
    stopAll();
    const id = run.current;
    setGuided(true);
    const lines = await formLines();
    if (id !== run.current) return;
    setQuestion(lines.fill_intro);
    if (!(await say(lines.fill_intro)) || id !== run.current) return;
    for (const field of FIELDS) {
      const outcome = await fillOne(field, id, lines);
      if (outcome === "stopped") return;
      if (outcome === "noMic") { stopAll(); return; } // no microphone: asking the next field would not help
    }
    setActive(null); setPhase(null); setQuestion(lines.fill_done);
    await say(lines.fill_done);
    if (id === run.current) { setQuestion(null); setGuided(false); }
  }

  if (!result) {
    return (
      <div className="empty">
        <p>{t("start", lang)}</p>
        <a className="btn btn-primary" href="#/">{t("back", lang)} <small>{en("back")}</small></a>
      </div>
    );
  }
  const doc = kind === "letter" ? result.letter : result.complaint;
  const details = kind === "letter" ? result.letter.details : undefined;
  const pick = (l: { text: string; en: string }) => (english ? l.en : l.text);
  const L = (key: Key) => (english ? en(key) : t(key, lang));
  const today = new Date().toLocaleDateString(english ? "en-IN" : locale(lang), { day: "numeric", month: "long", year: "numeric" });
  const busy = active !== null || guided;

  const status = (f: Field) => {
    if (active !== f || !phase) return null;
    if (phase === "confirm") {
      return (
        <div className="field-status confirm no-print" role="status">
          <b>{t("isRight", lang)}</b><span className="en">{en("isRight")}</span>
          <div className="field-actions">
            <button className="btn btn-primary" onClick={() => { player.current.stop(); cancelRec.current?.(); }}>✓ {t("correct", lang)}<small>{en("correct")}</small></button>
            <button className="btn" onClick={() => startField(f)}>↻ {t("sayAgain", lang)}<small>{en("sayAgain")}</small></button>
          </div>
        </div>
      );
    }
    const key: Key = phase === "asking" ? "speakField" : phase === "checking" ? "thinking" : phase;
    return (
      <div className={`field-status no-print phase-${phase}`} role="status">
        {phase === "asking" && question ? question.text : t(key, lang)}
        <span className="en">{phase === "asking" && question ? question.en : en(key)}</span>
      </div>
    );
  };

  return (
    <div className="letter-page">
      <div className="letter-tools no-print">
        <a className="btn" href="#/">← {t("back", lang)} <small>{en("back")}</small></a>
        {lang !== "en" && (
          <button className="btn" onClick={() => setEnglish((v) => !v)}>{english ? t("showNative", lang) : t("showEnglish", lang)}</button>
        )}
        <button className="btn btn-primary" onClick={() => { stopAll(); print(); }}>{t("print", lang)} <small>{en("print")}</small></button>
      </div>

      <section className="fill no-print">
        <button className={`btn btn-big ${busy ? "" : "btn-primary"}`} onClick={busy ? stopAll : fillAll}>
          {busy ? <span>■ {t("stop", lang)}</span> : <span className="fill-label"><MicIcon /> {t("fillByVoice", lang)}</span>}
          <small>{busy ? en("stop") : en("fillByVoice")}</small>
        </button>
        <div>
          <p className="fill-hint">{t("fillHint", lang)}<span className="en">{en("fillHint")}</span></p>
          {guided && question && !active && <p className="fill-now">{question.text}<span className="en">{question.en}</span></p>}
          <p className="muted">🔒 {t("detailsPrivate", lang)}</p>
        </div>
      </section>

      <article className={`paper ${english ? "" : `lang-${lang}`}`}>
        <div className="paper-row">
          <div className="fields">
            {FIELDS.map((f) => (
              <div key={f} className={`field-wrap ${active === f ? "field-active" : ""}`}>
                <div className="field">
                  <label htmlFor={`f-${f}`}>{L(LABEL[f])}:</label>
                  <input
                    id={`f-${f}`}
                    value={values[f]}
                    inputMode={DIGITS[f] ? "numeric" : "text"}
                    maxLength={DIGITS[f] ? undefined : 80}
                    autoComplete="off"
                    onChange={(e) => {
                      setValue(f, DIGITS[f] ? e.target.value.replace(/\D/g, "").slice(0, DIGITS[f]) : e.target.value);
                      setNote(f, null);
                    }}
                  />
                  <button
                    className={`field-mic no-print ${active === f ? "on" : ""}`}
                    onClick={() => (active === f ? stopAll() : startField(f))}
                    aria-label={`${en("speakField")}: ${en(LABEL[f])}`}
                    title={t("speakField", lang)}
                  >
                    {active === f ? <span aria-hidden="true">■</span> : <MicIcon />}
                  </button>
                </div>
                {status(f)}
                {notes[f] && active !== f && (
                  <div className="field-note no-print">{t(notes[f]!, lang)}<span className="en">{en(notes[f]!)}</span></div>
                )}
              </div>
            ))}
          </div>
          <div className="date">{L("date")}: {today}</div>
        </div>

        <p className="to">{pick(doc.to)}</p>
        <p className="subject"><b>{L("subject")}:</b> {pick(doc.subject)}</p>
        <p>{english ? en("respected") : `${t("respected", lang)},`}</p>
        {details?.text && <p className="body">{pick(details)}</p>}
        <p className="body">{pick(doc.body)}</p>

        <div className="sign">
          <p>{L("yoursFaithfully")},</p>
          {values.name && <p className="sign-name">{values.name}</p>}
          <div className="sign-line" />
          <p>{L("signature")}</p>
        </div>
        <p className="made-with">{english ? "Bolo-Sarkar" : t("appName", lang)} · {pick(result.title)}</p>
      </article>
    </div>
  );
}
