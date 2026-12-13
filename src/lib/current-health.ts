/** Product freshness window, not a health assessment. Use the observation, never the sync time. */
const WINDOW_MS = 36 * 60 * 60 * 1000;
export function currentReading(stamp: unknown, now: number) {
  if (typeof stamp !== "string") return false;
  const age = now - Date.parse(stamp);
  return age >= 0 && age <= WINDOW_MS;
}
function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
/** Keep only scored recent fields used by the tool-free pacing stage. */
export function freshHealthMetrics(raw: unknown, now = Date.now()) {
  const data = object(raw);
  const output: Record<string, unknown[]> = {};
  for (const [name, keys] of Object.entries({
    cycles: ["strain"],
    recoveries: ["recovery_score", "hrv_rmssd_milli", "resting_heart_rate"],
    sleeps: ["sleep_performance_percentage", "sleep_efficiency_percentage"],
  })) {
    const records = data[name];
    if (!Array.isArray(records)) continue;
    for (const item of records) {
      const row = object(item);
      if (row.score_state != null && row.score_state !== "SCORED") continue;
      const measuredAt = name === "recoveries" ? row.created_at : (row.end ?? row.start);
      if (!currentReading(measuredAt, now)) continue;
      const score = object(row.score);
      const safe = Object.fromEntries(
        keys.filter((key) => Number.isFinite(score[key])).map((key) => [key, score[key]]),
      );
      if (name === "sleeps") {
        const stages = object(score.stage_summary);
        const parts = [
          "total_light_sleep_time_milli",
          "total_slow_wave_sleep_time_milli",
          "total_rem_sleep_time_milli",
        ].map((k) => stages[k]);
        if (parts.every((value) => typeof value === "number" && Number.isFinite(value) && value >= 0)) {
          safe.sleep_minutes = Math.round((parts as number[]).reduce((a, b) => a + b, 0) / 60000);
        }
      }
      if (!Object.keys(safe).length) continue;
      (output[name] ??= []).push({ measured_at: measuredAt, score: safe });
    }
  }
  return Object.keys(output).length ? output : undefined;
}
