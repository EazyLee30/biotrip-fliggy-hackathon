"use client";
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { useOffline } from "./use-offline";
import type { BodyCheckIn, ItineraryActivity, Journey } from "@/lib/journey-types";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Coffee,
  Leaf,
  ListChecks,
  MessageCircle,
  MoreHorizontal,
  Play,
  Sparkles,
  AlarmClock,
  Bus,
  LockKeyhole,
  Heart,
  Footprints,
  Volume1,
  Utensils,
  Compass,
  Activity,
  ChevronRight,
  WifiOff,
  BedDouble,
  Clock3,
} from "lucide-react";
import { Menu } from "@base-ui/react/menu";
import { ambienceForContent } from "@/lib/visual-assets";
import { readyAfterArrival } from "@/lib/trip-timing";
import { MODES, priorityOf, STYLES } from "@/lib/companion";
import { proposedMove, readDay, recentCheckIn, ended } from "@/lib/day-guide";
import { minutesOf } from "@/lib/adjust/tags";
import { proactiveSuggestion } from "@/lib/agent/proactive";
import type { CheckInTag } from "@/lib/adjust/types";
import { JourneyCover } from "./journey-cover";
import { FatigueCheckIn } from "./fatigue-check-in";
import { DayLoadChart } from "./day-load-chart";
import { RoutePanel } from "./route-panel";
import { JourneyOptions, OfflineCopy, type SavedJourneyProps } from "./journey-options";
import { TripRecap } from "./trip-recap";
import css from "./today-experience.module.css";
import ui from "./companion.module.css";
import { StatusNotice, useNotice } from "../ui/notices";
type Props = {
  journey: Journey | null;
  accountName: string;
  now: number;
  record: BodyCheckIn | null;
  fatigue: string;
  saving: boolean;
  error: string;
  recordedLabel: string;
  bodySummary: ReactNode;
  pendingPlan?: ReactNode;
  followUp?: ReactNode;
  busy: boolean;
  onFatigue: (value: string) => void;
  onAdjust: (tag?: CheckInTag) => void;
  onCreate: () => void;
  onJourney: () => void;
  onCollections: () => void;
  onSelect: (item: ItineraryActivity) => void;
  onAsk: (prompt?: string) => void;
  onSwitch: () => void;
  onStart: () => void;
  onBody: () => void;
  onProgress: (item: ItineraryActivity, state: "in_progress" | "completed" | "skipped" | "planned") => void;
  onExplore: () => void;
  onMemoryChanged: () => void;
  onMemory: () => void;
} & Pick<SavedJourneyProps, "request" | "onSaved">;

type Advice = NonNullable<ReturnType<typeof proactiveSuggestion>>;
function Nudge({
  suggestion,
  onAsk,
  urgent,
}: {
  suggestion: Advice;
  onAsk: Props["onAsk"];
  urgent?: string;
}) {
  const key = "biotrip:pause:" + suggestion.key;
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(key) === "1";
    } catch {
      return false;
    }
  });
  const notify = useNotice();
  const dismiss = useRef<(() => void) | undefined>(undefined);
  const show = () => {
    dismiss.current = notify({
      kind: "suggestion",
      text: suggestion.text,
      hint: suggestion.basis,
      action: { label: "一起看看", run: () => onAsk(suggestion.prompt) },
      secondary: {
        label: "今天不再提醒",
        run: () => {
          setHidden(true);
          try {
            localStorage.setItem(key, "1");
          } catch {
            /* Private storage may be unavailable. */
          }
        },
      },
    });
  };
  const showOnce = useEffectEvent(show);
  useEffect(() => {
    if (!urgent || hidden) return;
    const seen = key + ":seen:" + urgent;
    const timer = window.setTimeout(() => {
      try {
        if (
          sessionStorage.getItem(seen) ||
          document.querySelector('[role="dialog"],[data-biotrip-notice]') ||
          document.hidden
        )
          return;
        sessionStorage.setItem(seen, "1");
      } catch {
        return;
      }
      showOnce();
    }, 850);
    return () => window.clearTimeout(timer);
  }, [key, urgent, hidden]);
  useEffect(
    () => () => {
      dismiss.current?.();
    },
    [],
  );
  if (hidden) return null;
  return (
    <button className={css.nudge} onClick={show} aria-label="查看旅伴建议">
      <Sparkles size={15} />
      旅伴建议
    </button>
  );
}

