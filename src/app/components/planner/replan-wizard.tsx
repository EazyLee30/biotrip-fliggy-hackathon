"use client";
import { StyleField, CompanionFields, TravelRecap } from "./companion-fields";
import { StepTransition } from "../ui/motion-provider";
import { useRef, useState, type ReactNode } from "react";
import type { ItineraryActivity } from "@/lib/journey-types";
import type { PlannerInputs, TripForm } from "./use-planner-inputs";
import { FatigueCheckIn, FATIGUE_LABELS } from "./fatigue-check-in";
import { ReplanReservations } from "./replan-reservations";
import { initialReplanReservations, type ReservationEdit } from "./replan-reservations-state";
import { ToggleSwitch } from "../toggle-switch";
import { StatusNotice } from "../ui/notices";
import { PACE_LEVELS, PaceMatrix } from "./blocks/pace-matrix";
import { Icon } from "../zen-ui";
import css from "./replan-wizard.module.css";
export type ReplanSubmission = { itineraryText: string; reservationEdits: ReservationEdit[]; note: string };
type Props = Pick<
  PlannerInputs,
  | "form"
  | "ambient"
  | "setAmbient"
  | "fatigue"
  | "setFatigue"
  | "bodyFeedback"
  | "moodFeedback"
  | "includeWhoop"
  | "setIncludeWhoop"
  | "includeMemory"
  | "setIncludeMemory"
