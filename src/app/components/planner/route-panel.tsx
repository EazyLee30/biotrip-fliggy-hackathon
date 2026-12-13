"use client";
import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  BusFront,
  CarFront,
  Copy,
  Footprints,
  ChevronDown,
  Pencil,
  Leaf,
  HeartPulse,
  MapPinned,
  Clock3,
  ArrowRight,
  RotateCcw,
  LoaderCircle,
} from "lucide-react";
import { SwipeDeck } from "../ui/swipe-deck";
import { AppSheet } from "../ui/app-sheet";
import { StatusNotice, useNotice } from "../ui/notices";
import { dismissSheetsBeforeNavigation } from "../zen-ui";
import { MODES, MODE_KEYS, type TransportMode } from "@/lib/companion";
import type { ItineraryActivity, Journey, BodyCheckIn } from "@/lib/journey-types";
import {
  ALLOWANCE,
  directionUrl,
  freshRoute,
  localTravelTip,
  previousStop,
  transferWindow,
  stationaryPause,
  routeChoices,
  routeQuestion,
  routeTip,
  travelFocus,
  travelRules,
} from "@/lib/route-options";
import { minutesOf } from "@/lib/adjust/tags";
import { destinationClock } from "@/lib/adjust/request";
import { recentCheckIn, timeLabel } from "@/lib/day-guide";
import type { RouteReceipt } from "@/lib/route-receipt";
import type { SavedJourneyProps } from "./journey-options";
import ui from "./route-panel.module.css";

