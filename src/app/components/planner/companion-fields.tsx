"use client";
import { useState } from "react";
import { AppSheet } from "../ui/app-sheet";
import { SwipeDeck } from "../ui/swipe-deck";
import { StatusNotice } from "../ui/notices";
import {
  CalendarDays,
  ChevronRight,
  Plus,
  X,
  Clock3,
  Footprints,
  Bell,
  Heart,
  AudioLines,
} from "lucide-react";
import {
  MODES,
  MODE_KEYS,
  STYLES,
  STYLE_KEYS,
  PRIORITIES,
  SENSE_GROUPS,
  TRAIT_KEYS,
  TRAITS,
  guidance,
  type Companion,
  type PlanningStyle,
  type Priority,
} from "@/lib/companion";
import { STANCES, STANCE_LABELS } from "@/lib/adjust/types";
import { resolveTripTiming } from "@/lib/trip-timing";
import type { TripForm } from "./use-planner-inputs";
import css from "./companion.module.css";

type Options<T> = { value: T; onChange: (next: T) => void; disabled?: boolean };
function toggle<T>(values: readonly T[] = [], entry: T) {
  return values.includes(entry) ? values.filter((v) => v !== entry) : [...values, entry];
}
export function Choices<T extends string>({
  items,
  labels,
  label,
  value,
  onChange,
  disabled,
}: Options<T> & { items: readonly T[]; labels: Record<T, string>; label: string }) {
  return (
    <div role="group" aria-label={label} className={css.segment}>
      {items.map((v) => (
        <button
          type="button"
          key={v}
          disabled={disabled}
          aria-pressed={v === value}
          onClick={() => onChange(v)}
        >
          {labels[v]}
        </button>
      ))}
    </div>
  );
}
export function StyleField({
  value,
  onChange,
  disabled,
  label = "想提前定到哪一步？",
}: Options<PlanningStyle> & { label?: string }) {
  return (
    <div className={css.field}>
      <strong>{label}</strong>
      <Choices
        label={label}
        items={STYLE_KEYS}
        labels={{
          structured: STYLES.structured.name,
          outline: STYLES.outline.name,
          flexible: STYLES.flexible.name,
        }}
        value={value}
        onChange={onChange}
        disabled={disabled}
      />
      <p className={css.hint} aria-live="polite">
        {STYLES[value]?.note}
      </p>
    </div>
  );
}
export function SensoryField({ value, onChange, disabled }: Options<string[]>) {
  return (
    <div className={css.stack}>
      {SENSE_GROUPS.map(([title, ...options]) => (
        <div key={title} className={css.field}>
          <strong>{title}</strong>
          <div role="group" aria-label={title} className={css.chips}>
            {options.map((name) => (
              <button
                type="button"
                disabled={disabled}
                key={name}
                aria-pressed={value.includes(name)}
                onClick={() => onChange(toggle(value, name))}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
      ))}
      <p className={css.hint}>用于筛选，现场环境和座位需再确认。</p>
    </div>
  );
}
export function ArrivalField({
  form,
  onChange,
}: {
  form: TripForm;
  onChange: Options<Companion>["onChange"];
}) {
  const [open, setOpen] = useState(false);
  const [a, setArrival] = useState(form.companion?.arrival);
  const data = form.companion ?? {},
    recorded = data.arrival;
  function change(arrival?: Companion["arrival"]) {
    setArrival(arrival);
  }
  let preview = "";
  if (form.departureDate && form.destinationTimezone) {
    try {
      preview = resolveTripTiming({
        trip: { ...form, companion: { ...data, arrival: a } },
      }).arrivalLocal.replace("T", " ");
    } catch (error) {
      preview = error instanceof Error ? error.message : "请检查日期和抵达时间。";
    }
  }
  return (
    <>
      <button
        type="button"
        className={css.arrival}
        aria-haspopup="dialog"
        onClick={() => {
          setArrival(recorded);
          setOpen(true);
        }}
      >
        <Clock3 size={17} />
        抵达与取行李 <small>{recorded ? recorded.time + " · 预留 " + recorded.buffer + " 分" : "选填"}</small>
        <ChevronRight size={16} />
      </button>
      {open && (
        <AppSheet
          title="抵达与取行李"
          onClose={() => setOpen(false)}
          footer={
            <button
              type="button"
              className={css.primary + " " + css.apply}
              onClick={() => {
                onChange({ ...data, arrival: a });
                setOpen(false);
              }}
            >
              完成
            </button>
          }
        >
          <div className={css.stack}>
            {!a ? (
              <>
                <p className={css.hint}>
                  没定车次也可以先规划。暂按出发地 09:00 出发、目的地 15:00 起安排，跨时区会顺延。
                </p>
                <button
                  type="button"
                  className={css.secondary}
                  disabled={!form.departureDate}
                  onClick={() =>
                    change({
                      date: form.departureDate,
                      time: "15:00",
                      buffer: data.traits?.includes("luggage") ? 60 : 30,
                    })
                  }
                >
                  {form.departureDate ? "填实际抵达时间" : "先选择出发日期"}
                </button>
              </>
            ) : (
              <>
                <div className={css.pair}>
                  <label>
                    当地抵达日
                    <input
                      type="date"
                      min={form.departureDate}
                      max={form.returnDate || undefined}
                      value={a.date}
                      onChange={(e) => e.target.value && change({ ...a, date: e.target.value })}
                    />
                  </label>
                  <label>
                    抵达时刻
                    <input
                      type="time"
                      value={a.time}
                      onChange={(e) => e.target.value && change({ ...a, time: e.target.value })}
                    />
                  </label>
                </div>
                <label>
                  航班或车次（可选）
                  <input
                    maxLength={48}
                    placeholder="仅做行程备注"
                    value={a.service ?? ""}
                    onChange={(e) =>
                      change({ ...a, service: e.target.value.replace(/[|]/g, "").trimStart() || undefined })
                    }
                  />
                </label>
                <label>
                  取行李、出站与安顿
                  <select value={a.buffer} onChange={(e) => change({ ...a, buffer: Number(e.target.value) })}>
                    {[...new Set([0, 15, 30, 45, 60, 90, 120, 180, 240, a.buffer])].map((v) => (
                      <option key={v} value={v}>
                        {v ? "留 " + v + " 分钟" : "不额外留时间"}
                      </option>
                    ))}
                  </select>
                </label>
                <button className={css.link} type="button" onClick={() => change()}>
                  改用暂估时间
                </button>
              </>
            )}
            {preview && (
              <p aria-live="polite" className={css.note}>
                {preview.length === 16 ? "首站最早安排在 " + preview : preview}
              </p>
            )}
          </div>
        </AppSheet>
      )}
    </>
  );
}

export function TravelField({ value, onChange, disabled }: Options<Companion>) {
  return (
    <div className={css.stack}>
      <div className={css.field}>
        <strong>可以接受的方式</strong>
        <div className={css.chips} role="group" aria-label="可以接受的交通方式">
          {MODE_KEYS.map((mode) => (
            <button
              type="button"
              key={mode}
              disabled={disabled}
              aria-pressed={!value.avoid?.includes(mode)}
              onClick={() => onChange({ ...value, avoid: toggle(value.avoid, mode) })}
            >
              {MODES[mode]}
            </button>
          ))}
        </div>
        <p className={css.hint}>
          {value.avoid?.length === 3
            ? "已排除全部方式，这次由你自己安排交通。"
            : "仅推荐选中的方式，公交和打车也可能要步行。"}
        </p>
      </div>
      <div className={css.field}>
        <strong>路上要多照顾什么？</strong>
        <div className={css.chips} role="group" aria-label="出行照顾">
          {TRAIT_KEYS.map((t) => (
            <button
              type="button"
              disabled={disabled}
              key={t}
              aria-pressed={value.traits?.includes(t) ?? false}
              onClick={() => onChange({ ...value, traits: toggle(value.traits, t) })}
            >
              {TRAITS[t]}
            </button>
          ))}
        </div>
      </div>
      <label>
        每段最多愿意走多远？
        <select
          disabled={disabled}
          value={value.maxWalk ?? ""}
          onChange={(e) => onChange({ ...value, maxWalk: Number(e.target.value) || undefined })}
        >
          <option value="">不设硬上限</option>
          {[
            ...new Set([
              100,
              200,
              300,
              500,
              800,
              1000,
              1500,
              2000,
              ...(value.maxWalk ? [value.maxWalk] : []),
            ]),
          ].map((m) => (
            <option value={m} key={m}>
              {m} 米，含接驳
            </option>
          ))}
        </select>
      </label>
      <div className={css.field}>
        <strong>交通预算</strong>
        <Choices
          label="交通预算"
          disabled={disabled}
          items={STANCES}
          labels={{ ...STANCE_LABELS, treat: "舒适优先" }}
          value={value.budget ?? "balanced"}
          onChange={(budget) => onChange({ ...value, budget })}
        />
      </div>
    </div>
  );
}
export function ReminderField({ value, onChange, disabled }: Options<Companion>) {
  return (
    <div className={css.stack}>
      <Choices
        label="主动提醒"
        items={["all", "essential", "off"] as const}
        labels={{ all: "多照顾我", essential: "只提醒要事", off: "不用提醒" }}
        disabled={disabled}
        value={value.reminders ?? "essential"}
        onChange={(reminders) => onChange({ ...value, reminders })}
      />
      {value.reminders !== "off" && (
        <>
          <div className={css.pair}>
            <label>
              免打扰开始
              <input
                type="time"
                value={value.quietFrom ?? "22:00"}
                disabled={disabled}
                onChange={(e) => onChange({ ...value, quietFrom: e.target.value || undefined })}
              />
            </label>
            <label>
              结束
              <input
                type="time"
                value={value.quietTo ?? "08:00"}
                disabled={disabled}
                onChange={(e) => onChange({ ...value, quietTo: e.target.value || undefined })}
              />
            </label>
          </div>
          <p className={css.hint}>
            按目的地时间，只在打开今天页时提示。要事包括出发和预约。选「多照顾我」也会看到休息和探索建议。
          </p>
        </>
      )}
    </div>
  );
}
export function WishField({ value, onChange, disabled }: Options<Companion>) {
  const wishes = value.wishes ?? [];
  const [text, setText] = useState(""),
    [priority, setPriority] = useState<Priority>("like");
  const name = text.trim().replace(/[|｜]/g, "");
  const duplicate = wishes.some((w) => w.name === name);
  function add() {
    if (!name || duplicate || wishes.length >= 12) return;
    onChange({ ...value, wishes: [...wishes, { name, priority }] });
    setText("");
  }
  return (
    <div className={css.stack}>
      {wishes.map((wish, index) => (
        <div className={css.row} key={wish.name + index}>
          <strong>{wish.name}</strong>
          <select
            aria-label={wish.name + " 优先级"}
            value={wish.priority}
            onChange={(e) =>
              onChange({
                ...value,
                wishes: wishes.map((w, i) =>
                  i === index ? { ...w, priority: e.target.value as Priority } : w,
                ),
              })
            }
          >
            {Object.entries(PRIORITIES).map(([k, v]) => (
              <option value={k} key={k}>
                {v}
              </option>
            ))}
          </select>
          <button
            type="button"
            aria-label={"移除" + wish.name}
            onClick={() => onChange({ ...value, wishes: wishes.filter((_, i) => i !== index) })}
          >
            <X size={16} />
          </button>
        </div>
      ))}
      {wishes.length < 12 && (
        <>
          <label>
            还没订好，也可以先记下来
            <input
              value={text}
              placeholder="比如，西湖边看日落"
              maxLength={80}
              disabled={disabled}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  add();
                }
              }}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          <Choices
            items={["must", "like", "maybe"] as const}
            value={priority}
            labels={PRIORITIES}
            label="心愿优先级"
            onChange={setPriority}
          />
          <button
            className={css.secondary}
            type="button"
            disabled={!name || duplicate || disabled}
            onClick={add}
          >
            <Plus size={17} />
            {duplicate ? "已记在心愿里" : "加入心愿"}
          </button>
        </>
      )}
      <p className={css.hint}>有固定场次或预约，请另外填写时间。生成后也能把具体一站标为必去。</p>
    </div>
  );
}