> & {
  clock?: { date: string; time: string };
  whoopSummary?: ReactNode;
  itinerary: ItineraryActivity[];
  checkInError?: string;
  memoryAllowed: boolean;
  busy: boolean;
  whoopConnected: boolean;
  serviceReady: boolean | null;
  onRetry: () => void;
  reservationRange: { start: string; end: string };
  update: <K extends keyof TripForm>(key: K, value: TripForm[K]) => void;
  onGenerate: (value: ReplanSubmission) => void;
  onExit: () => void;
};
const TITLES = ["这次想怎么走？", "哪些安排要保留？", "核对新安排"];
function RhythmArt({ density }: { density: number }) {
  return (
    <svg viewBox="0 0 240 60" fill="none" aria-hidden="true">
      <path
        d="M8 36C45 4 70 56 112 29S177 13 230 32"
        stroke="currentColor"
        strokeOpacity=".25"
        strokeWidth="2"
      />
      {Array.from({ length: density }, (_, i) => {
        const x = 20 + (i * 200) / (density - 1);
        const y = 28 + Math.sin(i * 1.8) * 10;
        return (
          <g key={i}>
            <circle cx={x} cy={y} r={i % 2 ? 5 : 9} fill="currentColor" opacity={i % 2 ? 0.35 : 0.8} />
          </g>
        );
      })}
    </svg>
  );
}
export function ReplanWizard(p: Props) {
  const [step, setStep] = useState(0),
    [direction, setDirection] = useState(1);
  const [initial] = useState(() =>
    initialReplanReservations(
      p.itinerary,
      p.form.itineraryText,
      p.reservationRange.start,
      p.reservationRange.end,
    ),
  );
  const [reservationText, setReservationText] = useState(initial.canonicalText ?? "");
  const [reservationEdits, setReservationEdits] = useState(initial.edits);
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState(() =>
    [p.bodyFeedback, p.moodFeedback].filter(Boolean).join("；").slice(0, 80),
  );
  const title = useRef<HTMLHeadingElement>(null);
  const appointments = initialReplanReservations(
    p.itinerary,
    reservationText,
    p.reservationRange.start,
    p.reservationRange.end,
    reservationEdits,
  ).items;
  const selectedPace = PACE_LEVELS.find((item) => item.value === p.form.paceLevel) ?? PACE_LEVELS[1];
  function go(next: number) {
    setDirection(next > step ? 1 : -1);
    setStep(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
    requestAnimationFrame(() => title.current?.focus({ preventScroll: true }));
  }
  return (
    <div className={css.root}>
      <div className={css.progress} aria-label={`第 ${step + 1} 步，共 3 步`}>
        <span>
          {p.form.destinationCity} · 第 {step + 1} / 3 步
        </span>
        <div>
          {TITLES.map((_, i) => (
            <i key={i} data-active={i <= step} />
          ))}
        </div>
      </div>
      <StepTransition step={step} className={css.card} direction={direction}>
        <h1 ref={title} tabIndex={-1}>
          {TITLES[step]}
        </h1>
        {step === 0 && (
          <>
            <div className={css.preferences}>
              <h3 className={css.moodTitle}>现在的感受</h3>
              <FatigueCheckIn inline value={p.fatigue} disabled={p.busy} onChange={p.setFatigue} />
            </div>
            <StatusNotice text={p.checkInError} kind="error" />

            <PaceMatrix
              value={p.form.paceLevel}
              onChange={(v) => p.update("paceLevel", v)}
              disabled={p.busy}
            />
            <div className={css.preferences}>
              <StyleField
                disabled={p.busy}
                label={
                  Object.keys(p.form.companion?.days ?? {}).length
                    ? "默认安排（单独设置的日期不变）"
                    : "行程想定多细？"
                }
                value={p.form.planningStyle}
                onChange={(v) => p.update("planningStyle", v)}
              />
            </div>
            <CompanionFields
              disabled={p.busy}
              value={p.form.companion ?? {}}
              onChange={(v) => p.update("companion", v)}
              senses={p.ambient}
              onSenses={p.setAmbient}
            />
            <details className={css.optional}>
              <summary>
                补充要求（选填）<span aria-hidden="true">＋</span>
              </summary>
              <label htmlFor="replan-note" className={css.srOnly}>
                补充要求
              </label>
              <textarea
                id="replan-note"
                rows={2}
                maxLength={80}
                value={note}
                disabled={p.busy}
                placeholder="今天想早点回酒店…"
                onChange={(event) => setNote(event.target.value)}
              />
            </details>
          </>
        )}
        {step === 1 && (
          <ReplanReservations
            itinerary={p.itinerary}
            value={reservationText}
            tripStart={p.reservationRange.start}
            tripEnd={p.reservationRange.end}
            disabled={p.busy}
            reservationEdits={reservationEdits}
            onEditsChange={setReservationEdits}
            onChange={setReservationText}
            onEditingChange={setEditing}
          />
        )}
        {step === 2 && (
          <>
            <div className={css.recap}>
              <div>
                <span>旅行节奏</span>
                <strong>{selectedPace.name}</strong>
                <RhythmArt
                  density={p.form.paceLevel === "gentle" ? 3 : p.form.paceLevel === "active" ? 7 : 5}
                />
              </div>
              <div>
                <span>今天的感受</span>
                <strong>{p.fatigue ? FATIGUE_LABELS[Number(p.fatigue) - 1] : "暂未自评"}</strong>
                <div className={css.feelingDots} aria-hidden="true">
                  {[1, 2, 3, 4, 5].map((v) => (
                    <i key={v} data-filled={v <= Number(p.fatigue)} />
                  ))}
                </div>
              </div>
            </div>
            <details className={css.anchors}>
              <summary className={css.anchorHead}>重要安排 · {appointments.length} 项</summary>
              {appointments.length ? (
                <ol>
                  {appointments.map((item) => {
                    const old = p.itinerary.find((activity) => activity.id === item.activityId);
                    const changed =
                      old && ((old.date ?? p.reservationRange.start) !== item.date || old.time !== item.time);
                    return (
                      <li key={item.key}>
                        <i aria-hidden="true" />
                        <div>
                          <strong>{item.name}</strong>
                          <span>
                            {changed && (
                              <del>
                                {old.date?.slice(5)} {old.time}
                              </del>
                            )}
                            <b>
                              {item.date?.slice(5)} · {item.time}
                            </b>
                          </span>
                        </div>
                        <small>
                          {item.locked
                            ? item.progress === "completed"
                              ? "已完成"
                              : "进行中"
                            : item.fixed
                              ? "保留"
                              : "可调整"}
                        </small>
                      </li>
                    );
                  })}
                </ol>
              ) : (
                <p>没有固定预约，为新体验留些空白。</p>
              )}
            </details>
            <TravelRecap form={p.form} senses={p.ambient} clock={p.clock} />
            {note && <p className={css.notePreview}>补充要求：{note}</p>}
            {p.whoopConnected ? p.whoopSummary : null}
            <div className={css.settings}>
              {p.whoopConnected && (
                <label>
                  <span>参考 WHOOP 身体记录</span>
                  <ToggleSwitch
                    label="本次规划使用 WHOOP"
                    checked={p.includeWhoop}
                    disabled={p.busy}
                    onChange={p.setIncludeWhoop}
                  />
                </label>
              )}
              <label>
                <span>{p.memoryAllowed ? "参考旅行记忆" : "旅行记忆已在设置中关闭"}</span>
                <ToggleSwitch
                  label="本次规划使用旅行记忆"
                  checked={p.memoryAllowed && p.includeMemory}
                  disabled={p.busy || !p.memoryAllowed}
                  onChange={p.setIncludeMemory}
                />
              </label>
            </div>
            <p className={css.hint}>
              {p.serviceReady === false ? "规划暂不可用，原行程会保留。" : "先预览，确认采用后更新行程。"}
            </p>
          </>
        )}
      </StepTransition>
      <footer className={css.footer}>
        <button type="button" disabled={p.busy || editing} onClick={() => (step ? go(step - 1) : p.onExit())}>
          {step ? "上一步" : "返回行程"}
        </button>
        <button
          type="button"
          className={css.primary}
          disabled={
            p.busy || editing || initial.canonicalText === null || (step === 2 && p.serviceReady === null)
          }
          onClick={() =>
            step < 2
              ? go(step + 1)
              : !p.serviceReady
                ? p.onRetry()
                : p.onGenerate({ itineraryText: reservationText, reservationEdits, note })
          }
        >
          {p.busy
            ? "正在保存…"
            : step < 2
              ? "下一步"
              : p.serviceReady === null
                ? "检查中…"
                : p.serviceReady
                  ? "生成调整预览"
                  : "重新检查服务"}
          <Icon name="arrow" size={18} />
        </button>
      </footer>
    </div>
  );
}
