import { stationaryPause } from "../route-options";
import { freshHealthMetrics } from "../current-health";
import { MODES } from "../companion";
import { routeChoices, travelRules, choiceSummary } from "../route-options";
import { abstractHealth } from "./adjust-health";
import type { Journey, AdjustmentRecord } from "../journey-types";
import { activityIsProtected } from "../adjust/protection";
import type { SearchIntent } from "../travel-search-types";
import { rankProposalsByOutcomes } from "../adjust/learning";
import { bodyStatus } from "../adjust/status";
import { dayLoad } from "../adjust/tags";
import { instantProposals } from "../adjust/rules";
import { markConflicts, mergeProposals, parseAdvisorProposals, type ReliefSource, type RouteFact } from "../adjust/validate";
import type { AdjustScope, Proposal, Stance } from "../adjust/types";
import type { AdjustmentRequest } from "../adjust/request";
import { buildStageInput, normalizePlannerError, type HealthInsight, type PlanningProvider, type StageContext, type PlanStage } from "./contract";
import { STAGE_BY_NAME } from "./stages";
import type { RunPlanningRequest, StageReport } from "./pipeline";

export type AdjustmentCandidate = { kind: "adjustment"; strategy?: "quick" | "enhanced"; checkIn?: AdjustmentRequest["checkIn"]; fatigueBefore?: number | null; scope: AdjustScope; stance: Stance; proposals: Proposal[]; stages: StageReport[]; requestedAt: string };
export type AdjustmentGathered = { health: HealthInsight | null; sources: ReliefSource[]; instant: Proposal[]; scope: AdjustScope; stance: Stance; routes?: RouteFact[] };
export type RunAdjustmentRequest = RunPlanningRequest & { journey: Journey; adjustment: AdjustmentRequest; provider?: PlanningProvider; recentAdjustments?: AdjustmentRecord[] };

