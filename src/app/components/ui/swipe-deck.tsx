"use client";

import { useEffectEvent, useId, useLayoutEffect, useRef, type ReactNode } from "react";
import styles from "./swipe-deck.module.css";

type Page = { id: string; name: string; tab: ReactNode; content: ReactNode };
type Props = {
  label: string;
  pages: Page[];
  active: string;
  onChange: (id: string) => void;
  disabled?: boolean;
};

/** One scroll-snap page at a time. Buttons also work with a keyboard, mouse or screen reader. */
export function SwipeDeck({ label, pages, active, onChange, disabled = false }: Props) {
  const id = useId();
  const tablist = useRef<HTMLDivElement>(null);
  const tabStart = useRef<{ x: number; y: number } | null>(null);
  const track = useRef<HTMLDivElement>(null);
  const selected = Math.max(
    0,
    pages.findIndex((p) => p.id === active),
  );
  const keys = pages.map((p) => p.id).join("|");
  useLayoutEffect(() => {
    const node = track.current;
    if (!node) return;
    let width = -1;
    const align = () => {
      if (node.clientWidth === width) return;
      width = node.clientWidth;
      const destination = selected * width;
      if (Math.abs(node.scrollLeft - destination) > 1) node.scrollLeft = destination;
    };
    align();
    const observer = new ResizeObserver(align);
    observer.observe(node);
    return () => observer.disconnect();
  }, [selected, keys]);
  const selectPage = useEffectEvent((index: number) => {
    const page = pages[index];
    if (!disabled && page && page.id !== active) onChange(page.id);
  });
  useLayoutEffect(() => {
    const node = track.current;
    if (!node || disabled) return;
    let timer = 0;
    const settle = () => {
      if (node.clientWidth) selectPage(Math.round(node.scrollLeft / node.clientWidth));
    };
    const move = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(settle, 140);
    };
    const nativeEnd = "onscrollend" in node;
    const event = nativeEnd ? "scrollend" : "scroll";
    const handle = nativeEnd ? settle : move;
    node.addEventListener(event, handle, { passive: true });
    return () => {
      node.removeEventListener(event, handle);
      window.clearTimeout(timer);
    };
  }, [disabled, keys]);
  if (!pages.length) return null;
  return (
    <div className={styles.deck}>
      <div
        ref={tablist}
        role="tablist"
        aria-label={label}
        className={styles.tabs}
        onTouchStart={(e) => {
          const touch = e.touches[0];
          tabStart.current =
            !disabled && e.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
        }}
        onTouchCancel={() => {
          tabStart.current = null;
        }}
        onTouchEnd={(e) => {
          const start = tabStart.current;
          tabStart.current = null;
          if (disabled || !start || !e.changedTouches.length) return;
          const dx = e.changedTouches[0].clientX - start.x;
          const dy = e.changedTouches[0].clientY - start.y;
          if (Math.abs(dx) < 36 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
          const next = pages[selected + (dx < 0 ? 1 : -1)];
          if (next) onChange(next.id);
        }}
        onKeyDown={(e) => {
          if (disabled || !["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) return;
          e.preventDefault();
          const index =
            e.key === "Home"
              ? 0
              : e.key === "End"
                ? pages.length - 1
                : (selected + (e.key === "ArrowLeft" ? -1 : 1) + pages.length) % pages.length;
          onChange(pages[index].id);
          tablist.current?.querySelectorAll("button")[index]?.focus({ preventScroll: true });
        }}
      >
        {pages.map((page, i) => (
          <button
            type="button"
            key={page.id}
            role="tab"
            aria-label={page.name}
            id={id + "-t" + i}
            aria-selected={i === selected}
            tabIndex={i === selected ? 0 : -1}
            disabled={disabled}
            aria-controls={id + "-p" + i}
            onClick={() => onChange(page.id)}
          >
            {page.tab}
          </button>
        ))}
      </div>
      <div className={styles.track} ref={track} data-busy={disabled}>
        {pages.map((page, i) => (
          <div
            key={page.id}
            role="tabpanel"
            aria-labelledby={id + "-t" + i}
            id={id + "-p" + i}
            inert={i !== selected}
            aria-hidden={i !== selected}
            className={styles.page}
          >
            {page.content}
          </div>
        ))}
      </div>
    </div>
  );
}
