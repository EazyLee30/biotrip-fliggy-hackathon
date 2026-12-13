"use client";
import { StatusNotice, useNotice } from "../../ui/notices";
import { AppSheet } from "../../ui/app-sheet";
import { SwipeDeck } from "../../ui/swipe-deck";
import { Choices } from "../companion-fields";
import { ProposalPicker, useCurrentProposals } from "./proposal-picker";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  ArrowLeft,
  ArrowUpRight,
  Check,
  Coffee,
  Footprints,
  ListChecks,
  Leaf,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { Journey } from "@/lib/journey-types";
import type { PlanningJob } from "@/lib/planning/jobs";
import { adjustmentScope } from "@/lib/adjust/request";
import { bundle, resolveAccepted, type BundleName } from "@/lib/adjust/validate";
import {
  CHECK_IN_LABELS,
  CHECK_IN_TAGS,
  STANCE_LABELS,
  STANCES,
  type CheckInTag,
  type Proposal,
  type Stance,
} from "@/lib/adjust/types";
import { priorityOf } from "@/lib/companion";
import { compactDifferences, describeChoice } from "@/lib/adjust/preview";
import { StepTransition } from "../../ui/motion-provider";
import { ToggleSwitch } from "../../toggle-switch";
import { FatigueCheckIn } from "../fatigue-check-in";
import { DayLoadChart } from "../day-load-chart";
import { AdjustmentFollowUp } from "./adjustment-follow-up";
import css from "./adjustment.module.css";

type Request = <T>(url: string, options?: RequestInit) => Promise<T>;
type Props = {
  whoopSummary?: ReactNode;
  journey: Journey;
  request: Request;
  onSaved: (journey: Journey) => void;
  onBreathing: () => void;
  onVersions: () => void;
  onToday: () => void;
  whoopConnected: boolean;
  memoryAllowed: boolean;
  initialFatigue?: string;
  initialTag?: CheckInTag;
  initialTags?: CheckInTag[];
  onFatigueChange?: (value: string) => void;
  onMemoryChanged?: () => void;
};
const NO_PROPOSALS: Proposal[] = [];
const ACTIVE = ["queued", "running", "cancel_requested"];
const TITLES = ["现在，感觉怎么样？", "想怎么调整？", "确认今天的变化", "行程已更新"];
const LABELS: Record<string, string> = {
  health_insight: "正在结合你的感受",
  relief_inventory: "正在寻找附近能歇脚的地方",
  local_research: "正在核对地点资料",
  mobility: "正在核对到下一站的时间",
  compose_adjustments: "正在整理适合你的安排",
};
function costLabel(proposals: Proposal[]) {
  const ranges = proposals
    .map((item) => item.effect.costCny)
    .filter((value): value is [number, number] => Boolean(value));
  if (
    proposals.length &&
    proposals.every(
      (p) =>
        p.tier === "instant" &&
        p.templates.every(
          (t) =>
            t.type === "add_stop" &&
            !t.sourceUrl &&
            ["坐下来歇一会儿", "在这里随心看看", "安静地待一会儿"].includes(t.name),
        ),
    )
  )
    return "不涉及预订";
  if (ranges.length === proposals.length && ranges.length) {
    const low = ranges.reduce((n, v) => n + v[0], 0),
      high = ranges.reduce((n, v) => n + v[1], 0);
    return low === 0 && high === 0 ? "预计无新增费用" : `已知报价合计约 ¥${low}–${high}`;
  }
  return "费用待核验";
}
type Choice = {
  key: string;
  title: string;
  subtitle: string;
  routePending?: boolean;
  ids: string[];
  proposals: Proposal[];
};

