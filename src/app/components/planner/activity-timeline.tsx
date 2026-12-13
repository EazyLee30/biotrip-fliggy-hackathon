"use client";
import Image from "next/image";
import { fliggyImage, productImageUrl } from "@/lib/product-image";
import { MODES, priorityOf, type Companion } from "@/lib/companion";
import { departureFor, proposedMove } from "@/lib/day-guide";
import type { JourneyVisuals } from "@/lib/journey-types";
import type { ItineraryItem } from "@/lib/itinerary-edit";
import { ChevronRight } from "lucide-react";
import { Icon } from "../zen-ui";
import styles from "./journey-overview.module.css";

export function activityIcon(name: string) {
  return /交通|地铁|列车|巴士|航班|机场|乘车/.test(name)
    ? ("train" as const)
    : /茶|咖啡|餐|食/.test(name)
      ? ("cup" as const)
      : /酒店|住宿|睡|午休|休息/.test(name)
        ? ("bed" as const)
        : /公园|森林|自然|庭院/.test(name)
          ? ("forest" as const)
          : ("compass" as const);
}

export function Timeline({
  items,
  onSelect,
  visuals,
  settings,
  allItems = items,
  now,
  finished = false,
  highlight,
  detailed = false,
}: {
  now?: number;
  highlight?: ItineraryItem;
  detailed?: boolean;
  settings?: Companion;
  allItems?: ItineraryItem[];
  finished?: boolean;
  items: ItineraryItem[];
  onSelect: (item: ItineraryItem) => void;
  visuals?: JourneyVisuals;
}) {
  return (
    <div className={styles.timeline}>
      {items.map((item, index) => {
        const state = item.progress?.state;
        const status =
          state === "completed"
            ? "已完成"
            : state === "skipped"
              ? "已跳过"
              : state === "in_progress"
                ? "进行中"
                : "";
        const priority = priorityOf(item, settings);
        const protectedStop = item.fixed || priority === "must";

        const tag = item.fixed ? "预约" : priority === "must" ? "必去" : priority === "maybe" ? "顺路" : "";
        const route = !status && !finished && now ? departureFor(allItems, item, now, settings) : null;
        const next = highlight === item;
        const proposed = !status && !finished && proposedMove(item, settings);
        const routeLabel =
          route &&
          (route.blocked
            ? "交通条件待核对"
            : route.fresh
              ? route.time +
                " 出发 · " +
                route.mode +
                "约 " +
                route.duration +
                " 分 + 预留 " +
                route.allowance +
                " 分"
              : "上次估算已过期，请重查");
        return (
          <button
            type="button"
            className={styles.stop}
            key={item.id ?? [item.date, item.time, index].join("-")}
            data-state={state}
            data-next={next}
            onClick={() => onSelect(item)}
          >
            <time>{item.time}</time>
            <span className={styles.glyph}>
              {item.sourceUrl && productImageUrl(visuals?.images?.[item.sourceUrl]?.imageUrl) ? (
                <Image
                  src={
                    fliggyImage(visuals!.images[item.sourceUrl].imageUrl, 160) ??
                    visuals!.images[item.sourceUrl].imageUrl
                  }
                  alt={visuals!.images[item.sourceUrl].name}
                  width={64}
                  height={64}
                  unoptimized
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  style={{ objectFit: "cover", borderRadius: 8 }}
                  onError={(event) => {
                    event.currentTarget.hidden = true;
                  }}
                />
              ) : (
                <Icon name={activityIcon(item.name)} size={17} />
              )}
            </span>
            <span className={styles.stopInfo}>
              <strong>{item.name}</strong>
              {routeLabel && <span>{routeLabel}</span>}
              {proposed && <span>{MODES[proposed]}意向 · 路线待查</span>}
              {detailed && item.detail && <span>{item.detail}</span>}
            </span>
            {(status || tag || next) && (
              <span className={styles.state} data-fixed={protectedStop}>
                {protectedStop && <Icon name={item.fixed ? "lock" : "heart"} size={12} />}
                {state === "completed" && <Icon name="check" size={13} />}
                {status || tag || (next ? "下一站" : "")}
              </span>
            )}
            <ChevronRight size={14} aria-hidden />
          </button>
        );
      })}
    </div>
  );
}
