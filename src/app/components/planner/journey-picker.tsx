"use client";
import { useState } from "react";
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Footprints,
  NotebookPen,
  Plus,
  RefreshCw,
  Sunset,
  Trash2,
} from "lucide-react";
import type { Journey, JourneyStatus } from "@/lib/journey-types";
import { SwipeDeck } from "../ui/swipe-deck";
import { Modal } from "../zen-ui";
import css from "./journey-picker.module.css";

export const STATUS_LABELS = { draft: "草稿", planned: "待出发", active: "旅途中", completed: "已完成" };
const icons = { draft: NotebookPen, planned: CalendarDays, active: Footprints, completed: Sunset };
const groups = [
  ["current", "出行"],
  ["draft", "草稿"],
  ["completed", "已完成"],
] as const;
function groupOf(status?: JourneyStatus) {
  return status === "active" || status === "planned" ? "current" : status;
}
function dates(journey: Journey) {
  const { departureDate: start, returnDate: end } = journey.draft.trip ?? {};
  if (!start) return "日期待定";
  const compact = (v: string) => v.slice(5).replace("-", "/");
  return (
    start.replaceAll("-", "/") +
    (end && end !== start
      ? " – " + (end.slice(0, 4) === start.slice(0, 4) ? compact(end) : end.replaceAll("-", "/"))
      : "")
  );
}
const size = 6;
export function JourneyPicker({
  journeys,
  selectedId,
  disabled,
  onClose,
  onRefresh,
  onSelect,
  onCreate,
  onRemove,
}: {
  journeys: Journey[];
  selectedId?: string | null;
  disabled: boolean;
  onSelect: (id: string) => void;
  onClose: () => void;
  onRefresh: () => void;
  onRemove: (item: Journey) => void;
  onCreate: () => void;
}) {
  const current = journeys.find((entry) => entry.id === selectedId);
  const [tab, setTab] = useState<string>(groupOf(current?.status) ?? "current");
  const [pages, setPages] = useState<Record<string, number>>({});
  const panels = groups.flatMap(([id, name]) => {
    const entries = journeys
      .filter((entry) => groupOf(entry.status) === id)
      .sort((a, b) => Number(b.id === selectedId) - Number(a.id === selectedId));
    if (!entries.length) return [];
    const total = Math.ceil(entries.length / size);
    const page = Math.min(total - 1, pages[id] ?? 0);
    return [
      {
        id,
        name,
        tab: (
          <span>
            {name} · {entries.length}
          </span>
        ),
        content: (
          <div className={css.rows}>
            {entries.slice(page * size, (page + 1) * size).map((entry) => {
              const selected = entry.id === selectedId;
              const Symbol = icons[entry.status];
              return (
                <div key={entry.id} className={css.row} data-current={selected}>
                  <button
                    type="button"
                    className={css.choose}
                    disabled={disabled}
                    aria-current={selected ? "true" : undefined}
                    onClick={() => onSelect(entry.id)}
                  >
                    <span className={css.badge}>
                      <Symbol size={18} />
                    </span>
                    <span className={css.copy}>
                      <strong>{entry.title}</strong>
                      <small>
                        {STATUS_LABELS[entry.status]} · {dates(entry)}
                      </small>
                    </span>
                    {selected && <Check size={17} aria-label="当前旅程" />}
                  </button>
                  <button
                    type="button"
                    aria-label={"删除" + entry.title}
                    disabled={disabled}
                    onClick={() => onRemove(entry)}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              );
            })}
            {total > 1 && (
              <div className={css.pager}>
                <button
                  type="button"
                  disabled={!page || disabled}
                  aria-label="上一页"
                  onClick={() => setPages({ ...pages, [id]: page - 1 })}
                >
                  <ChevronLeft size={17} />
                </button>
                <span aria-live="polite">
                  {page + 1} / {total}
                </span>
                <button
                  type="button"
                  disabled={page === total - 1 || disabled}
                  aria-label="下一页"
                  onClick={() => setPages({ ...pages, [id]: page + 1 })}
                >
                  <ChevronRight size={17} />
                </button>
              </div>
            )}
          </div>
        ),
      },
    ];
  });
  return (
    <Modal title="我的旅程" onClose={onClose}>
      <div className={css.collection}>
        <div className={css.head}>
          <button type="button" onClick={onCreate} disabled={disabled}>
            <Plus size={18} />
            创建新旅程
          </button>
          <button type="button" aria-label="刷新旅程列表" onClick={onRefresh} disabled={disabled}>
            <RefreshCw size={16} />
          </button>
        </div>
        {panels.length > 1 ? (
          <SwipeDeck
            label="我的旅程"
            pages={panels}
            active={panels.some((panel) => panel.id === tab) ? tab : panels[0].id}
            onChange={setTab}
            disabled={disabled}
          />
        ) : (
          (panels[0]?.content ?? <p>还没有保存的旅程。</p>)
        )}
      </div>
    </Modal>
  );
}