function ChoiceCards({
  items,
  disabled,
  onPreview,
}: {
  items: Choice[];
  disabled: boolean;
  onPreview: (ids: string[]) => void;
}) {
  const [index, setIndex] = useState("");
  const labels = items.map((choice) => {
    const angles = [...new Set(choice.proposals.map((p) => p.angle))];
    if (angles.length > 1) return "一起调整";
    const item = choice.proposals[0];
    if (item.effect.restMinutes && item.angle === "pace") return "歇一会";
    return { pace: "改节奏", mobility: "换交通", food: "找吃的", relief: "放松", sleep: "改作息" }[
      item.angle
    ];
  });
  const pages = items.map((choice, i) => {
    const rest = choice.proposals.reduce((n, p) => n + (p.effect.restMinutes || 0), 0);
    const label = labels.filter((t) => t === labels[i]).length > 1 ? labels[i] + " " + (i + 1) : labels[i];
    const Icon = rest ? Coffee : choice.proposals.some((p) => p.angle === "mobility") ? Footprints : Leaf;
    const selectedInfo =
      choice.proposals.length > 1 ? (
        <ul>
          {choice.proposals.map((p) => (
            <li key={p.id}>{p.title}</li>
          ))}
        </ul>
      ) : (
        <p>{choice.subtitle}</p>
      );
    return {
      id: choice.key,
      name: label,
      tab: <span>{label}</span>,
      content: (
        <article className={css.planCard}>
          <h2>
            <Icon size={19} />
            {choice.title}
          </h2>
          {selectedInfo}
          <div className={css.benefits}>
            {rest > 0 && <span>休息 +{rest} 分</span>}
            <span>{costLabel(choice.proposals)}</span>
            {choice.routePending && <span>交通意向 · 路线待查</span>}
          </div>
          <button
            type="button"
            className={css.primary}
            disabled={disabled}
            onClick={() => onPreview(choice.ids)}
          >
            预览变化 <ArrowRight size={16} />
          </button>
        </article>
      ),
    };
  });
  if (pages.length === 1) return pages[0].content;
  return (
    <SwipeDeck
      label="调整方案"
      pages={pages}
      active={(pages.find((p) => p.id === index) ?? pages[0]).id}
      onChange={setIndex}
      disabled={disabled}
    />
  );
}