const sections = [
  { id: "wishes", name: "心愿", title: "想去的地方", icon: Heart },
  { id: "travel", name: "出行", title: "走路与交通", icon: Footprints },
  { id: "senses", name: "感官", title: "感官偏好", icon: AudioLines },
  { id: "reminders", name: "提醒", title: "助手提醒", icon: Bell },
] as const;

export function PreferenceEditor({
  initial,
  defaultSenses,
  section,
  day,
  withWishes = true,
  busy,
  disabled,
  error,
  onSave,
  onClose,
}: {
  initial: Companion;
  defaultSenses: string[];
  section: string;
  day?: { date: string; style: PlanningStyle };
  withWishes?: boolean;
  busy?: boolean;
  disabled?: boolean;
  error?: string;
  onSave: (next: Companion, senses: string[]) => void;
  onClose: () => void;
}) {
  const [value, onChange] = useState(initial);
  const [senses, onSenses] = useState(defaultSenses);
  const [active, setActive] = useState(section);
  const shared = { value, onChange, disabled: busy || disabled };
  const pages = sections
    .filter((x) => x.id !== "wishes" || withWishes)
    .map(({ id, name, icon: Icon }) => ({
      id: id as string,
      name: name as string,
      tab: (
        <>
          <Icon size={16} />
          {name}
        </>
      ),
      content: (
        <div className={css.pane}>
          {day && <div className={css.scope}>整段旅程</div>}
          {id === "wishes" ? (
            <WishField {...shared} />
          ) : id === "travel" ? (
            <TravelField {...shared} />
          ) : id === "senses" ? (
            <SensoryField value={senses} onChange={onSenses} disabled={shared.disabled} />
          ) : (
            <ReminderField {...shared} />
          )}
        </div>
      ),
    }));
  if (day)
    pages.unshift({
      id: "style",
      name: "安排",
      tab: (
        <>
          <CalendarDays size={16} />
          安排
        </>
      ),
      content: (
        <div className={css.pane}>
          <StyleField
            value={value.days?.[day.date] ?? day.style}
            label={day.date + " · 只改这一天"}
            disabled={shared.disabled}
            onChange={(style) => onChange({ ...value, days: { ...value.days, [day.date]: style } })}
          />
          <p className={css.hint}>原来的时间和预约都会保留。</p>
        </div>
      ),
    });
  return (
    <AppSheet
      title="旅行偏好"
      onClose={onClose}
      busy={busy}
      footer={
        <button
          type="button"
          className={css.primary + " " + css.apply}
          disabled={shared.disabled}
          onClick={() => onSave(value, senses)}
        >
          {busy ? "正在保存…" : day ? "保存旅行偏好" : "完成"}
        </button>
      }
    >
      <StatusNotice kind="error" text={error} />
      <SwipeDeck label="旅行偏好" active={active} onChange={setActive} pages={pages} disabled={busy} />
    </AppSheet>
  );
}

