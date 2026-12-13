import ui from "../setup.module.css";
import type { PaceLevel } from "@/lib/journey-types";

/**
 * Daily effort, chosen on a scale the traveller recognises rather than a
 * personality label.
 *
 * The numbers are planning *targets*, not measured or predicted physiology: they
 * tell the composer how dense a day may get. Nothing here reads or predicts a
 * recovery score.
 */

export const PACE_LEVELS: ReadonlyArray<{
  value: PaceLevel;
  name: string;
  summary: string;
  /** Steps per day the composer aims for. Advisory, never enforced. */
  stepsPerDay: number;
  dayShape: string;
  hint: string;
}> = [
  {
    value: "gentle",
    name: "轻松为主",
    summary: "少走路，多坐下",
    stepsPerDay: 4000,
    dayShape: "每天 2–3 项，步行集中在短距离",
    hint: "抵达第一天和时差明显的日子尤其适合",
  },
  {
    value: "balanced",
    name: "均衡",
    summary: "有安排，也有留白",
    stepsPerDay: 6500,
    dayShape: "每天 3–5 项，移动与休息交替",
    hint: "多数行程的起点，之后随时可以调整",
  },
  {
    value: "active",
    name: "充分探索",
    summary: "走得多，看得多",
    stepsPerDay: 9000,
    dayShape: "每天 4–6 项，步行距离较长",
    hint: "适合已经适应时差、想多走一点的时候",
  },
];

export function PaceMatrix({
  value,
  onChange,
  disabled,
}: {
  value: PaceLevel;
  onChange: (level: PaceLevel) => void;
  disabled?: boolean;
}) {
  const current = PACE_LEVELS.find((item) => item.value === value) ?? PACE_LEVELS[1];
  return (
    <section className={ui.pace}>
      <h3>每天的活动量</h3>
      <div role="group" aria-label="每日活动密度">
        {PACE_LEVELS.map((level, index) => (
          <button
            key={level.value}
            type="button"
            aria-pressed={level.value === value}
            disabled={disabled}
            onClick={() => onChange(level.value)}
          >
            <span aria-hidden className={ui.bars}>
              {[0, 1, 2].map((bar) => (
                <i key={bar} data-on={index >= bar} />
              ))}
            </span>
            <strong>{level.name}</strong>
            <small>约 {level.stepsPerDay.toLocaleString("zh-CN")} 步</small>
          </button>
        ))}
      </div>
      <p aria-live="polite">{current.dayShape}</p>
    </section>
  );
}
