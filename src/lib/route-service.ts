import { createHash, randomUUID } from "node:crypto";
import { getDatabase } from "@/lib/database";
import { getBailianConfig } from "@/lib/bailian";
import { createAgentProvider } from "@/lib/planning/providers/bailian-agent";
import {
  checkJourneyForGeneration,
  isRecord,
  onlyKeys,
  JourneyError,
  updateJourneyItinerary,
} from "@/lib/journeys";
import { resolveTripTiming } from "./trip-timing";
import { previousStop, stationaryPause, transferWindow, routeChoices, travelRules } from "./route-options";
import { issueRoute, openRoute, type RouteReceipt } from "./route-receipt";
import type { Journey } from "./journey-types";
import type { TripInput } from "./planner-input";
import { destinationClock } from "./adjust/request";
import { activityIsProtected } from "./adjust/protection";
import { MODE_KEYS, type TransportMode } from "./companion";
import { mobilityLegs } from "./planning/mobility";
import type { StageContext } from "./planning/contract";

function invalid(message = "请重新选择行程中的一段路线。"): never {
  throw new JourneyError(400, "INVALID_ROUTE", message);
}
function unavailable(message: string): never {
  throw new JourneyError(422, "ROUTE_UNAVAILABLE", message);
}
function leg(journey: Journey, target: unknown) {
  if (!journey.plan || !journey.planCurrent) invalid("请先使用最新行程。");
  const items = journey.plan.plan.itinerary;
  const to = items.find((item) => item.id === target);
  if (!to?.id || !to.date || stationaryPause(to) || to.progress?.state === "skipped") invalid();
  const from = previousStop(items, to);
  return { from, to };
}
export async function lookupRoute(
  account: string,
  journey: Journey,
  activityId: unknown,
  start: unknown,
  signal: AbortSignal,
  end?: unknown,
) {
  const { from, to } = leg(journey, activityId);
  for (const value of [start, end])
    if (
      value !== undefined &&
      (typeof value !== "string" || !value.trim() || value.length > 80 || /[\r\n|<>]|1[3-9]\d{9}/.test(value))
    )
      invalid("请填写公开地标名，避免填写住址和电话。");
  const destination = typeof end === "string" ? end.trim() : to.name;
  const name = typeof start === "string" ? start.trim() : from?.name;
  if (!name) invalid("这一站前没有地点，请先填一个公开地标作为起点。");
  const city = journey.draft.trip?.destinationCity;
  if (!city) invalid("请补充目的地城市。");
  const config = getBailianConfig();
  if (!config?.mobilityAgentId || !config.mobilityEnvironmentId || !config.mobilityMcpServerId)
    unavailable("地图查询暂未连接。可以复制地点到本地地图，核对出发时间。");
  const date = to.date!;
  const zone = journey.draft.trip?.destinationTimezone || "Asia/Shanghai";
  const trip: TripInput = {
    destinationCity: city,
    departureDate: date,
    returnDate: date,
    destinationTimezone: zone,
    departureTimezone: zone,
    originCity: "",
    foodPreferences: "",
    itineraryText: "",
    requestedServices: [],
    planningStyle: "outline",
  };
  const ctx: StageContext = {
    input: {
      trip,
      itinerary: [
        { id: "route-origin", name, time: "00:00", date, fixed: false },
        { id: "route-destination", name: destination, time: "00:01", date, fixed: false },
      ],
    },
    accountId: account,
    requestId: randomUUID(),
    signal: AbortSignal.any([signal, AbortSignal.timeout(36_000)]),
    progress: () => {},
    timing: resolveTripTiming({ trip }),
    fixedItems: [],
    includeWhoop: false,
    isNearOrOngoingTrip: false,
  };
  const [pair] = mobilityLegs(ctx);
  if (!pair) unavailable("这段缺少明确地标。可以改用具体地点名，或复制到地图核对。");
  const count = await getDatabase()
    .prepare(
      "INSERT INTO auth_rate_limits(limit_key,hit_count,reset_at) VALUES(?,1,unixepoch()+3600) ON CONFLICT(limit_key) DO UPDATE SET hit_count=CASE WHEN reset_at<=unixepoch() THEN 1 ELSE hit_count+1 END,reset_at=CASE WHEN reset_at<=unixepoch() THEN unixepoch()+3600 ELSE reset_at END RETURNING hit_count",
    )
    .bind(
      createHash("sha256")
        .update("route:hour:" + account)
        .digest("hex"),
    )
    .first<{ hit_count: number }>();
  if (!count || count.hit_count > 30)
    throw new JourneyError(429, "ROUTE_RATE_LIMIT", "这一小时查的路线较多，稍后再查。");
  const result = await createAgentProvider(config)
    .mobility?.(ctx)
    .catch(() => null);
  signal.throwIfAborted();
  const fact = result?.routes.find(
    (r) => r.fromActivityId === pair.fromActivityId && r.toActivityId === pair.toActivityId,
  );
  if (!fact) unavailable("没有核对到唯一地点和路线。检查地标全名，或复制地址到地图。");
  const receipt: RouteReceipt = {
    journeyId: journey.id,
    version: journey.version,
    from: pair.fromName,
    to: pair.toName,
    fact: {
      ...fact,
      fromActivityId: from?.id,
      fromActivityName: name,
      toActivityId: to.id!,
      checkedAt: new Date().toISOString(),
    },
  };
  return { ...receipt, token: issueRoute(account, receipt) };
}

