"use client";
import { sensoryFit, sensorySearch } from "@/lib/sensory-fit";
import { SensoryField } from "./companion-fields";
import { stationaryPause } from "@/lib/route-options";
import { readDay } from "@/lib/day-guide";
import common from "./companion.module.css";
import { AppSheet } from "../ui/app-sheet";
import { dismissSheetsBeforeNavigation } from "../zen-ui";
import { useNotice, StatusNotice } from "../ui/notices";
import { useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Coffee,
  Compass,
  Leaf,
  Columns2,
  List,
  GalleryHorizontalEnd,
  SlidersHorizontal,
  Bookmark,
  Sparkles,
  Volume1,
  Sun,
  Trees,
  Armchair,
  Wind,
  Users,
  X,
  Search,
  TrainFront,
  BedDouble,
  Plane,
} from "lucide-react";
import type { Journey, JourneyGeneratedPlan } from "@/lib/journey-types";
import { EditorialImage } from "./editorial-image";
import css from "./discovery-experience.module.css";
type Place = JourneyGeneratedPlan["plan"]["places"][number];
export function DiscoveryExperience({
  places,
  journey,
  onAsk,
  onSelect,
  onSave,
  onCreate,
  busy,
  now,
}: {
  now: number;
  places: Place[];
  journey: Journey | null;
  onAsk: (text: string) => void;
  onSelect: (place: Place) => void;
  onSave: (place: Place) => Promise<void>;
  onCreate: () => void;
  busy: boolean;
}) {
  const [query, setQuery] = useState(""),
    [kind, setKind] = useState("全部"),
    [selected, setSelected] = useState<string[]>([]),
    [saved, setSaved] = useState<string[]>([]),
    [pending, setPending] = useState(""),
    [error, setError] = useState("");
  const city = journey?.draft.trip?.destinationCity || "目的地";
  const all = places.filter((place) => {
    try {
      return new URL(place.url).protocol === "https:";
    } catch {
      return false;
    }
  });
  const [senses, setSenses] = useState<string[]>(journey?.draft.ambientPreferences ?? []);
  const [compare, setCompare] = useState(false);
  const day = journey?.plan ? readDay(journey, now) : null;
  const anchor = day?.current && !stationaryPause(day.current) ? day.current : day?.transfer;
  const categories = ["全部", ...new Set(all.map((place) => place.category))];
  const shown = all
    .filter((place) => kind === "全部" || kind === place.category)
    .sort((a, b) => sensoryFit(b, senses).score - sensoryFit(a, senses).score);
  const choices = all.filter((place) => selected.includes(place.url));
  const comparisons = choices.map((place) => {
    const fit = sensoryFit(place, senses);
    const planned = journey?.planCurrent
      ? journey.plan?.plan.itinerary.find(
          (item) =>
            item.name.trim() === place.name.trim() && (!item.sourceUrl || item.sourceUrl === place.url),
        )
      : undefined;
    return {
      place,
      planned,
      match: fit.matched.join("、"),
      note: fit.warning || fit.hint,
      check: fit.check,
      warning: !!fit.warning,
    };
  });
  const same = (key: "match" | "note" | "check") =>
    comparisons.length > 1 && comparisons.every((row) => row[key] === comparisons[0][key]);
  const sharedMatch = same("match"),
    sharedNote = same("note"),
    sharedCheck = same("check");
  const rowCount = 2 + Number(!sharedMatch) + Number(!sharedNote) + Number(!sharedCheck);
  const compareText =
    (anchor ? "以「" + anchor.name + "」为参照，" : "") +
    "帮我对照" +
    choices.map((p) => p.name + "（" + p.category + "）").join("、") +
    "。" +
    (senses.length ? "我在意" + senses.join("、") + "。" : "") +
    "核对路线和价格来源，标出未知，给一个顺路的选择。先别改行程。";
  async function save(place: Place) {
    if (pending) return;
    setPending(place.url);
    setError("");
    try {
      await onSave(place);
      setSaved((v) => [...v, place.url]);
      notify({ text: "已存入待安排", hint: place.name });
    } catch (e) {
      setError(e instanceof Error ? e.message : "暂时没能保存。");
    } finally {
      setPending("");
    }
  }

  const [draft, setDraft] = useState<string[] | null>(null);
  const [showAll, setShowAll] = useState(false);
  const notify = useNotice();
  const selectedSet = new Set(selected);
  const suggest = () => onAsk(sensorySearch(city, senses, anchor?.name));
  const toggle = (name: string) =>
    setSenses((current) => (current.includes(name) ? current.filter((v) => v !== name) : [...current, name]));
  const suggestions = [
    ...new Set([
      ...(journey?.draft.ambientPreferences ?? []),
      "方便坐下",
      "安静少噪",
      "想听自然声",
      "喜欢茶香",
      "开阔视野",
      "喜欢热闹",
      ...senses,
    ]),
  ];
  const select = (place: Place) =>
    setSelected((v) =>
      v.includes(place.url) ? v.filter((id) => id !== place.url) : v.length < 3 ? [...v, place.url] : v,
    );
  const compareButton = (place: Place) => {
    const checked = selectedSet.has(place.url);
    return (
      <button
        type="button"
        aria-label={"选择比较" + place.name}
        aria-pressed={checked}
        disabled={!checked && selected.length >= 3}
        onClick={() => select(place)}
      >
        {checked ? <Check size={14} /> : <Columns2 size={14} />}比较
      </button>
    );
  };
  return (
    <div className={css.root}>
      <StatusNotice text={error} kind="error" />
      <form
        className={css.search}
        onSubmit={(event) => {
          event.preventDefault();
          const text = query.trim();
          if (text) onAsk("在" + city + "，" + text + "。请搜索真实来源，并给我可以比较的选择。");
        }}
      >
        <Search size={17} />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          type="search"
          aria-label="想找什么旅行服务"
          placeholder={anchor ? "在" + anchor.name + "附近找…" : "想找什么地方？"}
          maxLength={300}
        />
        <button type="submit" disabled={!query.trim()} aria-label="让助手搜索">
          <ArrowRight size={18} />
        </button>
      </form>
      <section className={css.personal}>
        <div className={css.head}>
          <h1>想感受点什么？</h1>
          <button type="button" aria-haspopup="dialog" onClick={() => setDraft(senses)}>
            <SlidersHorizontal size={15} />
            感官筛选{senses.length ? " · " + senses.length : ""}
          </button>
        </div>
        <div className={css.pills} role="group" aria-label="这次想要的感觉">
          {suggestions.map((name) => {
            const Icon = senseIcon(name);
            return (
              <button
                type="button"
                key={name}
                aria-pressed={senses.includes(name)}
                onClick={() => toggle(name)}
              >
                <Icon size={15} />
                {name}
              </button>
            );
          })}
        </div>
        <button type="button" className={css.ask} onClick={suggest}>
          <Sparkles size={16} />
          <span>
            {anchor
              ? "在" + anchor.name + "附近找两处"
              : senses.length
                ? "按偏好推荐两处"
                : "找两处能歇脚的地方"}
          </span>
          <ArrowUpRight size={16} />
        </button>
      </section>
      {all.length ? (
        <section>
          <div className={css.head}>
            <h2>
              旅程备选 <small>{shown.length}</small>
            </h2>
            <button type="button" aria-pressed={showAll} onClick={() => setShowAll((v) => !v)}>
              {showAll ? (
                <>
                  <GalleryHorizontalEnd size={15} />
                  卡片
                </>
              ) : (
                <>
                  <List size={16} />
                  列表
                </>
              )}
            </button>
          </div>
          <div className={css.filters} role="group" aria-label="地点类型">
            {categories.map((category) => (
              <button
                type="button"
                key={category}
                aria-pressed={category === kind}
                onClick={() => setKind(category)}
              >
                {category}
              </button>
            ))}
          </div>
          <div
            className={css.places}
            key={kind + ":" + senses.join("|")}
            data-list={showAll}
            role="list"
            aria-label="为这段旅程找到的地点"
          >
            {shown.map((place) => {
              const fit = sensoryFit(place, senses);
              const stored = saved.includes(place.url);
              return (
                <article role="listitem" key={place.url}>
                  <button
                    type="button"
                    className={css.photo}
                    onClick={() => onSelect(place)}
                    aria-label={"查看" + place.name}
                  >
                    <EditorialImage
                      subject={place.category + " " + place.name}
                      compact
                      product={place.sourceKind === "fliggy_product" || place.sourceKind === "fliggy_poi"}
                      imageUrl={place.imageUrl}
                    />
                  </button>
                  <div className={css.copy}>
                    <button type="button" className={css.title} onClick={() => onSelect(place)}>
                      <h3>{place.name}</h3>
                      <ArrowUpRight size={16} />
                    </button>
                    <div className={css.clue}>
                      {fit.warning ? (
                        <p data-warn="">{fit.warning}</p>
                      ) : fit.matched.length ? (
                        <p>
                          <Leaf size={14} />
                          可能适合 · {fit.matched.slice(0, 2).join("、")}
                        </p>
                      ) : (
                        <p>{fit.cue ? fit.hint : place.category}</p>
                      )}
                      <small>待确认 · {fit.check}</small>
                    </div>
                    <div className={css.cardActions}>
                      <a href={place.url} target="_blank" rel="noreferrer">
                        来源 <ArrowUpRight size={13} />
                      </a>
                      {compareButton(place)}
                      <button
                        type="button"
                        aria-label={(stored ? "已存待安排" : "存入待安排") + place.name}
                        disabled={busy || !!pending || stored}
                        onClick={() => void save(place)}
                      >
                        {stored ? <Check size={15} /> : <Bookmark size={15} />}
                        {stored ? "已存" : pending === place.url ? "保存中" : "存下"}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ) : (
        <section className={css.empty}>
          <Compass size={24} />
          <h2>{journey ? "等你发现第一处心动的地方" : "选好目的地，再看看周围"}</h2>
          <button
            type="button"
            onClick={journey ? () => onAsk("帮我选出" + city + "符合我偏好的两处地方，附上来源。") : onCreate}
          >
            {journey ? "问问旅程助手" : "开启旅程"}
            <ArrowRight size={16} />
          </button>
        </section>
      )}
      <div className={css.shortcuts}>
        {[
          {
            label: "歇一歇",
            icon: Coffee,
            prompt: `在${city}帮我找两处能坐下来歇脚的地方，尽量顺着当前路线。`,
          },
          {
            label: "住宿",
            icon: BedDouble,
            prompt: `帮我在${city}比较两家位置方便的酒店，使用当前旅行日期，必要信息缺少再问我。`,
          },
          { label: "火车", icon: TrainFront, prompt: "根据当前旅程，搜索并比较合适的火车班次。" },
          { label: "航班", icon: Plane, prompt: "根据当前旅程，搜索并比较合适的航班。" },
        ].map(({ label, icon: Icon, prompt }) => (
          <button key={label} onClick={() => onAsk(prompt)}>
            <span>
              <Icon size={19} />
            </span>
            {label}
          </button>
        ))}
      </div>

      {selected.length > 0 && (
        <div className={css.compare} role="region" aria-label="已选比较">
          <button className={css.clear} type="button" aria-label="清空比较" onClick={() => setSelected([])}>
            <X size={17} />
          </button>
          <span>{selected.length === 1 ? "再选一处比较" : "已选 " + selected.length + " 处"}</span>
          <button type="button" disabled={choices.length < 2} onClick={() => setCompare(true)}>
            对照看看 <ArrowRight size={16} />
          </button>
        </div>
      )}
      {draft && (
        <AppSheet
          title="这次想要的感觉"
          onClose={() => setDraft(null)}
          footer={
            <div className={css.sheetFooter}>
              <button type="button" onClick={() => setDraft([])}>
                清空
              </button>
              <button
                type="button"
                className={common.primary}
                onClick={() => {
                  setSenses(draft);
                  setDraft(null);
                }}
              >
                用于这次发现{draft.length ? " · " + draft.length : ""}
              </button>
            </div>
          }
        >
          <div className={common.pane}>
            <SensoryField value={draft} onChange={setDraft} />
          </div>
        </AppSheet>
      )}
      {compare && choices.length >= 2 && (
        <AppSheet
          title="比较感官体验"
          onClose={() => setCompare(false)}
          footer={
            <button
              type="button"
              className={common.primary + " " + common.apply}
              onClick={async () => {
                await dismissSheetsBeforeNavigation();
                setCompare(false);
                onAsk(compareText);
              }}
            >
              请助手核对交通和费用 <ArrowRight size={17} />
            </button>
          }
        >
          <div
            className={css.comparison}
            data-count={choices.length}
            style={{ gridTemplateRows: `repeat(${rowCount},auto)` }}
          >
            {comparisons.map(({ place, planned, match, note, check, warning }) => {
              const stored = saved.includes(place.url);
              return (
                <section key={place.url} style={{ gridRow: `span ${rowCount}` }}>
                  <div>
                    <h3>{place.name}</h3>
                    <small>{place.category}</small>
                    {planned && (
                      <strong>
                        行程内 · {planned.date?.slice(5).replace("-", "/")} {planned.time}
                      </strong>
                    )}
                  </div>
                  {!sharedMatch && (
                    <div>
                      <small>可能适合</small>
                      <strong>{match || "暂无匹配线索"}</strong>
                    </div>
                  )}
                  {!sharedNote && <p data-warning={warning}>{note}</p>}
                  {!sharedCheck && (
                    <div>
                      <small>待确认</small>
                      <p>{check}</p>
                    </div>
                  )}
                  <div className={css.compareActions}>
                    <a href={place.url} target="_blank" rel="noreferrer">
                      来源 <ArrowUpRight size={14} />
                    </a>
                    {!planned && (
                      <button
                        type="button"
                        aria-label={(stored ? "已存待安排" : "存入待安排") + place.name}
                        disabled={busy || !!pending || stored}
                        onClick={() => void save(place)}
                      >
                        {stored ? <Check size={16} /> : <Bookmark size={16} />}
                      </button>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
          {(sharedMatch || sharedNote || sharedCheck) && (
            <div className={css.shared}>
              {sharedMatch && comparisons[0].match && (
                <strong>
                  <Leaf size={14} />
                  都可能适合 · {comparisons[0].match}
                </strong>
              )}
              {sharedNote && (!comparisons[0].match || comparisons[0].warning || !sharedMatch) && (
                <p data-warning={comparisons[0].warning}>{comparisons[0].note}</p>
              )}
              {sharedCheck && <p>都需确认 · {comparisons[0].check}</p>}
            </div>
          )}
        </AppSheet>
      )}
    </div>
  );
}

function senseIcon(name: string) {
  if (/声音|自然声|安静|少噪/.test(name)) return Volume1;
  if (/通风|凉快|香|气味|无烟/.test(name)) return Wind;
  if (/光|晒|温暖/.test(name)) return Sun;
  if (/坐|休息|慢/.test(name)) return Armchair;
  if (/人|热闹/.test(name)) return Users;
  if (/自然|视野/.test(name)) return Trees;
  return Leaf;
}
