"use client";
import { useState, useEffect } from "react";
import { Heart, Leaf } from "lucide-react";
import type { AdjustmentRecord } from "@/lib/journey-types";
import type { SavedJourneyProps } from "./journey-options";
import { priorityOf } from "@/lib/companion";
import { useNotice } from "../ui/notices";
import css from "./companion.module.css";
export function TripRecap({
  journey,
  request,
  onMemoryChanged,
  onMemory,
}: Pick<SavedJourneyProps, "request" | "journey"> & { onMemoryChanged: () => void; onMemory: () => void }) {
  const notify = useNotice();
  const [rows, setRows] = useState<AdjustmentRecord[]>([]);
  const [note, setNote] = useState(""),
    [pending, setPending] = useState(false),
    [saved, setSaved] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    request<{ adjustments: AdjustmentRecord[] }>("/api/journeys/" + journey.id + "/adjustments", {
      signal: controller.signal,
    })
      .then((result) => {
        if (!controller.signal.aborted) setRows(result.adjustments);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [journey.id, request]);
  const done = journey.plan?.plan.itinerary.filter((i) => i.progress?.state === "completed") ?? [];
  const wishes = done.filter((i) => priorityOf(i, journey.draft.trip?.companion) === "must");
  const lighter = rows.filter((r) => r.outcome?.feeling === "lighter");
  const tired = rows.filter((r) => r.outcome?.feeling === "still_tired");
  async function remember() {
    if (!note.trim() || pending) return;
    setPending(true);
    try {
      await request("/api/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: note.trim(), scope: "global", category: "preference" }),
      });
      setSaved(true);
      notify({ text: "已记在旅行偏好里" });
      onMemoryChanged();
    } catch (e) {
      notify({ kind: "error", text: e instanceof Error ? e.message : "没有保存偏好，请重试。" });
    } finally {
      setPending(false);
    }
  }
  return (
    <section className={css.panel}>
      <div className={css.stack}>
        <Leaf size={22} />
        <h2>这一趟，什么让你觉得舒服？</h2>
        <p>
          {done.length
            ? "你亲自记下了 " +
              done.length +
              " 站。" +
              (wishes.length
                ? "其中有你出发时惦记的「" +
                  wishes
                    .slice(0, 3)
                    .map((i) => i.name)
                    .join("」「") +
                  "」。"
                : "")
            : "不用补打卡，留下一个喜欢的瞬间也好。"}
        </p>
        {lighter.length > 0 && (
          <div className={css.note}>
            你说「轻松了一些」的那次
            <br />
            {lighter[0].changes.map((c) => c.title).join("、")}
          </div>
        )}
        {tired.length > 0 && (
          <p className={css.hint}>也有 {tired.length} 次调整后你仍觉得累。下次可以早点留一段空白。</p>
        )}
        {saved ? (
          <p className={css.note}>下次旅行 · {note.trim()}</p>
        ) : (
          <>
            <label>
              下次旅行，想让我记住什么？
              <input
                maxLength={240}
                placeholder="比如，午饭后留半小时坐一坐"
                disabled={pending}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
            <p className={css.hint}>只会把你写下并确认的这句话存入长期记忆。</p>
            <button
              type="button"
              className={css.secondary}
              disabled={!note.trim() || pending}
              onClick={() => void remember()}
            >
              <Heart size={16} />
              {pending ? "保存中…" : "记在以后的旅行里"}
            </button>
          </>
        )}
        <button className={css.link} onClick={onMemory}>
          查看和编辑旅行记忆 ↗
        </button>
      </div>
    </section>
  );
}