/** Parallel advice remains optional: even total provider failure yields usable rules. */
export async function runAdjustments(request: RunAdjustmentRequest): Promise<AdjustmentCandidate> {
  const { journey, adjustment, input, signal, progress } = request;
  const itinerary = journey.plan!.plan.itinerary;
  const rules=travelRules(journey.draft.trip?.companion,input.ambientPreferences,adjustment.mobility,adjustment.instruction,adjustment.checkIn);
  rules.budget=adjustment.stance;
  const trip={...journey.draft.trip,companion:{...journey.draft.trip?.companion,...rules}};
  const planSignal = AbortSignal.any([signal, AbortSignal.timeout(90_000)]);
  const stages: StageReport[] = [];
  let provider = request.provider;
  if (!provider) {
    try { provider = (await import("./providers")).resolvePlanningProvider(); }
    catch { /* Rules require no provider configuration. */ }
  }
  const status = bodyStatus({ checkIn: adjustment.checkIn, remaining: dayLoad(itinerary, adjustment.scope.date).filter(item=>item.time>=adjustment.scope.fromTime), timezoneShiftHours: (journey.plan!.timezone?.shiftMinutes??0) / 60, tripDayIndex:[...new Set(itinerary.map(item=>item.date))].sort().indexOf(adjustment.scope.date) });
  const scopedItems = itinerary.filter(item => !activityIsProtected(item,{date:adjustment.scope.date,time:adjustment.scope.fromTime}) && item.date! >= adjustment.scope.date && item.date! <= adjustment.scope.throughDate && (item.date !== adjustment.scope.date || item.time >= adjustment.scope.fromTime))
    .map(item => ({ id: item.id!, date: item.date!, time: item.time, name: item.name, fixed: item.fixed }));
  const scopedIds = new Set(scopedItems.map(item => item.id));
  const activeStops=itinerary.filter(item=>item.progress?.state!=="skipped"&&!stationaryPause(item));
  const mobilityItems = activeStops.filter((item, index) => scopedIds.has(item.id!) || (activeStops[index + 1]?.date === item.date && scopedIds.has(activeStops[index + 1]?.id ?? "")))
    .map(item => ({ id: item.id!, date: item.date!, time: item.time, name: item.name, fixed: item.fixed }));
  const preferences = { intention: input.intention, colorTone: input.colorTone, ambientPreferences: input.ambientPreferences, savedMemory: input.profileMemoryNotes, planningStyle: input.trip.planningStyle };
  const selfReport = { fatigue: adjustment.checkIn.fatigue, subjectiveStress: adjustment.checkIn.stress,
    bodyFeedback: adjustment.checkIn.tags.join(",") };
  const needs=new Set(status.needs),city=trip.destinationCity ?? "",anchor=mobilityItems.find(item=>scopedIds.has(item.id))?.name ?? "";
  const searchIntents:SearchIntent[]=[];
  if(needs.has("comfort_food"))searchIntents.push({kind:"keyword",query:`${city} ${anchor} 附近清淡餐食`});
  if(needs.has("quiet"))searchIntents.push({kind:"keyword",query:`${city} ${anchor} 安静茶馆`});
  if(needs.has("relaxation"))searchIntents.push({kind:"keyword",query:`${city} ${anchor} 放松休息`});
  if((adjustment.checkIn.tags.includes("still_tired")||/歇脚|坐下|休息区|找.*休息|茶馆/.test(adjustment.instruction??""))&&!needs.has("quiet")&&!needs.has("relaxation"))searchIntents.push({kind:"keyword",query:city+" "+anchor+" 附近可坐下休息的茶馆或休息区"});
  function skip<T>(stage:PlanStage,fallback:T):Promise<T>{
    const policy=STAGE_BY_NAME[stage];stages.push({stage,label:policy.label,status:"skipped",elapsedMs:0});
    progress({stage,status:"skipped",message:"此刻的需求无需这项查询"});return Promise.resolve(fallback);
  }
  async function execute<T>(stage: PlanStage, run: (ctx: StageContext) => Promise<T>, fallback: T): Promise<T> {
    const policy = STAGE_BY_NAME[stage], started = Date.now();
    progress({ stage, status: "running", message: `${policy.label}进行中` });
    const stageSignal = AbortSignal.any([planSignal, AbortSignal.timeout(policy.budgetMs)]);
    const ctx: StageContext = { input: buildStageInput(policy.grants, { trip: input.trip, preferences, selfReport: stage === "compose_adjustments" ? {...selfReport, moodFeedback:adjustment.instruction} : selfReport, itinerary: stage === "mobility" ? mobilityItems : scopedItems }),
      accountId: request.accountId, requestId: request.requestId, signal: stageSignal, progress, timing: request.timing,
      searchIntents, fixedItems: request.fixedItems, includeWhoop: request.includeWhoop, isNearOrOngoingTrip: request.isNearOrOngoingTrip, sessionCreated: request.sessionCreated };
    if(stage==="mobility"){
      ctx.fixedItems=[];ctx.searchIntents=undefined;ctx.includeWhoop=false;
      ctx.input.trip={...input.trip,originCity:"",companion:undefined,itineraryText:"",foodPreferences:"",requestedServices:[],guardrails:undefined};
    }
    if(stage==="compose_adjustments" && ctx.input.trip)ctx.input.trip.companion=trip.companion;
    try {
      const value = await (request.checkpoint ? request.checkpoint(stage, () => run(ctx)) : run(ctx));
      stageSignal.throwIfAborted();
      stages.push({ stage, label: policy.label, status: "ok", elapsedMs: Date.now() - started });
      progress({ stage, status: "ok", elapsedMs: Date.now() - started, message: `${policy.label}已完成` });
      return value;
    } catch (error) {
      signal.throwIfAborted();
      const failure = normalizePlannerError(stage, "adjustment", error, true);
      stages.push({ stage, label: policy.label, status: "degraded", reason: failure.code, elapsedMs: Date.now() - started });
      progress({ stage, status: "degraded", elapsedMs: Date.now() - started, message: `${policy.label}本次未核验，保留基础建议` });
      return fallback;
    }
  }
  const canTravel=rules.avoid?.length!==3;
  const needRoutes=canTravel && (needs.has("less_walking") || rules.traits?.includes("lessWalk") || /路线|交通|打车|公交|地铁|少走|接驳|换乘|步行/.test(adjustment.instruction??""));
  const lookup=()=>execute("mobility",async ctx=>{
    if(!provider?.mobility)throw new Error("MOBILITY_AGENT_NOT_CONFIGURED");
    return provider.mobility(ctx);
  },null);
  const [interpretedHealth, inventory, local, firstRoutes] = await Promise.all([
    request.includeWhoop && request.isNearOrOngoingTrip ? execute("health_insight", async ctx => {
      if (!provider) throw new Error("PROVIDER_NOT_CONFIGURED");
      if (request.includeWhoop && request.isNearOrOngoingTrip) {
        const whoop = await import("../whoop-core");
        if (await whoop.readWhoopTokens(request.accountId).catch(() => null)) ctx.input.healthMetrics = freshHealthMetrics(await whoop.getRecentWhoopMetrics(request.accountId, { signal: ctx.signal, summaryOnly: true }));
      }
      // Raw records are held only inside this callback, never in checkpoints.
      return provider.healthInsight(ctx);
    }, null) : skip("health_insight",null),
    searchIntents.length ? execute("relief_inventory", async ctx => {
      if (!provider?.reliefInventory) throw new Error("RELIEF_PROVIDER_NOT_CONFIGURED");
      return provider.reliefInventory(ctx);
    }, null) : skip("relief_inventory",null),
    needs.has("quiet") ? execute("local_research", async ctx => {
      if (!provider) throw new Error("PROVIDER_NOT_CONFIGURED");
      return provider.localResearch(ctx);
    }, null) : skip("local_research",null),
    needRoutes ? lookup():null,
  ]);
  const sources: ReliefSource[] = [...(inventory?.sources ?? []).map(source => ({ ...source, kind: "fliggy_product" as const })),
    ...(local?.services ?? []).map(source => ({ name: source.name, url: source.sourceUrl, category: source.kind, kind: "reference" as const }))].slice(0, 30);
  // Only enum facts cross the health boundary into composition; free-text
  // sensory labels or an accidental extra provider field are not forwarded.
  const health: HealthInsight | null = interpretedHealth && {
    walkingPace: interpretedHealth.walkingPace, breakFrequency: interpretedHealth.breakFrequency,
    sensoryFilters: interpretedHealth.sensoryFilters.filter(value=>["nature","quiet","soft_light","low_crowding","lively"].includes(value)), basis: interpretedHealth.basis, whoopUnavailable: interpretedHealth.whoopUnavailable,
    ...abstractHealth({...interpretedHealth}),
  };
  const reduced=status.energy!=="high" && (health?.walkingPace==="reduced" || health?.needs?.includes("less_walking") || health?.energy==="low");
  const mobility = needRoutes ? firstRoutes : reduced && canTravel ? await lookup() : await skip("mobility",null);
  if(reduced&&!rules.traits?.includes("lessWalk"))rules.traits?.push("lessWalk");
  const expandedStatus = health ? { ...status,
    energy: status.energy ?? health.energy ?? null,
    needs: [...new Set([...status.needs,...(reduced?["less_walking" as const]:[]), ...(health.needs ?? []).filter(need => status.energy !== "high" || !["rest", "less_walking"].includes(need))])],
  } : status;
  const healthRules = instantProposals({ itinerary, trip, scope: adjustment.scope, stance: adjustment.stance, status: expandedStatus });
  const routes = (mobility?.routes ?? []).map(route => ({ ...route,checkedAt:new Date().toISOString(),
    fromActivityName: itinerary.find(item => item.id === route.fromActivityId)?.name }));
  const mapAdvice = parseAdvisorProposals({ proposals: routes.flatMap(route => {
    const item=itinerary.find(i=>i.id===route.toActivityId);
    if(!item)return [];
    return routeChoices(route,rules).filter(choice=>!choice.blockers.length).map(choice=>({
      angle:"mobility", title:"去「"+item.name.slice(0,18)+"」 · "+MODES[choice.mode],
      reason:choiceSummary(choice)+"，另留 "+choice.allowance+" 分钟。"+choice.note,signals:["preference"],
      template:"swap_move",activity_id:item.id,mode:choice.mode,source_index:-1
    }));
  }) }, { itinerary,trip,scope:adjustment.scope,sources,routes,allowWhoopSignals:false }).proposals
    .map(proposal=>({...proposal,id:"mobility:"+proposal.id}));
  const gathered: AdjustmentGathered = { health, sources, instant: healthRules, scope: adjustment.scope, stance: adjustment.stance, routes };
  const raw = await (sources.length || routes.length || health ? execute("compose_adjustments", async ctx => {
    if (!provider?.composeAdjustments) throw new Error("COMPOSER_NOT_CONFIGURED");
    return provider.composeAdjustments(ctx, gathered);
  }, null) : skip("compose_adjustments",null));
  const advisor = parseAdvisorProposals(raw, { itinerary, trip, scope: adjustment.scope, sources, routes, allowWhoopSignals: Boolean(health?.basis === "whoop_recent") }).proposals;
  // Only use mobility copy rebuilt from verified evidence or conservative local rules.
  const safeAdvisor=advisor.filter(p=>!p.templates.some(t=>t.type==="swap_move"));
  const baseRules=healthRules.filter(p=>!p.templates.some(t=>t.type==="swap_move"&&routes.some(r=>r.toActivityId===t.activityId)));
  signal.throwIfAborted();
  return { kind: "adjustment", strategy:"enhanced", checkIn:adjustment.checkIn, fatigueBefore: adjustment.checkIn.fatigue, scope: adjustment.scope, stance: adjustment.stance, proposals: rankProposalsByOutcomes(markConflicts(mergeProposals(mergeProposals(baseRules, mapAdvice), safeAdvisor), itinerary, trip, adjustment.scope),request.recentAdjustments ?? [],adjustment.scope.date), stages, requestedAt: new Date().toISOString() };
}
