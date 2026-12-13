"use client";
import { ArrivalField, CompanionFields, StyleField } from "./companion-fields";
import { StepTransition } from "../ui/motion-provider";
import { ToggleSwitch } from "../toggle-switch";
import { useEffect, useState } from "react";
import type * as React from "react";
import type { SetStateAction } from "react";
import type { PlannerInputs, TripForm } from "./use-planner-inputs";
import type { Journey, JourneyGeneratedPlan } from "@/lib/journey-types";
import type { AppView, NavigationIntent } from "./app-navigation";
type ItineraryItem = JourneyGeneratedPlan["plan"]["itinerary"][number];
import styles from "../zen-dashboard.module.css";
import { Icon } from "../zen-ui";
import { INTENTS, toggle, number, sleepDuration, SERVICES } from "./view-values";
import { PLACES } from "@/lib/places";
import { DateRangePicker } from "./travel-date-picker";
import { MAX_TRIP_DAYS } from "@/lib/planner-input";
import { PaceMatrix } from "./blocks/pace-matrix";
import { ReservationEditor } from "./reservation-editor";
import { QuickRating, PhraseInput } from "./quick-inputs";
import { GuardrailToggles } from "./blocks/guardrails";
import { DayReview } from "./blocks/day-review";
import { FatigueCheckIn } from "./fatigue-check-in";
import { StatusNotice } from "../ui/notices";
import { SwipeDeck } from "../ui/swipe-deck";
import { AppSheet } from "../ui/app-sheet";
import { ChevronRight } from "lucide-react";
import ui from "./setup.module.css";

type Props = Pick<
  PlannerInputs,
  | "form"
  | "setForm"
  | "setConsent"
  | "intention"
  | "setIntention"
  | "fatigue"
  | "setFatigue"
  | "scheduleOpen"
  | "setScheduleOpen"
  | "stress"
  | "bodyFeedback"
  | "ambient"
  | "setAmbient"
  | "setStress"
  | "setBodyFeedback"
  | "includeWhoop"
  | "setIncludeWhoop"
  | "includeMemory"
  | "setIncludeMemory"
