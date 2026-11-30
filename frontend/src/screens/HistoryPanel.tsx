import { useEffect, useState } from "react";
import { type Lang, en, t } from "../i18n";

type Title = { te: string; hi: string; en: string } | null;
type Session = { id: string; lang: string; started_at: number; demo: number; title: Title; turns: number };

export const locale = (lang: Lang) => (lang === "te" ? "te-IN" : "hi-IN");

// Recent conversations beside the main screen on wide screens. Read from the same SQLite store as the
// Conversations page; refreshes when a case finishes and every 15 s.
export default function HistoryPanel({ lang, refreshKey }: { lang: Lang; refreshKey: unknown }) {
  const [sessions, setSessions] = useState<Session[]>([]);

  useEffect(() => {
    let alive = true;
    const load = () => fetch("/api/conversations").then((r) => r.json()).then((s) => alive && setSessions(s.slice(0, 8))).catch(() => {});
    load();
    const id = setInterval(load, 15000);
    return () => { alive = false; clearInterval(id); };
  }, [refreshKey]);

  const when = (s: number) => new Date(s * 1000).toLocaleString(locale(lang), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });

  return (
    <aside className="history no-print" aria-label={en("conversations")}>
      <div className="history-head">
        <h2>{t("conversations", lang)}</h2>
        <span className="en">{en("conversations")}</span>
      </div>
      {sessions.length === 0 ? (
        <p className="history-empty">{t("noConversations", lang)}<span className="en">{en("noConversations")}</span></p>
      ) : (
        <ul>
          {sessions.map((s) => (
            <li key={s.id}>
              <a href={`#/conversations?open=${s.id}`}>
                <span className={`dot ${s.title ? "done" : ""}`} aria-hidden="true" />
                <span className="h-main">
                  <span className="h-reason">{s.title ? s.title[lang] : t("notFinished", lang)}</span>
                  <span className="h-meta">{when(s.started_at)} · {s.lang === "te" ? "తెలుగు" : "हिन्दी"}{s.demo ? ` · ${t("demoTag", lang)}` : ""}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
      <a className="history-all" href="#/conversations">{t("conversations", lang)} → <small>{en("conversations")}</small></a>
    </aside>
  );
}