export function CompanionFields({
  value,
  onChange,
  disabled,
  senses,
  onSenses,
  withWishes = true,
}: Options<Companion> & { senses: string[]; onSenses: (next: string[]) => void; withWishes?: boolean }) {
  const [section, setSection] = useState("");
  const count = guidance({ ...value, wishes: [] }).length;
  const subtitle = {
    wishes: value.wishes?.length ? value.wishes.length + " 个心愿" : "添加心愿",
    travel: value.maxWalk ? "每段 ≤ " + value.maxWalk + " 米" : count ? count + " 项偏好" : "按需比较",
    senses: senses.length ? senses.slice(0, 2).join(" · ") : "声音、光线、气味",
    reminders: value.reminders === "all" ? "多照顾我" : value.reminders === "off" ? "不用提醒" : "只提醒要事",
  };
  return (
    <div className={css.options}>
      {sections
        .filter((x) => x.id !== "wishes" || withWishes)
        .map(({ id, title, icon: Icon }) => (
          <button
            type="button"
            disabled={disabled}
            key={id}
            onClick={() => setSection(id)}
            aria-haspopup="dialog"
          >
            <Icon size={17} />
            <strong>{title}</strong>
            <ChevronRight size={14} />
            <small>{subtitle[id]}</small>
          </button>
        ))}
      {section && (
        <PreferenceEditor
          initial={value}
          defaultSenses={senses}
          section={section}
          withWishes={withWishes}
          disabled={disabled}
          onClose={() => setSection("")}
          onSave={(next, selected) => {
            if (next !== value) onChange(next);
            if (selected !== senses) onSenses(selected);
            setSection("");
          }}
        />
      )}
    </div>
  );
}
export function TravelRecap({
  form,
  clock,
  senses,
  rowClass = css.recapRow,
}: {
  form: TripForm;
  senses?: string[];
  rowClass?: string;
  clock?: { date: string; time: string };
}) {
  const settings = form.companion;
  const arrival = settings?.arrival;
  const row = (label: string, value: string) =>
    value ? (
      <div className={rowClass}>
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
    ) : null;
  const transport = [
    ...(settings?.avoid ?? []).map((mode) => "不选" + MODES[mode]),
    ...(settings?.traits ?? []).map((trait) => TRAITS[trait]),
    settings?.maxWalk ? "每段步行不超过 " + settings.maxWalk + " 米" : "",
    settings?.budget === "save" ? "优先省钱" : settings?.budget === "treat" ? "舒适优先" : "",
  ].filter(Boolean);
  let first = "";
  let underway = false;
  try {
    const start = resolveTripTiming({ trip: form }).arrivalLocal;
    underway = !!clock && start <= clock.date + "T" + clock.time;
    first = start.replace("T", " ") + "（当地时间）";
  } catch {
    first = "请再核对抵达日和返程日";
  }
  const customDays = Object.entries(settings?.days ?? {})
    .filter(([date]) => !clock || date >= clock.date)
    .sort(([a], [b]) => a.localeCompare(b));
  return (
    <>
      {!underway &&
        row(
          "抵达",
          arrival
            ? [arrival.service, arrival.date, arrival.time, "预留 " + arrival.buffer + " 分钟"]
                .filter(Boolean)
                .join(" ")
            : "暂估，未指定抵达时间",
        )}
      {underway && clock
        ? row(
            "当地时间",
            clock.date.slice(5).replace("-", "/") + " " + clock.time + " · 保留已开始和已完成的安排",
          )
        : row("最早开始", first)}
      {row(
        "节奏",
        STYLES[form.planningStyle].name +
          " · " +
          { gentle: "轻松为主", balanced: "均衡", active: "充分探索" }[form.paceLevel],
      )}
      {customDays.length > 0 &&
        row(
          "单日安排",
          customDays
            .map(([date, style]) => date.slice(5).replace("-", "/") + " " + STYLES[style].name)
            .join(" · "),
        )}
      {row("交通", transport.join(" · ") || "按每段路比较")}
      {row(
        "心愿",
        (settings?.wishes ?? []).map((w) => PRIORITIES[w.priority] + "「" + w.name + "」").join("、"),
      )}
      {senses?.length ? row("感官偏好", senses.join(" · ")) : null}
    </>
  );
}