const quickActions = [
  ["legs_tired", "腿脚累了", Footprints],
  ["want_quiet", "想安静", Volume1],
  ["hungry", "先吃点", Utensils],
  ["energetic", "再逛逛", Compass],
] as const;

function todayStamp(date: string) {
  const [, month, d] = date.split("-");
  return month && d ? Number(month) + "月" + Number(d) + "日" : date;
}

export function TodayExperience(p: Props) {
  const offline = useOffline();
  const journey = p.journey,
    trip = journey?.draft.trip;
  const plan = journey?.plan;
  const active = journey?.status === "active",
    finished = journey?.status === "completed";
  const day = journey && plan ? readDay(journey, p.now) : null;
  const next = day?.next;
  const transfer = day?.transfer;
  const departure = day?.departure;
  const proposed = proposedMove(transfer, trip?.companion);
  const suggestion = proactiveSuggestion(journey, new Date(p.now), p.record);
  const saved = journey ? { journey, onSaved: p.onSaved, request: p.request, busy: p.busy || offline } : null;
  const record = recentCheckIn(p.record, p.now);
  const arrival = trip?.companion?.arrival;

  const cover = ambienceForContent(
    next ? next.name : arrival ? "交通" : (journey?.draft.ambientPreferences?.join(" ") ?? ""),
  );
  const destination = trip?.destinationCity;
  let ready: ReturnType<typeof readyAfterArrival> | undefined;
  if (!plan && arrival && trip?.destinationTimezone) {
    try {
      ready = readyAfterArrival(arrival, trip.destinationTimezone);
    } catch {
      /* Incomplete drafts remain editable. */
    }
  }
  const arrivalLate = ready && (ready.time < "06:00" || ready.time >= "22:00");
  const draftPrompt = destination
    ? [
        trip?.departureDate ? todayStamp(trip.departureDate) : "",
        (trip?.originCity ? "从" + trip.originCity + "到" : "去") + destination + "，",
        arrival
          ? (arrival.date !== trip?.departureDate ? todayStamp(arrival.date) : "") +
            arrival.time +
            " 到，留 " +
            arrival.buffer +
            " 分钟。"
          : "",
        arrivalLate ? "先安顿好，睡醒再逛。" : "",
        "帮我接着安排" + (trip?.itineraryText ? "，保留已有预约" : "") + "。",
      ].join("")
    : "想安排一段旅行，先陪我想想去哪儿。";
  const before = day?.before || journey?.status === "planned";
  const current = !!day?.current;
  const localMinute = day ? minutesOf(day.clock.time) : 0;
  const late = !!departure && !day?.before && localMinute > departure.minute;
  const needsCheck = !!departure && (!departure.fresh || departure.blocked || late);
  const urgent =
    departure?.fresh && !departure.blocked && departure.minute - localMinute <= 30
      ? "depart:" + transfer?.id
      : day?.anchor &&
          minutesOf(day.anchor.time) - localMinute <= 90 &&
          minutesOf(day.anchor.time) >= localMinute
        ? "anchor:" + day.anchor.id
        : undefined;
  const moodToday = day && !day.before && !day.after && !finished;
  const title = before ? "第一站" : current ? "正在这里" : "下一站";
  const nudge = suggestion && !offline && (
    <Nudge key={suggestion.key} suggestion={suggestion} onAsk={p.onAsk} urgent={urgent} />
  );
  // Flexible days keep the first commitment beside the next stop. Other days keep it in time order.
  const pinned =
    day?.style === "flexible" && day.anchor !== next && day.anchor !== transfer ? day.anchor : undefined;
  const upcoming =
    day?.main.filter(
      (item) =>
        item !== next && item !== transfer && item !== pinned && !ended(item) && !day.missed.includes(item),
    ) ?? [];
  const timeline = (items: ItineraryActivity[], optional = false) => (
    <div
      key={(day?.style ?? "") + ":" + items[0]?.id}
      className={css.rail}
      role="list"
      aria-label={optional ? "备选活动" : "接下来的安排"}
    >
      {items.map((item, i) => {
        const priority = priorityOf(item, trip?.companion);
        const Symbol = item.fixed
          ? LockKeyhole
          : priority === "must"
            ? Heart
            : item.kind === "rest"
              ? Coffee
              : item.kind === "meal"
                ? Utensils
                : item.kind === "stay"
                  ? BedDouble
                  : item.kind === "transit"
                    ? Bus
                    : Leaf;
        const kind = item.fixed
          ? "预约"
          : priority === "must"
            ? "必去"
            : item.kind === "rest"
              ? "休息"
              : priority === "maybe"
                ? "顺路"
                : undefined;
        return (
          <div key={item.id || i} role="listitem">
            <button
              type="button"
              onClick={() => p.onSelect(item)}
              data-accent={item.fixed ? "fixed" : priority === "must" ? "must" : undefined}
            >
              <span>
                <Symbol size={14} />
                <time>{optional && day?.style === "flexible" ? "备选" : item.time}</time>
                {kind && <small>{kind}</small>}
              </span>
              <strong>{item.name}</strong>
            </button>
          </div>
        );
      })}
    </div>
  );
  const tools = (
    <div className={css.tools}>
      <button onClick={p.onBody}>
        <Activity size={18} />
        身体记录
      </button>
      {plan && journey && (
        <button onClick={p.onCollections}>
          <ListChecks size={18} />
          旅行清单
        </button>
      )}
      {plan && journey ? (
        <OfflineCopy journey={journey} />
      ) : (
        <button onClick={p.onSwitch}>
          <Compass size={18} />
          我的旅程
        </button>
      )}
    </div>
  );
  const image = <JourneyCover images={plan?.visuals?.cover} fallback={cover.src} alt={cover.alt} />;
  const headline = day && plan && next && !finished;
  return (
    <div className={css.root}>
      <StatusNotice text={offline ? "已离线，可以继续查看打开的行程" : undefined} kind="info" />
      <StatusNotice text={p.error} kind="error" />
      {offline && (
        <span className={css.offline}>
          <WifiOff size={14} />
          离线浏览
        </span>
      )}
      {!headline && (
        <section className={css.cover}>
          {image}
          <div className={css.coverCopy}>
            <span>
              {plan
                ? [...new Set([trip?.departureDate, trip?.returnDate].filter(Boolean))].join(" – ")
                : "你好，" + (p.accountName || "旅行者")}
            </span>
            <h1>
              {!plan
                ? trip?.destinationCity || "下一站，想去哪儿？"
                : finished
                  ? trip?.destinationCity + " · 旅途回忆"
                  : day?.after
                    ? "旅程已到尾声"
                    : "接下来，自由安排"}
            </h1>
          </div>
        </section>
      )}
      {!plan || !journey || !day || !saved ? (
        <>
          {destination && trip && (
            <section className={css.resume}>
              <div className={css.draftTitle}>
                <strong>{trip.originCity ? trip.originCity + " → " + destination : "旅程草稿"}</strong>
                {trip.planningStyle && <span>{STYLES[trip.planningStyle].name}</span>}
              </div>
              {trip.departureDate && (
                <span>
                  {todayStamp(trip.departureDate)}
                  {trip.returnDate && trip.returnDate !== trip.departureDate
                    ? " – " + todayStamp(trip.returnDate)
                    : ""}
                </span>
              )}
              {arrival && (
                <div className={css.arrive}>
                  <AlarmClock size={16} />
                  <div>
                    <strong>
                      {arrival.time} 抵达 · 预留 {arrival.buffer} 分钟
                    </strong>
                    {ready && (
                      <p>
                        {ready.date !== arrival.date ? "次日 " : ""}
                        {ready.time} 后再出发{arrivalLate ? "，先安顿好，睡醒再逛。" : "。"}
                      </p>
                    )}
                  </div>
                </div>
              )}
              {journey?.draft.ambientPreferences?.length ? (
                <div className={css.senses}>
                  {journey.draft.ambientPreferences.slice(0, 3).map((s) => (
                    <span key={s}>{s}</span>
                  ))}
                </div>
              ) : null}
            </section>
          )}
          <section className={css.empty}>
            <button className={css.primary} onClick={() => p.onAsk(draftPrompt)} disabled={offline}>
              <MessageCircle size={18} />
              跟助手聊聊
            </button>
            <button className={css.quiet} onClick={p.onCreate}>
              {journey ? "继续这份草稿" : "自己安排"}
              <ArrowRight size={16} />
            </button>
          </section>
          {p.bodySummary}
          {tools}
        </>
      ) : finished ? (
        <div className={ui.stack}>
          <TripRecap {...saved} onMemory={p.onMemory} onMemoryChanged={p.onMemoryChanged} />
          <div className={css.empty}>
            <button className={css.quiet} onClick={p.onJourney}>
              回看行程
            </button>
            <button className={css.primary} onClick={p.onCreate}>
              计划下一趟
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className={css.today}>
            <div className={css.focus}>
              {next ? (
                <section className={css.feature}>
                  <div className={css.cover}>
                    {image}
                    <span className={css.clock}>
                      <Clock3 size={13} />
                      {day.before ? todayStamp(day.date) : day.clock.time + " 当地"}
                    </span>
                    <button className={css.coverCopy} onClick={() => p.onSelect(next)}>
                      <span>
                        {title} <time>{next.time}</time>
                        {next.fixed
                          ? " · 预约"
                          : priorityOf(next, trip?.companion) === "must"
                            ? " · 必去"
                            : ""}
                      </span>
                      <h1>
                        {next.name}
                        <ArrowUpRight size={19} />
                      </h1>
                    </button>
                  </div>
                  <div className={css.foot}>
                    {before && arrival && (
                      <div className={css.fact}>
                        <AlarmClock size={15} />
                        <span>
                          {arrival.service} {todayStamp(arrival.date)} {arrival.time} 到达 · 预留{" "}
                          {arrival.buffer} 分
                        </span>
                      </div>
                    )}
                    {transfer && transfer !== next && (
                      <button type="button" className={css.fact} onClick={() => p.onSelect(transfer)}>
                        {transfer.fixed ? <LockKeyhole size={14} /> : <ArrowRight size={15} />}
                        <span>
                          {transfer.fixed
                            ? "下一站预约"
                            : priorityOf(transfer, trip?.companion) === "must"
                              ? "下一站必去"
                              : "下一站"}{" "}
                          {transfer.time} · {transfer.name}
                        </span>
                        <ChevronRight size={14} />
                      </button>
                    )}
                    {proposed && (
                      <div className={css.fact}>
                        <Compass size={15} />
                        <span>{MODES[proposed]}意向 · 路线待查</span>
                      </div>
                    )}
                    {transfer && departure && (
                      <div className={css.fact} data-warn={needsCheck}>
                        <AlarmClock size={15} />
                        <span>
                          {needsCheck ? (
                            departure.blocked ? (
                              "出行偏好有变，重查后再出发"
                            ) : late ? (
                              "已过建议出发时间，查一下现在的路程"
                            ) : (
                              "上次估算已过期，出发前请重查"
                            )
                          ) : (
                            <>
                              <b>{departure.time} 出发</b> · {departure.mode}约 {departure.duration} 分 + 预留{" "}
                              {departure.allowance} 分
                            </>
                          )}
                        </span>
                      </div>
                    )}
                    {pinned && (
                      <button type="button" className={css.fact} onClick={() => p.onSelect(pinned)}>
                        {pinned.fixed ? <LockKeyhole size={14} /> : <Heart size={14} />}
                        <span>
                          {pinned.fixed ? "预约" : "必去"} {pinned.time} · {pinned.name}
                        </span>
                        <ChevronRight size={14} />
                      </button>
                    )}
                    <div className={css.actions}>
                      {journey.status === "planned" && (
                        <button className={css.primary} disabled={p.busy || offline} onClick={p.onStart}>
                          开始旅程 <ArrowRight size={15} />
                        </button>
                      )}
                      {active && !day.before && next.id && (
                        <button
                          className={css.primary}
                          disabled={p.busy || offline}
                          onClick={() => p.onProgress(next, current ? "completed" : "in_progress")}
                        >
                          {current ? <Check size={16} /> : <Play size={15} />}{" "}
                          {current ? "已完成" : "开始这站"}
                        </button>
                      )}
                      {transfer && (
                        <RoutePanel
                          key={journey.version + ":" + transfer.id}
                          {...saved}
                          item={transfer}
                          now={p.now}
                          record={p.record}
                          onAsk={p.onAsk}
                        />
                      )}
                      {active && !day.before && next.id && (
                        <Menu.Root>
                          <Menu.Trigger
                            disabled={p.busy || offline}
                            className={css.more}
                            aria-label="活动更多操作"
                          >
                            <MoreHorizontal size={20} />
                          </Menu.Trigger>
                          <Menu.Portal>
                            <Menu.Positioner sideOffset={8}>
                              <Menu.Popup className={css.menu}>
                                <Menu.Item
                                  onClick={() => p.onProgress(next, current ? "planned" : "completed")}
                                >
                                  {current ? "改回未开始" : "标记已完成"}
                                </Menu.Item>
                                <Menu.Item onClick={() => p.onProgress(next, "skipped")}>跳过这站</Menu.Item>
                              </Menu.Popup>
                            </Menu.Positioner>
                          </Menu.Portal>
                        </Menu.Root>
                      )}
                    </div>
                  </div>
                </section>
              ) : (
                <div className={css.wrapUp}>
                  {day.following && (
                    <button className={css.fact} onClick={() => p.onSelect(day.following!)}>
                      <Coffee size={16} />
                      <span>
                        {todayStamp(day.following.date ?? "")} {day.following.time} · {day.following.name}
                      </span>
                      <ChevronRight size={16} />
                    </button>
                  )}
                  <button className={css.quiet} onClick={p.onJourney}>
                    查看行程 <ArrowRight size={16} />
                  </button>
                  {journey.status === "planned" && (
                    <button className={css.primary} disabled={p.busy || offline} onClick={p.onStart}>
                      开始旅程
                    </button>
                  )}
                </div>
              )}
              {active && day.missed.length > 0 && (
                <details className={ui.fold}>
                  <summary>{day.missed.length} 站待确认</summary>
                  {day.missed.map((item) => (
                    <div className={css.missed} key={item.id}>
                      <strong>
                        {item.time} · {item.name}
                      </strong>
                      <div className={ui.chips}>
                        {(["completed", "skipped", "planned"] as const).map((state, i) => (
                          <button
                            disabled={p.busy || offline}
                            key={state}
                            onClick={() => p.onProgress(item, state)}
                          >
                            {["去过了", "跳过", "还没开始"][i]}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </details>
              )}
              {p.pendingPlan}
            </div>

            {moodToday && (
              <div className={css.wellness}>
                <section className={css.feelings}>
                  <div className={css.heading}>
                    <h2>此刻感觉</h2>
                    {(p.fatigue || p.saving) && (
                      <small role="status">
                        {p.saving ? "保存中" : record ? p.recordedLabel + " 已记下" : "之前的记录"}
                      </small>
                    )}
                    <button className={css.adjust} disabled={p.busy || offline} onClick={() => p.onAdjust()}>
                      {record && Number(record.fatigue) >= 4 ? "轻松一点" : "调整今天"}
                      <ArrowUpRight size={15} />
                    </button>
                  </div>
                  <FatigueCheckIn
                    inline
                    value={record ? p.fatigue : ""}
                    disabled={p.saving || offline}
                    onChange={p.onFatigue}
                  />
                  <div className={css.quick}>
                    {quickActions.map(([tag, label, Icon]) => (
                      <button
                        key={tag}
                        disabled={p.busy || offline}
                        onClick={() => (tag === "energetic" ? p.onExplore() : p.onAdjust(tag))}
                      >
                        <Icon size={15} />
                        {label}
                      </button>
                    ))}
                  </div>
                </section>
                {p.followUp}
              </div>
            )}
          </div>
          <section className={css.schedule}>
            <div className={css.heading}>
              <h2>{before ? "首日安排" : day.style === "flexible" ? "先记着" : "今日安排"}</h2>
              <JourneyOptions key={journey.version + day.date} {...saved} date={day.date} />
              <button className={css.all} onClick={p.onJourney}>
                全部 <ChevronRight size={15} />
              </button>
            </div>
            {upcoming.length > 0 && timeline(upcoming)}
            {day.pool.length > 0 &&
              (upcoming.length || day.style === "flexible" ? (
                <details className={css.fold}>
                  <summary>
                    {day.style === "flexible" ? "到了再选" : "其余安排"} · {day.pool.length} 站
                  </summary>
                  {timeline(day.pool, true)}
                </details>
              ) : (
                timeline(day.pool, true)
              ))}
            <div className={css.utility}>
              {day.items.length > 0 && day.style !== "flexible" && (
                <details className={css.fold}>
                  <summary>活动与休息</summary>
                  <DayLoadChart items={day.items} />
                </details>
              )}
              {nudge}
            </div>
          </section>
          {p.bodySummary}
          {tools}
        </>
      )}
    </div>
  );
}
