"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, Info, Sparkles, TriangleAlert, X } from "lucide-react";
import css from "./notices.module.css";

type Kind = "info" | "success" | "error" | "suggestion";
type Message = {
  text: string;
  kind?: Kind;
  hint?: string;
  action?: { label: string; run: () => void };
  secondary?: { label: string; run: () => void };
};
type Entry = Message & { id: number; host: Element | null };
type Show = (message: Message) => () => void;
const Notices = createContext<Show>(() => () => {});
export const useNotice = () => useContext(Notices);
const symbols = { info: Info, success: Check, error: TriangleAlert, suggestion: Sparkles };

function Banner({ entry, close }: { entry: Entry; close: () => void }) {
  const [paused, setPaused] = useState(false);
  const y = useRef<number | null>(null);
  const kind = entry.kind ?? "success",
    Symbol = symbols[kind];
  useEffect(() => {
    if (paused) return;
    const delay = entry.action ? 12500 : kind === "error" || entry.text.length > 42 ? 8500 : 3500;
    const timer = window.setTimeout(close, delay);
    return () => window.clearTimeout(timer);
  }, [entry, paused, close, kind]);
  return (
    <div
      data-biotrip-notice=""
      className={css.banner}
      data-tone={kind}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setPaused(false);
      }}
      onTouchStart={(e) => {
        y.current = e.touches[0]?.clientY ?? null;
      }}
      onTouchEnd={(e) => {
        if (y.current !== null && e.changedTouches[0]?.clientY < y.current - 28) close();
        y.current = null;
      }}
    >
      <span className={css.mark}>
        <Symbol size={17} aria-hidden />
      </span>
      <div className={css.copy}>
        <div role={kind === "error" ? "alert" : "status"} aria-atomic="true">
          {entry.text}
          {entry.hint && <small>{entry.hint}</small>}
        </div>
        {entry.action && (
          <div className={css.actions}>
            {[entry.action, entry.secondary].map(
              (link) =>
                link && (
                  <button
                    type="button"
                    key={link.label}
                    onClick={() => {
                      close();
                      link.run();
                    }}
                  >
                    {link.label}
                  </button>
                ),
            )}
          </div>
        )}
      </div>
      <button type="button" className={css.close} aria-label="关闭提示" onClick={close}>
        <X size={17} />
      </button>
    </div>
  );
}

export function NoticeProvider({ children }: { children: ReactNode }) {
  const serial = useRef(0);
  const [entry, setEntry] = useState<Entry | null>(null);
  const close = useCallback(() => setEntry(null), []);
  const show = useCallback<Show>((message) => {
    const id = ++serial.current;
    // Top-level dialogs can make everything outside their portal inert.
    const host = document.querySelector("[data-notice-host]");
    setEntry((current) =>
      message.kind === "suggestion" && current && current.kind !== "suggestion"
        ? current
        : { ...message, id, host },
    );
    return () => setEntry((current) => (current?.id === id ? null : current));
  }, []);
  const banner = entry && <Banner key={entry.id} entry={entry} close={close} />;
  return (
    <Notices.Provider value={show}>
      <div data-biotrip-app="">{children}</div>
      {entry?.host ? createPortal(banner, entry.host) : banner}
    </Notices.Provider>
  );
}

/** Surface asynchronous state changes once, outside the scrollable view. */
export function StatusNotice({ text, kind }: { text?: string | null; kind?: Kind }) {
  const notify = useNotice();
  useEffect(() => {
    if (!text) return;
    return notify({ text, kind });
  }, [text, kind, notify]);
  return null;
}
