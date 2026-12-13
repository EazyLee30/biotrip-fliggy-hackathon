"use client";

import { lazy, Suspense, type ReactNode } from "react";
import { Wind, Watch, Leaf, ChevronRight, History } from "lucide-react";
import type { WhoopDisplay } from "@/lib/whoop-display";
import { WhoopMetrics } from "./whoop-metrics";
import { FatigueCheckIn } from "./fatigue-check-in";
import type { FeelingPoint } from "./body-history-chart";
import css from "./body-records.module.css";
import { StatusNotice } from "../ui/notices";

const BodyHistoryChart = lazy(() => import("./body-history-chart"));
type Props = {
  display: WhoopDisplay;
  status: ReactNode;
  onMetric: (metric: "strain" | "recovery" | "sleep" | "steps") => void;
  onAdjust?:()=>void;
  onDevices: () => void;
  onBreathing: () => void;
  checkIn?: { fatigue: string; saving: boolean; error: string; onChange: (value: string) => void; points: FeelingPoint[]; journeyName: string };
};


export function BodyRecordsView({display,status,onMetric,onDevices,onBreathing,checkIn,onAdjust}:Props) {
  const latest=checkIn?.points.at(-1);
  const needsAttention=display.status==="failed"||display.status==="reauthorization_required";
  return <div className={css.root}>
    <StatusNotice kind="error" text={checkIn?.error}/>
    {checkIn&&<section className={css.self}>
      <div className={css.heading}>
        <h2>此刻感觉</h2>
        <small aria-live="polite">{checkIn.saving?"正在保存…":latest&&checkIn.fatigue?"已记下 · "+latest.label:null}</small>
      </div>
      <FatigueCheckIn inline value={checkIn.fatigue} disabled={checkIn.saving} onChange={checkIn.onChange}/>
      <div className={css.today}><span>{checkIn.journeyName}</span>
        {onAdjust&&<button type="button" disabled={checkIn.saving} onClick={onAdjust}><Leaf size={15}/>调整今天 <ChevronRight size={14}/></button>}
      </div>
      {checkIn.points.length>1&&<div className={css.history}>
        <h3><History size={15}/>旅途疲劳趋势 <small>自评 1–5</small></h3>
        <Suspense fallback={<div style={{height:150}}/>}><BodyHistoryChart points={checkIn.points}/></Suspense>
      </div>}
    </section>}
    <button type="button" className={css.link+" "+css.breathe} onClick={onBreathing}>
      <Wind size={19}/><span>舒缓呼吸</span><small>3 分钟</small><ChevronRight size={16}/>
    </button>
    {display.connected&&<WhoopMetrics display={display} onSelect={onMetric}/>}
    <div className={css.device}>
      <button type="button" className={css.link} onClick={onDevices}>
        <Watch size={20}/><span>{display.connected?"设备与数据":"WHOOP 设备"}
          {!display.connected&&<small>{needsAttention?"需要重新连接":display.status==="checking"?"正在检查连接":"未连接 · 可用自评安排旅程"}</small>}
        </span><ChevronRight size={16}/>
      </button>
      {(display.connected||needsAttention)&&<details key={needsAttention?"retry":"info"} open={needsAttention||undefined} className={css.sync}>
        <summary>同步状态与授权</summary>{status}
      </details>}
    </div>
  </div>
}
