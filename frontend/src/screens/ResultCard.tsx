import { useState } from "react";
import { type Lang, en, t } from "../i18n";
import type { Result } from "../useVoice";

export default function ResultCard({ lang, result, onNew }: { lang: Lang; result: Result; onNew: () => void }) {
  const [ticked, setTicked] = useState<boolean[]>(() => result.documents.map(() => false));
  return (
    <section className="result" id="result" aria-labelledby="result-title">
      <div className="result-head">
        {result.number > 0 && <span className="badge">{result.number}/8</span>}
        <div>
          <div className="eyebrow">{t("reason", lang)}<span className="en">{en("reason")}</span></div>
          <h2 id="result-title">{result.title.text}</h2>
          <p className="en">{result.title.en}</p>
        </div>
      </div>

      <ol className="explain">
        {result.explain.map((l, i) => (
          <li key={i}><p>{l.text}</p><p className="en">{l.en}</p></li>
        ))}
      </ol>

      <div className="say">
        <div className="eyebrow">{t("whatToSay", lang)}<span className="en">{en("whatToSay")}</span></div>
        <blockquote><p>“{result.say.text}”</p><p className="en">{result.say.en}</p></blockquote>
      </div>

      <div className="docs">
        <div className="eyebrow">{t("bring", lang)}<span className="en">{en("bring")}</span></div>
        <ul>
          {result.documents.map((d, i) => (
            <li key={i}>
              <label>
                <input type="checkbox" checked={ticked[i]} onChange={() => setTicked((x) => x.map((v, j) => (j === i ? !v : v)))} />
                <span><span className={ticked[i] ? "done" : ""}>{d.text}</span><span className="en">{d.en}</span></span>
              </label>
            </li>
          ))}
        </ul>
      </div>

      <div className="result-actions">
        <a className="btn btn-primary" href="#/letter"><span>{t("letter", lang)}</span><small>{en("letter")}</small></a>
        <a className="btn" href="#/complaint"><span>{t("complaint", lang)}</span><small>{en("complaint")}</small></a>
        <button className="btn btn-quiet" onClick={onNew}><span>{t("newCase", lang)}</span><small>{en("newCase")}</small></button>
      </div>
    </section>
  );
}
