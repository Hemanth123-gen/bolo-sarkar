import { useState } from "react";
import { type Lang, en, t } from "../i18n";
import type { Result } from "../useVoice";

// A printable request letter (or complaint). Blanks for name, village and Aadhaar are filled by hand or by
// a volunteer: names are not taken by voice because speech recognition gets them wrong too often.
export default function Letter({ lang, result, kind }: { lang: Lang; result: Result | null; kind: "letter" | "complaint" }) {
  const [english, setEnglish] = useState(false);
  if (!result) {
    return (
      <div className="empty">
        <p>{t("start", lang)}</p>
        <a className="btn btn-primary" href="#/">{t("back", lang)} <small>{en("back")}</small></a>
      </div>
    );
  }
  const doc = kind === "letter" ? result.letter : result.complaint;
  const pick = (l: { text: string; en: string }) => (english ? l.en : l.text);
  const L = (key: Parameters<typeof t>[0]) => (english ? en(key) : t(key, lang));
  const today = new Date().toLocaleDateString(english ? "en-IN" : lang === "te" ? "te-IN" : "hi-IN", { day: "numeric", month: "long", year: "numeric" });

  return (
    <div className="letter-page">
      <div className="letter-tools no-print">
        <a className="btn" href="#/">← {t("back", lang)} <small>{en("back")}</small></a>
        <button className="btn" onClick={() => setEnglish((v) => !v)}>{english ? t("showNative", lang) : t("showEnglish", lang)}</button>
        <button className="btn btn-primary" onClick={() => print()}>{t("print", lang)} <small>{en("print")}</small></button>
      </div>

      <article className={`paper ${english ? "" : `lang-${lang}`}`}>
        <div className="paper-row">
          <div>
            <div className="field"><span>{L("name")}:</span><i /></div>
            <div className="field"><span>{L("village")}:</span><i /></div>
            <div className="field"><span>{L("aadhaar")}:</span><i /></div>
            <div className="field"><span>{L("phone")}:</span><i /></div>
          </div>
          <div className="date">{L("date")}: {today}</div>
        </div>

        <p className="to">{pick(doc.to)}</p>
        <p className="subject"><b>{L("subject")}:</b> {pick(doc.subject)}</p>
        <p>{english ? en("respected") : `${t("respected", lang)},`}</p>
        <p className="body">{pick(doc.body)}</p>

        <div className="sign">
          <p>{L("yoursFaithfully")},</p>
          <div className="sign-line" />
          <p>{L("signature")}</p>
        </div>
        <p className="made-with">{english ? "Bolo-Sarkar" : t("appName", lang)} · {pick(result.title)}</p>
      </article>
    </div>
  );
}