> & {
  onAsk: (prompt?: string) => void;
  preferencesReady?: boolean;
  step: number;
  plan: JourneyGeneratedPlan | null;
  loading: boolean;
  setStep: React.Dispatch<SetStateAction<number>>;
  setError: React.Dispatch<SetStateAction<string>>;
  setCityPicker: React.Dispatch<SetStateAction<"origin" | "destination" | null>>;
  today: string;
  busy: boolean;
  update: <K extends keyof TripForm>(key: K, value: TripForm[K]) => void;
  reservationRange: { start: string; end: string };
  healthStatus: string;
  whoopConnected: boolean;
  whoopAllowed: boolean;
  health: import("@/lib/whoop-display").WhoopSummary | null;
  healthLoading: boolean;
  healthError: string;
  whoopConfigured: boolean;
  memoryText: string;
  serviceReady: boolean | null;
  journey: Journey | null;
  setDayDetail: React.Dispatch<SetStateAction<string>>;
  setActivity: React.Dispatch<SetStateAction<ItineraryItem | null>>;
  openPlanEditor: (item?: ItineraryItem) => void;
  setShareOpen: React.Dispatch<SetStateAction<boolean>>;
  planner: { machine: import("@/app/components/planner/machine").JourneyMachine };
  transition: (status: "active" | "completed") => Promise<void>;
  navigate: (next: AppView, intent?: NavigationIntent) => Promise<void>;
  renderConsent: () => React.JSX.Element;
};
export function CreateJourneyView({
  whoopAllowed,
  onAsk,
  preferencesReady = false,
  step,
  plan,
  loading,
  setStep,
  setError,
  setCityPicker,
  form,
  setForm,
  setConsent,
  today,
  intention,
  setIntention,
  fatigue,
  setFatigue,
  busy,
  update,
  reservationRange,
  scheduleOpen,
  setScheduleOpen,
  stress,
  bodyFeedback,
  ambient,
  setAmbient,
  setStress,
  setBodyFeedback,
  healthStatus,
  whoopConnected,
  health,
  healthLoading,
  healthError,
  includeWhoop,
  setIncludeWhoop,
  whoopConfigured,
  memoryText,
  includeMemory,
  setIncludeMemory,
  serviceReady,
  journey,
  setDayDetail,
  setActivity,
  openPlanEditor,
  setShareOpen,
  planner,
  transition,
  navigate,
  renderConsent,
}: Props) {
  const [page, setPage] = useState("pace");
  const [extra, setExtra] = useState("");
  const selectPage = (name: string) => {
    setScheduleOpen(name === "reservations");
    setPage(name);
  };
  const closeExtra = () => setExtra("");
  const companion = (
    <CompanionFields
      value={form.companion ?? {}}
      onChange={(next) => {
        update("companion", next);
        setConsent(false);
      }}
      disabled={busy || loading}
      senses={ambient}
      onSenses={(next) => {
        setAmbient(next);
        setConsent(false);
      }}
    />
  );
  const planning = (
    <StyleField
      label="行程想定多细？"
      value={form.planningStyle}
      onChange={(v) => {
        update("planningStyle", v);
        setConsent(false);
      }}
      disabled={busy || loading}
    />
  );
  useEffect(() => {
    if (!PLACES.some((place) => place.city === form.destinationCity)) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void fetch(`/api/destinations/visuals?city=${encodeURIComponent(form.destinationCity)}`, {
        signal: controller.signal,
      }).catch(() => undefined);
    }, 800);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [form.destinationCity]);
  return (
    <StepTransition step={step} className={`${styles.stack} ${styles.wizardStack}`}>
      {step === 0 ? (
        <>
          <div className={ui.intro}>
            <h1>去哪里，待多久？</h1>
            <button
              type="button"
              className={styles.textButton}
              onClick={() =>
                onAsk(
                  "想安排一段新旅程，" +
                    (form.originCity ? "从" + form.originCity + "出发，" : "") +
                    (form.destinationCity ? "去" + form.destinationCity + "，" : "") +
                    (form.departureDate ? form.departureDate + "出发，" : "") +
                    "请一次问我一件事。",
                )
              }
            >
              跟助手聊 <Icon name="arrow" size={15} />
            </button>
          </div>
          <div className={styles.bookingGrid}>
            <section className={`${styles.card} ${styles.routeCard}`}>
              <div className={styles.routeRow}>
                <button
                  type="button"
                  className={styles.citySummary}
                  onClick={() => setCityPicker("origin")}
                  aria-haspopup="dialog"
                  aria-label={`选择出发地，当前${form.originCity || "未选择"}`}
                >
                  <small>出发地</small>
                  <strong>{form.originCity || "选择城市"}</strong>
                  <span>
                    {PLACES.find((entry) => entry.city === form.originCity)?.country || "从哪里出发"}
                  </span>
                </button>
                <button
                  type="button"
                  className={styles.swapButton}
                  disabled={!form.originCity && !form.destinationCity}
                  aria-label="互换出发地和目的地"
                  onClick={() => {
                    setForm((current) => ({
                      ...current,
                      originCity: current.destinationCity,
                      destinationCity: current.originCity,
                      departureTimezone: current.destinationTimezone,
                      destinationTimezone: current.departureTimezone,
                    }));
                    setConsent(false);
                  }}
                >
                  <Icon name="sync" size={19} />
                </button>
                <button
                  type="button"
                  className={styles.citySummary}
                  onClick={() => setCityPicker("destination")}
                  aria-haspopup="dialog"
                  aria-label={`选择目的地，当前${form.destinationCity || "未选择"}`}
                >
                  <small>目的地</small>
                  <strong>{form.destinationCity || "选择城市"}</strong>
                  <span>
                    {PLACES.find((entry) => entry.city === form.destinationCity)?.country || "想去哪里"}
                  </span>
                </button>
              </div>
              <div className={styles.divider} />
              <DateRangePicker
                start={form.departureDate}
                end={form.returnDate}
                today={today}
                onChange={(next) => {
                  setForm((current) => ({
                    ...current,
                    departureDate: next.start,
                    returnDate: next.end,
                    companion: {
                      ...current.companion,
                      arrival:
                        current.companion?.arrival &&
                        (current.companion.arrival.date < next.start ||
                          (next.end && current.companion.arrival.date > next.end))
                          ? { ...current.companion.arrival, date: next.start }
                          : current.companion?.arrival,
                    },
                  }));
                  setConsent(false);
                }}
              />
              <p className={styles.note}>目的地当地日期 · 最多 {MAX_TRIP_DAYS} 天</p>
              <ArrivalField
                form={form}
                onChange={(v) => {
                  update("companion", v);
                  setConsent(false);
                }}
              />
            </section>
            <aside className={`${styles.card} ${styles.routeOverview}`}>
              <div className={styles.sectionHead}>
                <span>
                  <Icon name="leaf" size={18} />
                  <strong>这次的旅行方向</strong>
                </span>
              </div>
              <h3>{INTENTS.find((item) => item.value === intention)?.name || "跟随自己的节奏"}</h3>
              <p>{INTENTS.find((item) => item.value === intention)?.detail}</p>
              <div className={styles.inset}>
                <Icon name="shield" size={16} />
                <p>先确认地点和日期，下一步再设置活动密度、固定安排和当地体验。</p>
              </div>
              <button
                className={styles.textButton}
                onClick={() => {
                  setStep(1);
                  selectPage("pace");
                }}
              >
                修改旅行意图 <Icon name="edit" size={14} />
              </button>
            </aside>
          </div>
        </>
      ) : null}
      {step === 1 && (
        <>
          <SwipeDeck
            label="旅行设置"
            active={scheduleOpen ? "reservations" : page}
            onChange={selectPage}
            disabled={busy || loading}
            pages={[
              {
                id: "pace",
                name: "节奏",
                tab: "节奏",
                content: (
                  <div className={ui.pane} data-page="pace">
                    <section className={ui.intent}>
                      <h3>这趟想怎么过？{preferencesReady && <small>已带入常用偏好</small>}</h3>
                      <div role="group" aria-label="想要的旅行体验" className={ui.intents}>
                        {INTENTS.map((item) => (
                          <button
                            type="button"
                            key={item.value}
                            title={item.subtitle}
                            aria-pressed={intention === item.value}
                            disabled={busy || loading}
                            onClick={() => {
                              setIntention(item.value);
                              setConsent(false);
                            }}
                          >
                            <Icon name={item.icon} size={17} />
                            <strong>{item.name}</strong>
                          </button>
                        ))}
                      </div>
                    </section>
                    <section className={ui.mood}>
                      <h3>
                        现在的感受 <small>选填</small>
                      </h3>
                      <FatigueCheckIn
                        inline
                        value={fatigue}
                        disabled={busy || loading}
                        onChange={(value) => {
                          setFatigue(value === fatigue ? "" : value);
                          setConsent(false);
                        }}
                      />
                    </section>
                    <PaceMatrix
                      value={form.paceLevel}
                      disabled={loading || busy}
                      onChange={(level) => {
                        update("paceLevel", level);
                        setConsent(false);
                      }}
                    />
                    <div className={ui.panel}>{planning}</div>
                  </div>
                ),
              },
              {
                id: "preferences",
                name: "偏好",
                tab: "偏好",
                content: (
                  <div className={ui.pane} data-page="preferences">
                    {companion}
                    <div className={ui.group}>
                      <button
                        type="button"
                        disabled={loading || busy}
                        onClick={() => setExtra("压力与其他感受")}
                        aria-haspopup="dialog"
                      >
                        <Icon name="pulse" size={16} />
                        压力与其他感受<small>{stress || bodyFeedback ? "已填写" : "选填"}</small>
                        <ChevronRight size={15} />
                      </button>
                      <button
                        type="button"
                        disabled={loading || busy}
                        onClick={() => setExtra("旅途守护")}
                        aria-haspopup="dialog"
                      >
                        <Icon name="shield" size={16} />
                        旅途守护
                        <small>
                          {"已开启 " + Object.values(form.guardrails).filter(Boolean).length + " 项"}
                        </small>
                        <ChevronRight size={15} />
                      </button>
                      <button
                        type="button"
                        disabled={loading || busy}
                        onClick={() => setExtra("身体记录与旅行记忆")}
                        aria-haspopup="dialog"
                      >
                        <Icon name="heart" size={16} />
                        身体记录与旅行记忆<small>{healthStatus}</small>
                        <ChevronRight size={15} />
                      </button>
                      <button
                        type="button"
                        disabled={loading || busy}
                        onClick={() => setExtra("当地体验与饮食")}
                        aria-haspopup="dialog"
                      >
                        <Icon name="food" size={16} />
                        当地体验与饮食<small>{"已选 " + form.requestedServices.length + " 项"}</small>
                        <ChevronRight size={15} />
                      </button>
                    </div>
                  </div>
                ),
              },
              {
                id: "reservations",
                name: "预约",
                tab: <span>预约{form.itineraryText.trim() ? " · 已填" : ""}</span>,
                content: (
                  <div className={ui.pane}>
                    <div className={ui.panel}>
                      <ReservationEditor
                        value={form.itineraryText}
                        tripStart={reservationRange.start}
                        tripEnd={form.returnDate ? reservationRange.end : ""}
                        disabled={loading || busy}
                        onChange={(next) => {
                          update("itineraryText", next);
                          setConsent(false);
                          setError("");
                        }}
                      />
                    </div>
                  </div>
                ),
              },
            ]}
          />
          {extra && (
            <AppSheet
              title={extra}
              busy={loading || busy}
              onClose={closeExtra}
              footer={
                <button type="button" className={styles.primaryButton} onClick={closeExtra}>
                  完成
                </button>
              }
            >
              <div className={styles.stack}>
                {extra === "压力与其他感受" && (
                  <>
                    <div className={styles.ratingColumns}>
                      <QuickRating
                        label="压力自评"
                        value={stress}
                        onChange={(next) => {
                          setStress(next);
                          setConsent(false);
                        }}
                        lowLabel="很低"
                        highLabel="很高"
                        disabled={loading || busy}
                      />
                    </div>
                    <PhraseInput
                      label="身体感受或活动偏好"
                      value={bodyFeedback}
                      onChange={(next) => {
                        setBodyFeedback(next);
                        setConsent(false);
                      }}
                      phrases={["减少步行", "下午坐下来休息", "晚上早点回住宿"]}
                      maxLength={80}
                      rows={2}
                      placeholder="补充你的感受或想参加的活动"
                      disabled={loading || busy}
                    />
                  </>
                )}
                {extra === "旅途守护" && (
                  <>
                    <GuardrailToggles
                      value={form.guardrails}
                      disabled={loading || busy}
                      onChange={(next) => {
                        update("guardrails", next);
                        setConsent(false);
                      }}
                    />
                  </>
                )}
                {extra === "身体记录与旅行记忆" && (
                  <>
                    {" "}
                    <div className={styles.inset}>
                      <Icon name="pulse" />
                      <div>
                        <strong>WHOOP</strong>
                        <p>
                          {!whoopAllowed
                            ? "档案里已关闭规划使用 WHOOP。"
                            : whoopConnected
                              ? health
                                ? `最近记录：恢复 ${number(health.recoveryScore)}% · 睡眠 ${sleepDuration(health.sleepMinutes)}`
                                : healthLoading
                                  ? "授权已保存，正在读取记录。"
                                  : healthError || "近期暂无可用记录。"
                              : "连接后可结合近期恢复、睡眠与活动记录。"}
                        </p>
                      </div>
                    </div>
                    {!whoopAllowed ? null : whoopConnected ? (
                      <label className={styles.checkLabel}>
                        <ToggleSwitch
                          label="本次规划使用 WHOOP"
                          checked={includeWhoop}
                          onChange={(enabled) => {
                            setIncludeWhoop(enabled);
                            setConsent(false);
                          }}
                        />
                        <span>本次规划使用 WHOOP 近期记录</span>
                      </label>
                    ) : whoopConfigured ? (
                      <a className={styles.secondaryButton} href="/api/whoop/connect">
                        连接 WHOOP ↗
                      </a>
                    ) : (
                      <p className={styles.note}>目前可使用主观自评与旅行偏好继续规划。</p>
                    )}
                    {memoryText ? (
                      <label className={styles.checkLabel}>
                        <ToggleSwitch
                          label="使用旅行记忆"
                          checked={includeMemory}
                          onChange={(enabled) => {
                            setIncludeMemory(enabled);
                            setConsent(false);
                          }}
                        />
                        <span>使用我的旅行偏好与旅程记忆</span>
                      </label>
                    ) : null}
                  </>
                )}
                {extra === "当地体验与饮食" && (
                  <>
                    {" "}
                    <div className={styles.serviceGrid}>
                      {SERVICES.map(([value, label]) => (
                        <label className={styles.serviceOption} key={value}>
                          <input
                            type="checkbox"
                            checked={form.requestedServices.includes(value)}
                            onChange={() => {
                              update("requestedServices", toggle(form.requestedServices, value));
                              setConsent(false);
                            }}
                          />
                          {label}
                        </label>
                      ))}
                    </div>
                    <PhraseInput
                      label="饮食喜好或限制"
                      value={form.foodPreferences}
                      onChange={(next) => {
                        update("foodPreferences", next);
                        setConsent(false);
                      }}
                      phrases={["少辣", "清淡", "素食", "不吃海鲜"]}
                      maxLength={500}
                      rows={2}
                      placeholder="补充口味、忌口或过敏信息"
                      disabled={loading || busy}
                    />
                  </>
                )}
              </div>
            </AppSheet>
          )}
          <StatusNotice text={serviceReady===false?"规划暂不可用，仍可编辑和保存草稿":undefined} kind="info"/>
        </>
      )}
      {step >= 2 ? (
        plan && journey?.planCurrent ? (
          <DayReview
            plan={plan}
            startDate={form.departureDate || "行程"}
            destination={form.destinationCity}
            travelHours={plan.timezone.travelHours}
            arrival={form.companion?.arrival}
            busy={loading || busy}
            onEditPace={() => {
              setStep(1);
              setError("");
            }}
            onSelectDay={setDayDetail}
            onSelectActivity={setActivity}
            onEditActivities={journey?.status !== "completed" ? () => openPlanEditor() : undefined}
            onShare={() => setShareOpen(true)}
            launchLabel={planner.machine.can.canStart ? "确认并开始旅程" : "返回今日行程"}
            onLaunch={() => {
              if (planner.machine.can.canStart) void transition("active");
              else navigate("today");
            }}
          />
        ) : form.originCity && form.destinationCity && form.departureDate ? (
          <section className={styles.card}>
            {plan ? (
              <p className={styles.note}>资料已更新；上一次行程仅作参考，请确认本次资料并生成新的行程。</p>
            ) : null}
            {renderConsent()}
          </section>
        ) : (
          <div className={styles.stack}>
            <div className={styles.pageIntro}>
              <h1>还差一点点。</h1>
              <p>先补全目的地与日期，然后确认本次使用的资料，就能生成行程。</p>
            </div>
            <button className={styles.primaryButton} onClick={() => setStep(0)}>
              <Icon name="arrow" />
              回到上一步补全
            </button>
          </div>
        )
      ) : null}
    </StepTransition>
  );
}
