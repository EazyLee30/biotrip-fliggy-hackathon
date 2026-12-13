"use client";
import { useEffect, useMemo, useState } from "react";
import type { Proposal, AdjustScope } from "@/lib/adjust/types";
import { expiredTransfer, resolveAccepted } from "@/lib/adjust/validate";
import { adjustmentDifferences } from "@/lib/adjust/preview";
import type { Journey } from "@/lib/journey-types";
import { priorityOf } from "@/lib/companion";
import css from "./proposal-picker.module.css";
const EMPTY: Proposal[] = [];
export function useCurrentProposals(items: Proposal[] = EMPTY) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!items.some((p) => p.templates.some((t) => t.type === "swap_move" && t.basis === "amap"))) return;
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 15_000);
    const initial = window.setTimeout(tick, 0);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [items]);
  return useMemo(() => {
    const proposals = items.filter((p) => !expiredTransfer(p, now));
    return { proposals, hasExpired: proposals.length !== items.length };
  }, [items, now]);
}

type Props = {
  proposals: Proposal[];
  selected: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
};
export function ProposalPicker({ proposals, selected, onChange, disabled }: Props) {
  return (
    <fieldset className={css.picker} disabled={disabled}>
      <legend>也可以逐条选 · 已选 {selected.length}</legend>
      {proposals
        .filter((p) => p.templates.length)
        .map((p) => {
          const checked = selected.includes(p.id);
          const blocked = proposals.find((v) => selected.includes(v.id) && p.conflictsWith?.includes(v.id));
          return (
            <label key={p.id} data-checked={checked}>
              <input
                type="checkbox"
                checked={checked}
                disabled={!checked && (!!blocked || selected.length >= 12)}
                onChange={() =>
                  onChange(checked ? selected.filter((id) => id !== p.id) : [...selected, p.id])
                }
              />
              <span>
                <strong>{p.title}</strong>
                <small>{p.reason}</small>
                {blocked ? (
                  <small className={css.warning}>要选这项，请先取消「{blocked.title}」。</small>
                ) : null}
                {p.effect.basis === "amap" ? (
                  <small>高德路线估算 · 等候与入口情况待确认</small>
                ) : p.angle === "mobility" ? (
                  <small>只更改交通偏好，路线尚未核实</small>
                ) : null}
              </span>
            </label>
          );
        })}
    </fieldset>
  );
}
export function useProposalPreview(
  journey: Journey | null,
  proposals: Proposal[] | undefined,
  selected: string[],
  scope: AdjustScope | undefined,
) {
  return useMemo(() => {
    const items = journey?.plan?.plan.itinerary;
    if (!items || !journey?.draft.trip || !proposals || !scope || !selected.length) return null;
    try {
      const after = resolveAccepted(proposals, selected, items, journey.draft.trip, scope).itinerary;
      const anchors = items.filter(
        (i) => i.date === scope.date && (i.fixed || priorityOf(i, journey.draft.trip?.companion) === "must"),
      );
      return { error: "", changes: adjustmentDifferences(items, after), anchors };
    } catch (e) {
      return { error: e instanceof Error ? e.message : "所选调整不能同时使用。", changes: [], anchors: [] };
    }
  }, [journey, proposals, selected, scope]);
}
export function ProposalPreview({ preview }: { preview: ReturnType<typeof useProposalPreview> }) {
  return preview ? (
    <div className={css.diff} aria-live="polite">
      {preview.error && (
        <p role="alert" className={css.warning}>
          {preview.error}
        </p>
      )}
      {preview.anchors.length > 0 && (
        <p>保留 {preview.anchors.map((i) => i.time + " " + i.name).join("、")}</p>
      )}
      {preview.changes.map((c) => (
        <div key={c.id}>
          {c.before && <del>{c.before}</del>}
          <strong>{c.after ?? "先收进待安排"}</strong>
        </div>
      ))}
    </div>
  ) : null;
}
