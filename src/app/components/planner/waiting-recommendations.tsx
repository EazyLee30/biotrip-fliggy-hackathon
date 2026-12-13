"use client";

import { useId, useMemo, useRef } from "react";
import type { KeyboardEvent } from "react";
import { mergeRecommendations, type PlanRecommendation } from "@/lib/planning-recommendations";
import { EditorialImage } from "./editorial-image";
import { Icon } from "../zen-ui";
import styles from "./waiting-recommendations.module.css";

export type WaitingRecommendationsProps = {
  items: readonly PlanRecommendation[];
  destination: string;
  onSelect: (item: PlanRecommendation) => void;
};

/** No timer or auto-scroll: each new batch appends while the traveller keeps their place. */
export function WaitingRecommendations({ items, destination, onSelect }: WaitingRecommendationsProps) {
  const verified = useMemo(() => mergeRecommendations([], items), [items]);
  const scroll = useRef<HTMLDivElement>(null);
  const titleId = useId();
  function move(direction: -1 | 1) {
    const area = scroll.current;
    if (!area) return;
    area.scrollBy({
      left: direction * Math.max(220, area.clientWidth * 0.85),
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }
  function keydown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      move(event.key === "ArrowLeft" ? -1 : 1);
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      scroll.current?.scrollTo({
        left: event.key === "Home" ? 0 : scroll.current.scrollWidth,
        behavior: "auto",
      });
    }
  }
  if (!verified.length) return null;
  return (
    <section className={styles.section} aria-labelledby={titleId}>
      <div className={styles.header}>
        <h3 id={titleId}>
          {destination ? destination + " · " : ""}当地推荐 <span role="status">{verified.length}</span>
        </h3>
        {verified.length > 1 && (
          <div className={styles.controls}>
            <button type="button" aria-label="向左浏览当地推荐" onClick={() => move(-1)}>
              <Icon name="back" size={18} />
            </button>
            <button type="button" aria-label="向右浏览当地推荐" onClick={() => move(1)}>
              <Icon name="arrow" size={18} />
            </button>
          </div>
        )}
      </div>
      <div
        className={styles.viewport}
        ref={scroll}
        tabIndex={0}
        role="group"
        aria-label="横向浏览当地推荐"
        onKeyDown={keydown}
      >
        <ul className={styles.cards}>
          {verified.map((item) => (
            <li className={styles.card} key={item.url}>
              <button
                type="button"
                className={styles.detail}
                onClick={() => onSelect(item)}
                aria-label={`查看${item.name}详情`}
              >
                <EditorialImage
                  imageUrl={item.imageUrl}
                  product={item.source === "飞猪实时搜索"}
                  subject={item.category + " " + item.name}
                  compact
                />
                <div className={styles.copy}>
                  <span className={styles.category}>{item.category}</span>
                  <h4>{item.name}</h4>
                  <p>{item.reason}</p>
                  <span className={styles.read}>
                    查看详情 <Icon name="arrow" size={14} />
                  </span>
                </div>
              </button>
              <a
                className={styles.source}
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                referrerPolicy="no-referrer"
              >
                <span>{item.source}</span>
                <span>来源 ↗</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
      <p className={styles.footnote}>价格、余位和开放时间请以来源为准。</p>
    </section>
  );
}
