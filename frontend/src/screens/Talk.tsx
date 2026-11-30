import { useEffect, useRef, useState } from "react";
import { type Lang, en, factLabels, t, yesNoLabels } from "../i18n";
import type { useVoice } from "../useVoice";
import ResultCard from "./ResultCard";

type Voice = ReturnType<typeof useVoice>;

const statusKey = {
  idle: "start", connecting: "connecting", listening: "listening", hearing: "hearing", thinking: "thinking", speaking: "speaking",
} as const;

export default function Talk({ lang, voice }: { lang: Lang; voice: Voice }) {
  const { status, bubbles, current, facts, result, replySeconds, error, demoRunning } = voice;
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const transcriptEnd = useRef<HTMLDivElement>(null);
  const active = status !== "idle";

  useEffect(() => { transcriptEnd.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [bubbles.length]);
  useEffect(() => { if (result) document.getElementById("result")?.scrollIntoView({ behavior: "smooth", block: "start" }); }, [result]);

  const chips = Object.entries(facts).flatMap(([name, value]) => {
    if (factLabels[name]?.[value]) return [{ name, label: factLabels[name][value], ok: true }];
    if (yesNoLabels[name] && (value === "yes" || value === "no")) return [{ name, label: yesNoLabels[name], ok: value === "yes" }];
    return [];
  });

  const onMic = () => (active && !demoRunning ? voice.stop() : voice.start());

  return (
    <div className="talk">
      {!active && !result && (
        <section className="intro">
          <h1>{t("tagline", lang)}</h1>
          <p className="en">{en("tagline")}</p>
        </section>
      )}

      <section className={`stage stage-${status}`} aria-live="polite">
        <button
          className={`mic mic-${status} ${demoRunning ? "mic-demo" : ""}`}
          onClick={onMic}
          disabled={demoRunning || status === "connecting"}
          aria-label={active ? en("stop") : en("start")}
        >
          <span className="mic-ring" aria-hidden="true" />
          <span className="mic-ring two" aria-hidden="true" />
          <svg viewBox="0 0 24 24" width="56" height="56" aria-hidden="true">
            {active && !demoRunning ? (
              <rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" />
            ) : (
              <>
                <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
                <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
              </>
            )}
          </svg>
        </button>

        <div className="status">
          <div className="status-native">{demoRunning && status === "hearing" ? t("demoRunning", lang) : t(statusKey[status], lang)}</div>
          <div className="en">{demoRunning && status === "hearing" ? en("demoRunning") : en(statusKey[status])}</div>
          {!active && <p className="hint">{t("startHint", lang)} <span className="en">{en("startHint")}</span></p>}
        </div>

        {current && active && (
          <div className="now-saying">
            <p className="now-native">{current.text}</p>
            <p className="en">{current.en}</p>
          </div>
        )}

        {error && (
          <div className="alert" role="alert">
            {t(error === "mic" ? "micBlocked" : error, lang)}
            <span className="en">{en(error === "mic" ? "micBlocked" : error)}</span>
          </div>
        )}

        <div className="controls">
          {!active && (
            <button className="btn btn-demo" onClick={voice.startDemo}>
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor" /></svg>
              <span>{t("demo", lang)}</span><small>{en("demo")}</small>
            </button>
          )}
          {active && !demoRunning && (
            <>
              <button className="btn" onClick={voice.repeat}><span>{t("repeat", lang)}</span><small>{en("repeat")}</small></button>
              <button className="btn" onClick={voice.start}><span>{t("restart", lang)}</span><small>{en("restart")}</small></button>
            </>
          )}
          {demoRunning && (
            <button className="btn" onClick={voice.stop}><span>{t("stop", lang)}</span><small>{en("stop")}</small></button>
          )}
          {active && !demoRunning && (
            <button className="btn btn-quiet" onClick={() => setTyping((v) => !v)} aria-expanded={typing}>
              <span>{t("typeInstead", lang)}</span><small>{en("typeInstead")}</small>
            </button>
          )}
        </div>

        {typing && active && (
          <form className="typebox" onSubmit={(e) => { e.preventDefault(); voice.sendText(text); setText(""); }}>
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t("typeInstead", lang)} aria-label={en("typeInstead")} />
            <button className="btn btn-primary" type="submit">{t("send", lang)}</button>
          </form>
        )}

        {replySeconds !== null && (
          <div className="latency" title="Time from the end of your speech to the start of the reply">
            {t("replyTime", lang)}: <b>{replySeconds.toFixed(1)} {t("seconds", lang)}</b>
            <span className="en">{en("replyTime")}: {replySeconds.toFixed(1)} s</span>
          </div>
        )}
      </section>

      {chips.length > 0 && (
        <section className="facts" aria-label={en("understood")}>
          <h2>{t("understood", lang)}<span className="en">{en("understood")}</span></h2>
          <ul>
            {chips.map((c) => (
              <li key={c.name} className={c.ok ? "chip" : "chip chip-no"}>
                <span aria-hidden="true">{c.ok ? "✓" : "✗"}</span> {c.label[lang]} <small>{c.label.en}</small>
              </li>
            ))}
          </ul>
        </section>
      )}

      {bubbles.length > 0 && (
        <section className="transcript" aria-label="Conversation">
          {bubbles.map((b, i) => (
            <div key={i} className={`bubble from-${b.who}`}>
              {b.who === "user" && <span className="who">{t("heard", lang)}{b.demo ? ` · ${t("demoTag", lang)}` : ""}</span>}
              <p>{b.text}</p>
              {b.en && <p className="en">{b.en}</p>}
              {b.heard && <p className="heard"><span className="who">{t("heardBy", lang)}</span>{b.heard}</p>}
            </div>
          ))}
          <div ref={transcriptEnd} />
        </section>
      )}

      {result && <ResultCard lang={lang} result={result} onNew={voice.start} />}
    </div>
  );
}