export function AdjustmentView(p: Props) {
  const notify = useNotice();
  const [custom, setCustom] = useState(false);
  const [enteredWith] = useState(p.initialTag);
  const [fatigue, setFatigue] = useState(p.initialFatigue || ""),
    [tags, setTags] = useState<CheckInTag[]>(p.initialTag ? [p.initialTag] : (p.initialTags ?? [])),
    [stance, setStance] = useState<Stance>(p.journey.draft.trip?.companion?.budget ?? "balanced");
  const [step, setStep] = useState(0),
    [direction, setDirection] = useState(1),
    [job, setJob] = useState<PlanningJob | null>(null),
    [requestedIds, setSelected] = useState<string[]>([]);
  const [pending, setPending] = useState(false),
    [restored, setRestored] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [enhanceOpen, setEnhanceOpen] = useState(false),
    [includeWhoop, setIncludeWhoop] = useState(false),
    [includeMemory, setIncludeMemory] = useState(true),
    [stage, setStage] = useState(""),
    [reconnecting, setReconnecting] = useState(false);
  const [applied, setApplied] = useState<{ changes: string[]; fatigue: string } | null>(null);
  const lock = useRef(false),
    alive = useRef(true),
    cursor = useRef(0),
    retry = useRef<{ kind: string; key: string; body: string } | null>(null);
  const itinerary = p.journey.plan!.plan.itinerary,
    trip = p.journey.draft.trip!,
    scope = useMemo(() => adjustmentScope(p.journey), [p.journey]);
  const request = p.request,
    journeyId = p.journey.id,
    jobId = job?.id,
    jobState = job?.state;
  const running = Boolean(job && ACTIVE.includes(job.state)),
    awaiting = job?.state === "awaiting_approval";
  const expired = scope.date > scope.throughDate || p.journey.status === "completed";
  const { proposals, hasExpired } = useCurrentProposals(job?.adjustment?.proposals ?? NO_PROPOSALS);
  // Never silently apply a subset if a route expires while the preview is open.
  const selected = useMemo(
    () => (step === 2 ? requestedIds : requestedIds.filter((id) => proposals.some((p) => p.id === id))),
    [requestedIds, proposals, step],
  );
  function go(next: number) {
    setDirection(next > step ? 1 : -1);
    setStep(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  useEffect(() => {
    alive.current = true;
    const abort = new AbortController();
    request<{ jobs: PlanningJob[] }>("/api/plan/jobs", { signal: abort.signal })
      .then(async (result) => {
        if (!alive.current || abort.signal.aborted) return;
        const saved = result.jobs.find(
          (entry) =>
            entry.mode === "adjust" &&
            entry.journeyId === journeyId &&
            (ACTIVE.includes(entry.state) || entry.state === "awaiting_approval"),
        );
        if (saved?.adjustment && saved.adjustment.scope.date !== scope.date) {
          await request(
            `/api/plan/jobs/${saved.id}`,
            saved.state === "awaiting_approval"
              ? {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ action: "discard", version: p.journey.version }),
                }
              : { method: "DELETE" },
          );
          if (abort.signal.aborted) return;
          setNotice("已进入新的一天，请更新此刻的感受。");
        } else if (saved) {
          setJob(saved);
          if (
            saved.state === "awaiting_approval" &&
            enteredWith &&
            !saved.adjustment?.checkIn?.tags.includes(enteredWith)
          ) {
            setStep(0);
          } else {
            setStep(1);
            setNotice("已恢复上次的调整建议");
          }
        }
        setRestored(true);
      })
      .catch(() => {
        if (!abort.signal.aborted) {
          setRestored(true);
          setNotice("暂时无法读取上次进度，提交时会重新核对。");
        }
      });
    return () => {
      alive.current = false;
      abort.abort();
    };
  }, [journeyId, request, scope.date, p.journey.version, enteredWith]);
  useEffect(() => {
    if (!jobId || !jobState || !ACTIVE.includes(jobState)) return;
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const result = await request<{
          job: PlanningJob;
          events: Array<{ seq: number; payload: { stage?: string; status?: string } }>;
        }>(`/api/plan/jobs/${jobId}?after=${cursor.current}`, { signal: abort.signal });
        if (abort.signal.aborted) return;
        for (const event of result.events) {
          cursor.current = Math.max(cursor.current, event.seq);
          if (event.payload.stage) setStage(event.payload.stage);
        }
        setJob(result.job);
        setReconnecting(false);
        if (!ACTIVE.includes(result.job.state)) {
          if (result.job.state !== "awaiting_approval")
            setNotice(result.job.error || "这次搜索已停止，可以继续使用快速调整。");
          return;
        }
      } catch {
        if (abort.signal.aborted) return;
        setReconnecting(true);
      }
      timer = setTimeout(() => void poll(), 1800);
    }
    void poll();
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [jobId, jobState, request]);

  async function submit(kind: "quick" | "enhanced", knownFatigue = fatigue) {
    if (lock.current || expired || (!knownFatigue && !tags.length)) return;
    lock.current = true;
    setPending(true);
    setError("");
    setNotice("");
    setApplied(null);
    setEnhanceOpen(false);
    setCustom(false);
    setSelected([]);
    go(1);
    try {
      if (job?.state === "awaiting_approval")
        await p.request(`/api/plan/jobs/${job.id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "discard", version: p.journey.version }),
        });
      const body = JSON.stringify({
        mode: "adjust",
        journeyId: p.journey.id,
        expectedVersion: p.journey.version,
        consent: true,
        includeWhoop: kind === "enhanced" && p.whoopConnected && includeWhoop,
        includeMemory: p.memoryAllowed && includeMemory,
        checkIn: { fatigue: knownFatigue ? Number(knownFatigue) : null, stress: null, tags },
        stance,
        scope: adjustmentScope(p.journey),
      });
      if (!retry.current || retry.current.kind !== kind || retry.current.body !== body)
        retry.current = { kind, key: crypto.randomUUID(), body };
      const result = await p.request<{ job: PlanningJob }>(
        kind === "quick" ? `/api/journeys/${p.journey.id}/adjustments/quick` : "/api/plan/jobs",
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "Idempotency-Key": retry.current.key },
          body: retry.current.body,
        },
      );
      if (alive.current) {
        setJob(result.job);
        retry.current = null;
        cursor.current = 0;
        setEnhanceOpen(false);
      }
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : "暂时没能准备好方案，请重试。");
    } finally {
      lock.current = false;
      if (alive.current) setPending(false);
    }
  }
  const actionable = proposals.filter((item) => item.templates.length);
  const single = actionable.length === 1;
  const stale = job?.baseVersion !== p.journey.version;
  const choices = useMemo(() => {
    const result: Choice[] = [];
    const seen = new Set<string>();
    const add = (key: string, ids: string[]) => {
      const signature = [...ids].sort().join("|");
      if (!ids.length || seen.has(signature)) return;
      try {
        const preview = resolveAccepted(proposals, ids, itinerary, trip, job?.adjustment?.scope ?? scope);
        if (!preview.operations.length) return;
      } catch {
        return;
      }
      seen.add(signature);
      const selection = proposals.filter((item) => ids.includes(item.id));
      result.push({ key, ids, proposals: selection, ...describeChoice(selection) });
    };
    const presets: BundleName[] = ["minimal", "easy", "treat"];
    presets.forEach((key) => add(key, bundle(proposals, key, stance)));
    for (const item of proposals) {
      if (result.length >= 3) break;
      if (item.templates.length) add(item.id, [item.id]);
    }
    return result.slice(0, 3);
  }, [proposals, itinerary, trip, job, scope, stance]);
  const preview = useMemo(() => {
    try {
      return {
        itinerary: resolveAccepted(proposals, selected, itinerary, trip, job?.adjustment?.scope ?? scope)
          .itinerary,
        error: "",
      };
    } catch (e) {
      return { itinerary, error: e instanceof Error ? e.message : "这组调整已经变化，请重新选择。" };
    }
  }, [proposals, selected, itinerary, trip, job, scope]);
  const commitments = itinerary.filter(
    (item) =>
      item.date === scope.date &&
      item.time >= scope.fromTime &&
      !["skipped", "completed"].includes(item.progress?.state ?? "") &&
      (item.fixed || priorityOf(item, trip.companion) === "must"),
  );
  const protectedLabel = commitments.length
    ? commitments[0].time +
      " 的「" +
      commitments[0].name +
      "」" +
      (commitments.length > 1 ? "等 " + commitments.length + " 项要事" : "") +
      "保留"
    : "";
  const chosen = proposals.filter((item) => selected.includes(item.id));
  const changes = compactDifferences(itinerary, preview.itinerary, scope.date);
  async function apply() {
    if (!job || lock.current || !selected.length) return;
    lock.current = true;
    setPending(true);
    setError("");
    try {
      const result = await p.request<{ job: PlanningJob; journey?: Journey }>(`/api/plan/jobs/${job.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "apply", version: p.journey.version, accept: selected }),
      });
      if (!alive.current) return;
      setJob(result.job);
      if (result.journey) {
        setApplied({ changes: chosen.map((v) => v.title), fatigue });
        p.onSaved(result.journey);
        notify({ text: "已更新今天的安排" });
        go(3);
      }
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : "行程尚未更新，请重试。");
    } finally {
      lock.current = false;
      if (alive.current) setPending(false);
    }
  }
  async function discard() {
    if (!job || lock.current) return;
    lock.current = true;
    setPending(true);
    setError("");
    try {
      const result = await p.request<{ job: PlanningJob }>(`/api/plan/jobs/${job.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "discard", version: p.journey.version }),
      });
      if (alive.current) {
        setJob(result.job);
        setSelected([]);
        setNotice("已放弃建议，原行程保留");
        go(0);
      }
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : "暂时无法放弃，请重试。");
    } finally {
      lock.current = false;
      if (alive.current) setPending(false);
    }
  }
  async function cancel() {
    if (!job || lock.current) return;
    lock.current = true;
    setPending(true);
    try {
      const result = await p.request<{ job: PlanningJob }>(`/api/plan/jobs/${job.id}`, { method: "DELETE" });
      if (alive.current) setJob(result.job);
    } catch (e) {
      setError(e instanceof Error ? e.message : "正在核对停止状态。");
    } finally {
      lock.current = false;
      if (alive.current) setPending(false);
    }
  }
  return (
    <div className={css.root}>
      <div className={css.stepper}>
        <span>
          {trip.destinationCity} · {scope.date}
        </span>
        <div aria-label={`第${Math.min(step + 1, 3)}步，共3步`}>
          {[0, 1, 2].map((i) => (
            <i key={i} data-active={i <= step} />
          ))}
        </div>
      </div>
      <StepTransition step={step} direction={direction} className={css.stage}>
        <h1>{step === 1 && single && awaiting ? "可以这样安排" : TITLES[step]}</h1>
        {step === 0 && (
          <>
            <section className={css.feeling}>
              <FatigueCheckIn
                inline
                value={fatigue}
                disabled={pending}
                onChange={(value) => {
                  setFatigue(value);
                  p.onFatigueChange?.(value);
                }}
              />
              <div className={css.tags} role="group" aria-label="此刻的感受">
                {CHECK_IN_TAGS.map((tag) => (
                  <button
                    key={tag}
                    aria-pressed={tags.includes(tag)}
                    onClick={() =>
                      setTags((current) =>
                        current.includes(tag) ? current.filter((v) => v !== tag) : [...current, tag],
                      )
                    }
                  >
                    {CHECK_IN_LABELS[tag]}
                  </button>
                ))}
              </div>
            </section>
            {protectedLabel && (
              <div className={css.protected}>
                <ShieldCheck size={16} />
                <span>{protectedLabel}</span>
              </div>
            )}
            <section className={css.budget}>
              <h3>今天的交通预算</h3>
              <Choices
                label="交通预算"
                items={STANCES}
                labels={{ ...STANCE_LABELS, treat: "舒适优先" }}
                value={stance}
                onChange={setStance}
              />
              {p.memoryAllowed && (
                <label>
                  <span>参考旅行记忆</span>
                  <ToggleSwitch
                    label="快速建议参考旅行记忆"
                    checked={includeMemory}
                    onChange={setIncludeMemory}
                  />
                </label>
              )}
            </section>
            <button
              className={css.primary}
              disabled={pending || !restored || expired || (!fatigue && !tags.length)}
              onClick={() => void submit("quick")}
            >
              看看怎么安排 <ArrowRight size={17} />
            </button>
            <p className={css.afterButton}>
              {expired
                ? "行程已结束"
                : awaiting
                  ? "更新建议会替换上次预览，行程不变"
                  : !fatigue && !tags.length
                    ? "选一个感受就可以了"
                    : "快速建议不查地图或设备，确认后才改行程"}
            </p>
            {awaiting && (
              <button type="button" className={css.textButton} onClick={() => go(1)}>
                查看上次建议
              </button>
            )}
          </>
        )}
        {awaiting && hasExpired && (
          <p className={css.quiet} role="status">
            有段路线已超过 30 分钟，先收起了。可以重新查路，其他建议仍可单独选择。
          </p>
        )}
        {step === 1 && (
          <>
            {pending || !restored ? (
              <div className={css.loading} role="status">
                <div className={css.breathingLeaf}>
                  <Leaf size={32} />
                </div>
                <h2>给今天腾一点空隙</h2>
                <p>正在核对固定安排和可用时间</p>
              </div>
            ) : running ? (
              <div className={css.loading} role="status">
                <div className={css.breathingLeaf}>
                  <Sparkles size={30} />
                </div>
                <h2>{LABELS[stage] || "正在寻找更合适的选择"}</h2>
                <p>{reconnecting ? "正在恢复进度连接，任务仍在继续。" : "找到的结果会接着出现在这里。"}</p>
                <button
                  className={css.textButton}
                  disabled={pending || job?.state === "cancel_requested"}
                  onClick={() => void cancel()}
                >
                  {job?.state === "cancel_requested" ? "正在确认停止…" : "停止搜索"}
                </button>
              </div>
            ) : (
              <>
                {awaiting && stale ? <p className={css.error}>行程已变化。请放弃旧建议后重新获取。</p> : null}
                {awaiting && choices.length ? (
                  <>
                    {protectedLabel && (
                      <div className={css.protected}>
                        <ShieldCheck size={16} />
                        <span>{protectedLabel}</span>
                      </div>
                    )}
                    <ChoiceCards
                      key={job?.id}
                      items={choices}
                      disabled={pending || stale}
                      onPreview={(ids) => {
                        setSelected(ids);
                        go(2);
                      }}
                    />
                  </>
                ) : (
                  <div className={css.noResults}>
                    <Coffee size={28} />
                    <h2>先留在舒服的节奏里</h2>
                    <p>
                      {expired
                        ? "这段旅程已结束，可以查看历史安排。"
                        : "当前时间里没有合适的基础调整，可以换一种感受，或搜索附近的选择。"}
                    </p>
                  </div>
                )}

                {awaiting && !single && actionable.length > 0 && (
                  <>
                    <button type="button" className={css.enhance} onClick={() => setCustom(true)}>
                      <ListChecks size={17} />
                      <span>逐条选择{selected.length ? " · 已选 " + selected.length + " 项" : ""}</span>
                      <ArrowUpRight size={16} />
                    </button>
                    {custom && (
                      <AppSheet
                        title="逐条选择"
                        onClose={() => setCustom(false)}
                        footer={
                          <button
                            className={css.primary}
                            disabled={!selected.length || pending || stale}
                            onClick={() => {
                              setCustom(false);
                              go(2);
                            }}
                          >
                            预览选中的变化 <ArrowRight size={17} />
                          </button>
                        }
                      >
                        <ProposalPicker
                          proposals={proposals}
                          selected={selected}
                          onChange={setSelected}
                          disabled={pending || stale}
                        />
                      </AppSheet>
                    )}
                  </>
                )}
                {!expired && (
                  <>
                    <button className={css.enhance} onClick={() => setEnhanceOpen((v) => !v)}>
                      <Sparkles size={18} />
                      <span>查一查路线和附近的选择</span>
                      <ArrowUpRight size={16} />
                    </button>
                    {enhanceOpen && (
                      <AppSheet
                        title="查找附近的选择"
                        onClose={() => setEnhanceOpen(false)}
                        footer={
                          <button
                            className={css.primary}
                            disabled={pending || (!fatigue && !tags.length)}
                            onClick={() => void submit("enhanced")}
                          >
                            同意并寻找附近选择 <ArrowRight size={17} />
                          </button>
                        }
                      >
                        <div className={css.enhanceSettings}>
                          <h3>交通预算</h3>
                          <div className={css.tags}>
                            {STANCES.map((value) => (
                              <button
                                key={value}
                                aria-pressed={stance === value}
                                onClick={() => setStance(value)}
                              >
                                {value === "treat" ? "舒适优先" : STANCE_LABELS[value]}
                              </button>
                            ))}
                          </div>
                          {p.whoopConnected ? p.whoopSummary : null}
                          {p.whoopConnected && (
                            <label>
                              <span>参考近期 WHOOP 记录</span>
                              <ToggleSwitch
                                label="本次调整使用 WHOOP"
                                checked={includeWhoop}
                                onChange={setIncludeWhoop}
                              />
                            </label>
                          )}
                          <label>
                            <span>参考旅行记忆</span>
                            <ToggleSwitch
                              label="本次调整使用旅行记忆"
                              checked={p.memoryAllowed && includeMemory}
                              disabled={!p.memoryAllowed}
                              onChange={setIncludeMemory}
                            />
                          </label>
                          <p>结合这次感受查地点和路线。确认新建议后才会修改行程。</p>
                        </div>
                      </AppSheet>
                    )}
                  </>
                )}
                <div className={css.links}>
                  <button onClick={() => go(0)}>更新此刻感受</button>
                  <button onClick={p.onBreathing}>先做一次呼吸练习</button>
                </div>
                {awaiting && (
                  <button className={css.textButton} disabled={pending} onClick={() => void discard()}>
                    放弃这次建议
                  </button>
                )}
              </>
            )}
          </>
        )}
        {step === 2 && (
          <>
            <div className={css.protected}>
              <ShieldCheck size={18} />
              <span>{protectedLabel || "必去、固定预约和已记录的进度都会保留"}</span>
            </div>
            <p className={css.quiet}>
              {costLabel(chosen)}
              {chosen.some((p) => p.source) ? " · 报价和时间以来源为准" : ""}
            </p>
            <div className={css.difference}>
              {changes.map((change) => (
                <article key={change.id}>
                  <span className={css.changeDot} />
                  <div>
                    <small>
                      {change.heading ||
                        (change.kind === "added"
                          ? "新增"
                          : change.kind === "removed"
                            ? "先收进待安排"
                            : "调整")}
                    </small>
                    {change.before && (
                      <p className={css.before}>
                        <span>原</span> {change.before}
                      </p>
                    )}
                    {change.after && (
                      <p>
                        <span>新</span> {change.after}
                      </p>
                    )}
                  </div>
                </article>
              ))}
            </div>
            <details className={css.compareMore}>
              <summary>活动与休息 · 前后对比</summary>{" "}
              <div className={css.comparison}>
                <DayLoadChart title="调整之前" items={itinerary.filter((item) => item.date === scope.date)} />
                <DayLoadChart
                  title="调整之后"
                  items={preview.itinerary.filter((item) => item.date === scope.date)}
                />
              </div>
            </details>
            <div className={css.proposalReasons}>
              {chosen.map((proposal) => (
                <details key={proposal.id}>
                  <summary>{proposal.title} · 原因</summary>
                  <p>{proposal.reason}</p>
                  {proposal.source?.price && <p>来源报价：{proposal.source.price}</p>}
                  {proposal.source && (
                    <a href={proposal.source.url} target="_blank" rel="noreferrer">
                      {proposal.source.name} · 查看来源 ↗
                    </a>
                  )}
                </details>
              ))}
            </div>
            {preview.error && (
              <p role="alert" className={css.error}>
                {preview.error}
              </p>
            )}
            <footer className={css.footer}>
              <button onClick={() => go(1)} disabled={pending}>
                <ArrowLeft size={17} /> 换个方案
              </button>
              <button
                className={css.primary}
                disabled={
                  pending || !!preview.error || !changes.length || job?.baseVersion !== p.journey.version
                }
                onClick={() => void apply()}
              >
                {pending ? "正在更新行程…" : "就这样安排"}
                <Check size={18} />
              </button>
            </footer>
          </>
        )}
        {step === 3 && applied && (
          <>
            <div className={css.savedChanges}>
              {applied.changes.map((change) => (
                <p key={change}>
                  <Check size={14} />
                  {change}
                </p>
              ))}
            </div>
            <AdjustmentFollowUp
              onEase={(value) => {
                setFatigue(value);
                setTags(["still_tired"]);
                setJob(null);
                setApplied(null);
                setSelected([]);
                setNotice("");
                setError("");
                go(0);
              }}
              journey={p.journey}
              beforeFatigue={applied.fatigue}
              changes={applied.changes}
              request={p.request}
              onSaved={p.onSaved}
              onMemoryChanged={p.onMemoryChanged}
            />
            <button className={css.primary} onClick={p.onToday}>
              回到今天 <ArrowRight size={16} />
            </button>
            <button className={css.textButton} onClick={p.onVersions}>
              查看调整前的方案 <ArrowUpRight size={15} />
            </button>
          </>
        )}
      </StepTransition>
      <StatusNotice text={notice} kind="info" />
      <StatusNotice text={error} kind="error" />
      {error && !running && step !== 2 && (
        <button
          className={css.textButton}
          onClick={() => void submit("quick")}
          disabled={pending || (!fatigue && !tags.length)}
        >
          <RefreshCw size={15} />
          重新准备快速方案
        </button>
      )}
    </div>
  );
}
