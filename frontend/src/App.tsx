import { useEffect, useState } from "react";
import { type Lang, en, t } from "./i18n";
import { useVoice } from "./useVoice";
import Talk from "./screens/Talk";
import Letter from "./screens/Letter";
import Conversations from "./screens/Conversations";
import HistoryPanel from "./screens/HistoryPanel";

type Route = "talk" | "letter" | "complaint" | "conversations";
const routeFromHash = (): Route => {
  const h = location.hash.replace("#/", "").split("?")[0];
  return h === "letter" || h === "complaint" || h === "conversations" ? h : "talk";
};

function loadLang(): Lang {
  try { return (localStorage.getItem("lang") as Lang) === "hi" ? "hi" : "te"; } catch { return "te"; }
}

export default function App() {
  const [lang, setLang] = useState<Lang>(loadLang);
  const [route, setRoute] = useState<Route>(routeFromHash);
  // English helper lines are off by default: Telugu screen = all Telugu. Judges can switch them on.
  const [showEn, setShowEn] = useState(() => { try { return localStorage.getItem("showEn") === "1"; } catch { return false; } });
  useEffect(() => { try { localStorage.setItem("showEn", showEn ? "1" : "0"); } catch { /* fine */ } }, [showEn]);
  const voice = useVoice(lang);

  useEffect(() => {
    const onHash = () => setRoute(routeFromHash());
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
    try { localStorage.setItem("lang", lang); } catch { /* private mode: fine */ }
  }, [lang]);

  return (
    <div className={`app lang-${lang} ${showEn ? "show-en" : "no-en"}`}>
      <header className="topbar no-print">
        <a className="brand" href="#/" aria-label={en("appName")}>
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="22" height="22"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" /></svg>
          </span>
          <span className="brand-text">
            <span className="brand-name">{t("appName", lang)}</span>
            <span className="brand-sub">{t("brandSub", lang)}</span>
          </span>
        </a>
        <nav className="top-actions">
          <div className="seg" role="radiogroup" aria-label="Language">
            <button role="radio" aria-checked={lang === "te"} className={lang === "te" ? "on" : ""} onClick={() => setLang("te")}>తెలుగు</button>
            <button role="radio" aria-checked={lang === "hi"} className={lang === "hi" ? "on" : ""} onClick={() => setLang("hi")}>हिन्दी</button>
          </div>
          <button className={`en-toggle ${showEn ? "on" : ""}`} aria-pressed={showEn} onClick={() => setShowEn((v) => !v)}
            title={t("englishToggle", lang)} aria-label={`${t("englishToggle", lang)} (English captions)`}>EN</button>
          <a className={`navlink ${route === "conversations" ? "active" : ""}`} href="#/conversations">
            <span>{t("conversations", lang)}</span><small>{en("conversations")}</small>
          </a>
        </nav>
      </header>

      <div className={`layout ${route === "talk" ? "with-history" : ""}`}>
        <main className="main">
          {route === "talk" && <Talk lang={lang} voice={voice} />}
          {(route === "letter" || route === "complaint") && <Letter lang={lang} result={voice.result} kind={route} />}
          {route === "conversations" && <Conversations lang={lang} />}
        </main>
        {route === "talk" && <HistoryPanel lang={lang} refreshKey={voice.result} />}
      </div>

      <footer className="footer no-print">
        <span>{t("privacy", lang)}</span>
        <small>{en("privacy")}</small>
      </footer>
    </div>
  );
}
