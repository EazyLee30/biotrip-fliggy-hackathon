"use client";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Download, Heart, SlidersHorizontal } from "lucide-react";
import type { Journey, ItineraryActivity } from "@/lib/journey-types";
import { dayStyle, priorityOf, PRIORITIES, STYLES, type Companion, type Priority } from "@/lib/companion";
import { offlineText } from "@/lib/day-guide";
import { AppSheet } from "../ui/app-sheet";
import { StatusNotice, useNotice } from "../ui/notices";
import { Choices, PreferenceEditor } from "./companion-fields";
import css from "./companion.module.css";

export type SavedJourneyProps = {
  journey: Journey;
  request: <T>(url: string, options?: RequestInit) => Promise<T>;
  onSaved: (journey: Journey) => void;
  busy?: boolean;
};
function useSave({ journey, request, onSaved }: SavedJourneyProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  async function save(companion: Companion, ambientPreferences?: string[]) {
    if (lock.current) return;
    setPending(true);
    setError("");
    lock.current = true;
    try {
      const result = await request<{ journey: Journey }>("/api/journeys/" + journey.id + "/companion", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version: journey.version, companion, ambientPreferences }),
      });
      if (live.current) onSaved(result.journey);
    } catch (err) {
      if (live.current) setError(err instanceof Error ? err.message : "没有保存成功，请再试一次。");
    } finally {
      lock.current = false;
      if (live.current) setPending(false);
    }
  }
  return { save, pending, error, clearError: () => setError("") };
}
export function JourneyOptions(p: SavedJourneyProps & { date: string }) {
  const trip = p.journey.draft.trip;

  const [open, setOpen] = useState(false);
  const notify = useNotice();
  const { save, pending, error, clearError } = useSave({
    ...p,
    onSaved: (next) => {
      setOpen(false);
      p.onSaved(next);
      notify({ text: "旅行偏好已保存" });
    },
  });
  if (!p.journey.planCurrent || p.journey.status === "completed" || !p.date) return null;
  const style = dayStyle(trip, p.date);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={"旅行偏好 · " + STYLES[style].name}
        className={css.settingsButton}
        onClick={() => {
          clearError();
          setOpen(true);
        }}
      >
        <SlidersHorizontal size={14} />
        {STYLES[style].name}
        <ChevronDown size={14} />
      </button>
      {open && (
        <PreferenceEditor
          initial={trip?.companion ?? {}}
          defaultSenses={p.journey.draft.ambientPreferences ?? []}
          section="style"
          day={{ style, date: p.date }}
          withWishes={false}
          disabled={p.busy}
          busy={pending}
          error={error}
          onSave={(data, senses) => void save(data, senses)}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
export function ActivityPriority(p: SavedJourneyProps & { item: ItineraryActivity }) {
  const notify = useNotice();
  const { save, pending, error } = useSave({
    ...p,
    onSaved: (next) => {
      p.onSaved(next);
      notify({ text: "已更新这站的优先级" });
    },
  });
  const data = p.journey.draft.trip?.companion ?? {};
  const id = p.item.id;
  if (!id || p.item.fixed || p.journey.status === "completed" || !p.journey.planCurrent) return null;
  const value = priorityOf(p.item, data);
  return (
    <div className={css.field}>
      <strong>
        <Heart size={15} /> 想去的程度
      </strong>
      <Choices<Priority>
        label="活动优先级"
        items={["must", "like", "maybe"]}
        labels={PRIORITIES}
        value={value}
        disabled={pending || p.busy}
        onChange={(v) => {
          if (v !== value) void save({ ...data, priorities: { ...data.priorities, [id]: v } });
        }}
      />
      <p aria-live="polite" className={css.hint}>
        {pending
          ? "保存中…"
          : value === "must"
            ? "调整今天时会保护这段时间。"
            : value === "maybe"
              ? "累的时候会优先考虑把它先放下。"
              : "会优先安排，也可以根据当天感受调整。"}
      </p>
      <StatusNotice text={error} kind="error" />
    </div>
  );
}
export function OfflineCopy({ journey }: { journey: Journey }) {
  const [open, setOpen] = useState(false);
  const notify = useNotice();
  function download() {
    const copy = offlineText(journey, Date.now());
    notify({ text: "已请求下载，未弹出可长按复制", kind: "info" });
    const url = URL.createObjectURL(new Blob(["\ufeff", copy], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "BioTrip-" + (journey.draft.trip?.departureDate ?? "trip") + ".txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  return (
    <>
      <button
        className={css.offlineButton}
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Download size={17} />
        离线行程
      </button>
      {open && (
        <AppSheet
          title="离线行程"
          onClose={() => setOpen(false)}
          footer={
            <button className={css.primary + " " + css.apply} type="button" onClick={download}>
              <Download size={17} />
              下载文本
            </button>
          }
        >
          <div className={css.stack}>
            <p className={css.hint}>只含地点、时间和交通。可长按复制，行程变动后请重新下载。</p>
            <OfflinePreview journey={journey} />
          </div>
        </AppSheet>
      )}
    </>
  );
}
function OfflinePreview({ journey }: { journey: Journey }) {
  const [now] = useState(() => Date.now());
  return <p className={css.offlinePreview}>{offlineText(journey, now)}</p>;
}