export async function tripRoute(
  account: string,
  id: string,
  raw: unknown,
  signal: AbortSignal,
  apply: boolean,
) {
  if (!isRecord(raw)) invalid();
  onlyKeys(
    raw,
    apply ? ["version", "token", "mode", "allowance"] : ["version", "activityId", "start", "end"],
  );
  const journey = await checkJourneyForGeneration(account, id, raw.version);
  if (!journey) invalid();
  if (!apply) return lookupRoute(account, journey, raw.activityId, raw.start, signal, raw.end);
  const receipt = openRoute(account, raw.token, id, journey.version);
  if (!receipt) throw new JourneyError(409, "STALE_ROUTE", "路线已过期或行程有变化，请重新查询。");
  const { fact } = receipt;
  const { from, to } = leg(journey, fact.toActivityId);
  if (from?.id !== fact.fromActivityId || !MODE_KEYS.includes(raw.mode as TransportMode)) invalid();
  const mode = raw.mode as TransportMode;
  const allowance = raw.allowance;
  if (typeof allowance !== "number" || !Number.isInteger(allowance) || allowance < 0 || allowance > 180)
    invalid("请预留 0 到 180 分钟。");
  const clock = destinationClock(journey.draft.trip?.destinationTimezone || "Asia/Shanghai");
  if (activityIsProtected(to, clock)) invalid("这一站已开始、已结束或已过计划时间，先保留原安排。");
  const { available } = transferWindow(journey.plan!.plan.itinerary, to, clock, journey.draft.trip);
  const choice = routeChoices(
    fact,
    travelRules(journey.draft.trip?.companion, journey.draft.ambientPreferences),
    available,
    { [mode]: allowance },
  ).find((c) => c.mode === mode);
  if (!choice || choice.blockers.length) invalid(choice?.blockers[0] ?? "这段交通与你的出行偏好冲突。");
  const move = {
    mode,
    basis: "amap",
    minutes: choice.minutes,
    km: mode === "taxi" ? fact.km : undefined,
    walking: choice.walking,
    transfers: choice.transfers,
    costCny: choice.cost,
    checkedAt: fact.checkedAt,
    fromActivityId: from?.id,
    fromActivityName: receipt.from,
    toLandmark: receipt.to,
    allowance,
  };
  const index = journey.plan!.plan.itinerary.findIndex((item) => item.id === to.id);
  const updated = await updateJourneyItinerary(
    account,
    id,
    { version: journey.version, operations: [{ type: "edit", index, activityId: to.id, move }] },
    [],
    true,
  );
  return { journey: updated };
}