const icons = { walk: Footprints, transit: BusFront, taxi: CarFront };
type Result = RouteReceipt & { token: string };
type Props = SavedJourneyProps & {
  item: ItineraryActivity;
  record?: BodyCheckIn | null;
  now: number;
  onAsk?: (prompt: string) => void;
};
export function RoutePanel({ journey, request, item, onSaved, record, now, busy, onAsk }: Props) {
  const trip = journey.draft.trip;
  const previous = previousStop(journey.plan?.plan.itinerary ?? [], item);
  const [start, setStart] = useState(item.move?.fromActivityName ?? previous?.name ?? "");
  const [end, setEnd] = useState(item.move?.toLandmark ?? item.name);
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<string>(() =>
      item.move?.mode && item.move.mode !== "none" ? item.move.mode : "auto",
    ),
    [manualCopy, setManualCopy] = useState(false);
  const notify = useNotice();
  const [working, setWorking] = useState(""),
    [allowances, setAllowances] = useState(() => ({
      ...ALLOWANCE,
      ...(item.move?.mode && item.move.mode !== "none" && item.move.allowance != null
        ? { [item.move.mode]: item.move.allowance }
        : {}),
    }));
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  if (
    !item.id ||
    stationaryPause(item) ||
    !journey.planCurrent ||
    journey.status === "completed" ||
    (item.progress && item.progress.state !== "planned")
  )
    return null;
  const city = trip?.destinationCity ?? "";
  const current = recentCheckIn(record, now);
  const clock = destinationClock(trip?.destinationTimezone || "Asia/Shanghai", new Date(now));
  const active = item.date === clock.date;
  const past = item.date && item.date < clock.date;
  const rules = travelRules(
    trip?.companion,
    journey.draft.ambientPreferences,
    undefined,
    "",
    active ? (current ?? undefined) : undefined,
  );
  const address = city + " · " + (start.trim() ? start.trim() + " → " : "") + (end.trim() || item.name);
  const endpoint = "/api/journeys/" + journey.id + "/routes";
  const { available, uncertain } = transferWindow(journey.plan?.plan.itinerary ?? [], item, clock, trip);
  const fresh = !!result && freshRoute(result.fact.checkedAt, now);
  const choices = routeChoices(result?.fact ?? { toActivityId: item.id }, rules, available, allowances);
  const saving = working === "save";
  const enabled = MODE_KEYS.filter((mode) => !rules.avoid?.includes(mode));
  const preferredMode = enabled.length === 1 ? enabled[0] : enabled.find((mode) => mode === selected);
  const preferences = [
    ...(enabled.length > 1
      ? [
          {
            id: "auto",
            name: "按状态",
            tab: (
              <>
                <HeartPulse size={17} />
                按状态
              </>
            ),
            content: <p className={ui.focus}>{travelFocus(rules)}</p>,
          },
        ]
      : []),
    ...enabled.map((mode) => {
      const Icon = icons[mode];
      return {
        id: mode,
        name: MODES[mode],
        tab: (
          <>
            <Icon size={17} />
            {MODES[mode]}
          </>
        ),
        content: <p className={ui.focus}>{routeTip(mode, rules)}</p>,
      };
    }),
  ];
  async function submit(mode?: TransportMode) {
    if (abort.current || busy) return;
    const controller = new AbortController();
    abort.current = controller;
    setError("");
    setWorking(mode ? "save" : "lookup");
    if (!mode) setResult(null);
    try {
      const options = {
        method: mode ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify(
          mode
            ? { version: journey.version, token: result?.token, mode, allowance: allowances[mode] }
            : {
                version: journey.version,
                activityId: item.id,
                ...(end.trim() && end.trim() !== item.name ? { end: end.trim() } : {}),
                ...(start.trim() !== previous?.name ? { start: start.trim() } : {}),
              },
        ),
      };
      if (mode) {
        const saved = await request<{ journey: Journey }>(endpoint, options);
        if (!controller.signal.aborted) {
          await dismissSheetsBeforeNavigation();
          setOpen(false);
          onSaved(saved.journey);
          notify({ text: MODES[mode] + "已加入行程" });
        }
      } else {
        const data = await request<Result>(endpoint, options);
        if (!controller.signal.aborted) {
          const options = routeChoices(data.fact, rules, available, allowances);
          const preferred = options.find((option) => option.mode === preferredMode);
          setSelected((preferred ?? options[0])?.mode ?? "");
          setResult(data);
        }
      }
    } catch (e) {
      if (!controller.signal.aborted)
        setError(
          e instanceof TypeError
            ? "网络不太稳定。可以先复制地名，稍后再试。"
            : e instanceof Error
              ? e.message
              : "暂时没有路线，请稍后再试。",
        );
    } finally {
      if (abort.current === controller) {
        abort.current = null;
        setWorking("");
      }
    }
  }
  function cancel() {
    if (saving) return;
    abort.current?.abort();
    abort.current = null;
    setWorking("");
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(address);
      notify({ text: "地点已复制" });
    } catch {
      setManualCopy(true);
    }
  }
  const currentChoice = choices.find((c) => c.mode === selected) ?? choices[0];
  const blocked = !currentChoice || currentChoice.blockers.length > 0 || !fresh || !!past;
  const local = localTravelTip(
    city,
    [item.name, start, end].join(" "),
    result ? currentChoice?.mode : preferredMode,
  );
  const link =
    result && currentChoice ? directionUrl(result.fact, result.from, result.to, currentChoice.mode) : null;
  function close() {
    if (saving) return;
    cancel();
    setOpen(false);
    setError("");
    setManualCopy(false);
  }
  const question = routeQuestion(
    item,
    result ? currentChoice?.mode : preferredMode,
    !!result && blocked,
    result && fresh ? currentChoice : undefined,
  );
  async function ask() {
    await dismissSheetsBeforeNavigation();
    close();
    onAsk?.(question.prompt);
  }
  const lookup = (
    <button
      className={ui.primary}
      disabled={!!busy || !enabled.length || !start.trim() || !end.trim() || saving}
      onClick={() => (working === "lookup" ? cancel() : void submit())}
      type="button"
    >
      {working === "lookup" ? (
        <>
          <LoaderCircle className={ui.busy} size={17} />
          查询中 · 取消
        </>
      ) : result || error ? (
        <>
          <RotateCcw size={16} />
          重新查询
        </>
      ) : (
        <>
          比较出行方式
          <ArrowRight size={16} />
        </>
      )}
    </button>
  );
  const footer =
    !result || !fresh ? (
      lookup
    ) : (
      <div className={ui.actions}>
        {link && (
          <a
            href={link}
            target="_blank"
            rel="noreferrer"
            aria-label={"在高德查看" + MODES[currentChoice.mode] + "路线"}
          >
            高德地图
            <ArrowUpRight size={14} />
          </a>
        )}
        {blocked ? (
          onAsk ? (
            <button type="button" className={ui.primary} onClick={() => void ask()}>
              {question.label}
            </button>
          ) : (
            lookup
          )
        ) : (
          <button
            type="button"
            className={ui.primary}
            disabled={!!busy || !!working}
            onClick={() => void submit(currentChoice.mode)}
          >
            {saving ? "保存中…" : "选" + MODES[currentChoice.mode]}
          </button>
        )}
      </div>
    );
  const fmt = (n: number) =>
    new Intl.DateTimeFormat("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: trip?.destinationTimezone || "Asia/Shanghai",
    }).format(n);
  const modeTabs = MODE_KEYS.flatMap((mode) => {
    const c = choices.find((v) => v.mode === mode);
    if (!c) return [];
    const Icon = icons[mode],
      ok = !c.blockers.length && fresh && !past;
    const leave = c.minutes == null ? null : minutesOf(item.time) - c.minutes - c.allowance;
    const hint =
      mode === "taxi"
        ? "车程不含等车，接驳步行待核实"
        : mode === "transit"
          ? c.transfers === undefined
            ? "换乘待查"
            : c.transfers === 0
              ? "直达"
              : "换乘 " + c.transfers + " 次"
          : "全程步行";
    const simpleReason =
      mode === "transit" && c.transfers === 0
        ? "直达"
        : mode === "walk" && rules.traits?.includes("scenery")
          ? "慢慢逛"
          : mode !== "walk" && rules.traits?.includes("lessWalk")
            ? "省点力"
            : mode !== "taxi" && rules.budget === "save"
              ? "省路费"
              : mode !== "transit" && rules.traits?.includes("quiet")
                ? "想安静"
                : "";
    return [
      {
        id: mode,
        name: MODES[mode] + "，" + (c.minutes === undefined ? "时长待查" : c.minutes + " 分钟"),
        tab: (
          <>
            <span className={ui.tabName}>
              <Icon size={16} />
              {MODES[mode]}
            </span>
            <span className={ui.estimate}>
              {c.minutes != null ? (mode === "taxi" ? "行车 " : "") + c.minutes + " 分" : "待查"}
            </span>
          </>
        ),
        content: (
          <div className={ui.slide}>
            <div className={ui.lead}>
              <div>
                <strong>
                  {ok && leave != null
                    ? timeLabel(leave)
                    : c.minutes == null
                      ? "待核实"
                      : c.minutes + c.allowance + " 分"}
                </strong>
                <small>{ok && leave != null ? "建议出发" : c.minutes == null ? "" : "含预留"}</small>
              </div>
              {mode !== "walk" && <span>{c.cost == null ? "费用待查" : "约 ¥" + c.cost}</span>}
            </div>
            <div className={ui.meta}>
              {mode !== "taxi" && (
                <span>
                  <Footprints size={15} />
                  {c.walking == null ? "步行待查" : c.walking + " 米"}
                </span>
              )}
              {hint}
            </div>
            <div className={ui.budget}>
              <label>
                <Clock3 size={15} />
                额外预留
                <span className={ui.select}>
                  <select
                    aria-label={MODES[mode] + "预留时间"}
                    value={c.allowance}
                    disabled={!!working}
                    onChange={(e) => setAllowances({ ...allowances, [mode]: Number(e.target.value) })}
                  >
                    {Array.from(new Set([0, 5, 10, 15, 20, 30, 45, 60, 90, c.allowance]))
                      .sort((a, b) => a - b)
                      .map((n) => (
                        <option key={n} value={n}>
                          {n} 分
                        </option>
                      ))}
                  </select>
                  <ChevronDown size={14} />
                </span>
              </label>
              {ok && choices[0] === c && (
                <span className={ui.fit}>
                  <Leaf size={13} />
                  {simpleReason ? "先看 · " + simpleReason : "先看这条"}
                </span>
              )}
            </div>
            {c.blockers.length > 0 && <p className={ui.warning}>{c.blockers.join(" · ")}</p>}
            {ok && <p className={ui.help}>{routeTip(mode, rules, choices)}</p>}
          </div>
        ),
      },
    ];
  });
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        className={ui.trigger}
        disabled={!!busy || saving}
        onClick={() => setOpen(true)}
      >
        <MapPinned size={17} />
        {item.move?.checkedAt ? "换种走法" : "怎么去"}
      </button>
      {open && (
        <AppSheet
          title="怎么去"
          onClose={close}
          busy={saving}
          className={ui.sheet}
          bodyClassName={ui.body}
          footer={enabled.length ? footer : undefined}
        >
          {!result ? (
            <>
              <div className={ui.fields}>
                <label>
                  <span>从</span>
                  <input
                    type="text"
                    maxLength={80}
                    value={start}
                    disabled={!!working}
                    aria-label="从哪里出发"
                    placeholder="附近的站点或地标"
                    onChange={(e) => {
                      setStart(e.target.value);
                      setError("");
                      setManualCopy(false);
                    }}
                  />
                </label>
                <label>
                  <span>到</span>
                  <input
                    maxLength={80}
                    value={end}
                    disabled={!!working}
                    aria-label="到哪个入口"
                    placeholder="目的地或具体入口"
                    onChange={(e) => {
                      setEnd(e.target.value);
                      setError("");
                      setManualCopy(false);
                    }}
                  />
                  <b>{item.time}</b>
                </label>
              </div>
              <div className={ui.privacy}>
                <span>{city} · 仅将地名交给高德，不取定位</span>
                <button type="button" aria-label="复制地点" onClick={() => void copy()}>
                  <Copy size={15} />
                  复制
                </button>
              </div>
              {end !== item.name && (
                <p className={ui.help}>
                  仍按 {item.time} 到「{item.name}」算，入口只用于查路。
                </p>
              )}
              {!enabled.length ? (
                <p className={ui.warning}>没有可用的出行方式。可复制地点，或修改出行偏好。</p>
              ) : (
                <>
                  <SwipeDeck
                    label="优先看看"
                    active={preferredMode ?? preferences[0].id}
                    disabled={!!working}
                    onChange={setSelected}
                    pages={preferences}
                  />
                  {rules.avoid?.length ? (
                    <p className={ui.help}>已略过{rules.avoid.map((m) => MODES[m]).join("、")}</p>
                  ) : null}
                </>
              )}
              <p className={ui.help}>请用公开地标，避免输入私人住址。</p>
            </>
          ) : (
            <>
              <div className={ui.path}>
                <span>{result.from}</span>
                <ArrowRight size={15} />
                <strong>{result.to}</strong>
                <span>
                  {item.time}
                  {item.fixed ? " 预约" : " 到"}
                </span>
                <button
                  type="button"
                  aria-label="修改起终点"
                  disabled={saving}
                  onClick={() => {
                    setResult(null);
                    setError("");
                  }}
                >
                  <Pencil size={15} />
                </button>
              </div>
              <SwipeDeck
                label="出行方式"
                active={currentChoice?.mode ?? ""}
                onChange={setSelected}
                pages={modeTabs}
                disabled={saving}
              />
              {(!fresh || past) && (
                <p role="status" className={ui.warning}>
                  {past ? "这一天已经过去。" : "估算已过期，请重新查询。"}
                </p>
              )}
              <div className={ui.source}>
                <span>
                  高德 · {result.fact.checkedAt ? fmt(Date.parse(result.fact.checkedAt)) : "刚刚"} 估算
                </span>
                <button
                  type="button"
                  aria-label="刷新路线"
                  onClick={() => void submit()}
                  disabled={!!working}
                >
                  <RotateCcw size={14} />
                  更新
                </button>
                <button type="button" onClick={() => void copy()}>
                  <Copy size={14} />
                  复制地点
                </button>
              </div>
              <p className={ui.help}>仅加入行程，不会下单。</p>
            </>
          )}
          {manualCopy && <p className={ui.address}>长按复制 · {address}</p>}
          {uncertain && <p className={ui.warning}>上一段的结束时间待确认，请留够转场时间。</p>}
          <StatusNotice text={error} kind="error" />
          <details className={ui.local}>
            <summary>
              <Leaf size={15} />
              {local.title}
              <ChevronDown size={15} />
            </summary>
            <p>{local.note}</p>
            {local.url && (
              <a href={local.url} rel="noreferrer" target="_blank">
                当地参考 <ArrowUpRight size={14} />
              </a>
            )}
          </details>
          {((error && !result) || (result && !blocked)) && onAsk && (
            <button className={ui.ask} type="button" disabled={saving} onClick={() => void ask()}>
              {question.label} <ArrowRight size={14} />
            </button>
          )}
        </AppSheet>
      )}
    </>
  );
}
