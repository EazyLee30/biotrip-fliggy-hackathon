"use client";
import { useState } from "react";
import type { PlanningJob } from "@/lib/planning/jobs";
import type { PlanRecommendation } from "@/lib/planning-recommendations";
import { WaitingRecommendations } from "./waiting-recommendations";
import { Check, ChevronDown, CircleAlert, LoaderCircle, OctagonPause } from "lucide-react";
import styles from "./planning-progress.module.css";

type Props = {
  ready?: "saved" | "review" | null;
  onReady: () => void;
  progressMessage: string;
  progressStage: string;
  progressStates: Record<string, "running" | "ok" | "skipped" | "degraded">;
  activeJob: PlanningJob | null;
  waitingItems: PlanRecommendation[];
  waitingDestination: string;
  onPause: () => void;
  onCancel: () => Promise<void>;
  onSelectPlace: (place: PlanRecommendation) => void;
};

const stages = [
  ["preparing", "旅行资料"],
  ["health_insight", "身体感受与偏好"],
  ["local_research", "当地信息"],
  ["flyai_inventory", "飞猪商品"],
  ["poi_catalog", "目的地实景"],
  ["compose_plan", "行程编排"],
  ["complete", "保存行程"],
] as const;
const milestones = [
  ["firstRecommendationsMs", "首批推荐"],
  ["composedMs", "编排完成"],
  ["resultReadyMs", "方案就绪"],
] as const;
const stageLabels = { ok: "已完成", skipped: "已跳过", degraded: "部分资料不可用", running: "进行中" };
export function PlanningProgress({
  ready,
  onReady,
  progressMessage,
  progressStage,
  progressStates,
  activeJob,
  waitingItems,
  waitingDestination,
  onPause,
  onCancel,
  onSelectPlace,
}: Props) {
  const [confirming, setConfirming] = useState(false);
  const [stopping, setStopping] = useState(false);
  const stopPending = stopping || activeJob?.state === "cancel_requested";
  async function stop() {
    if (stopPending) return;
    setStopping(true);
    try {
      await onCancel();
    } finally {
      setStopping(false);
      setConfirming(false);
    }
  }
  const stopped = activeJob?.state === "cancelled";
  const failed = activeJob?.state === "failed" || activeJob?.state === "indeterminate";
  const running = !ready && !failed && !stopped;
  const Symbol = stopped ? OctagonPause : failed ? CircleAlert : ready ? Check : LoaderCircle;
  const heading = stopped
    ? "规划已停止"
    : failed
      ? "这次没能完成规划"
      : ready === "review"
        ? "调整方案已备好"
        : ready === "saved"
          ? "行程已保存"
          : waitingDestination
            ? "正在安排" + waitingDestination + "之旅"
            : "正在整理行程";
  const detail =
    failed || stopped
      ? activeJob?.error || "之前的安排还在。"
      : ready === "review"
        ? "等你确认后，再替换原行程。"
        : ready === "saved"
          ? ""
          : progressMessage;
  const timing = activeJob?.timing;
  const timings = milestones.filter(([key]) => timing?.[key] !== undefined);
  const stageState = (stage: string) => {
    const reported = progressStates[stage];
    if (reported === "running" && !running) return undefined;
    if (reported) return reported;
    return running && progressStage === stage ? "running" : undefined;
  };
  return (
    <section className={styles.panel}>
      <div className={styles.card}>
        <div className={styles.header} role="status">
          <span data-warning={failed}>
            <Symbol className={running ? styles.spin : undefined} size={22} aria-hidden />
          </span>
          <div>
            <h2>{heading}</h2>
            {detail && <p>{detail}</p>}
          </div>
        </div>
        <details className={styles.breakdown}>
          <summary>
            <span className={styles.segments} aria-hidden>
              {stages.map(([stage]) => (
                <i key={stage} data-state={stageState(stage)} />
              ))}
            </span>
            查看进度 <ChevronDown size={15} aria-hidden />
          </summary>
          <ul>
            {stages.map(([stage, label]) => {
              const state = stageState(stage);
              return (
                <li key={stage} data-state={state}>
                  {label}
                  <span>{state ? stageLabels[state] : running ? "等待" : "—"}</span>
                </li>
              );
            })}
          </ul>
          {timings.length > 0 && (
            <ul aria-label="自提交起的用时">
              {timings.map(([key, label]) => (
                <li key={key}>
                  {label}
                  <span>提交后约 {Math.round(timing![key]! / 1000)} 秒</span>
                </li>
              ))}
            </ul>
          )}
        </details>
        {running && confirming ? (
          <div className={styles.actions}>
            <button type="button" disabled={stopPending} onClick={() => setConfirming(false)}>
              继续规划
            </button>
            <button type="button" className={styles.stop} disabled={stopPending} onClick={() => void stop()}>
              {stopPending ? "正在停止" : "确认停止"}
            </button>
          </div>
        ) : (
          <div className={styles.actions}>
            {ready && (
              <button type="button" onClick={onReady}>
                {ready === "saved" ? "查看行程" : "查看调整方案"}
              </button>
            )}
            <button type="button" onClick={onPause}>
              {running ? "先去逛逛，后台继续" : ready ? "稍后再看" : "返回"}
            </button>
            {running && (
              <button type="button" disabled={stopPending} onClick={() => setConfirming(true)}>
                {stopPending ? "正在停止" : "停止规划"}
              </button>
            )}
          </div>
        )}
      </div>
      <WaitingRecommendations
        items={waitingItems}
        destination={waitingDestination}
        onSelect={onSelectPlace}
      />
    </section>
  );
}
