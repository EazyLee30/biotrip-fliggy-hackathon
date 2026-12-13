"use client";
import { useEffect, useState } from "react";
import type { MemoryInput, MemoryItem } from "@/lib/agent/memory-types";
import type { Journey } from "@/lib/journey-types";
import { destinationClock } from "@/lib/adjust/request";
import { useNotice } from "../ui/notices";
import { ToggleSwitch } from "../toggle-switch";
import css from "./agent.module.css";
const EMPTY: MemoryInput = {
  note: "",
  scope: "global",
  category: "preference",
  enabled: true,
  expiresOn: null,
  journeyId: null,
};
async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, { cache: "no-store", ...options });
  const value = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(value.error || "记忆暂时无法保存。");
  return value;
}
export function MemoryManager({
  journeys,
  journeyId,
  onChanged,
}: {
  journeys: Journey[];
  journeyId?: string | null;
  onChanged: () => void;
}) {
  const notify = useNotice();
  const [forget, setForget] = useState(false);
  const [limit, setLimit] = useState(6);
  const [items, setItems] = useState<MemoryItem[]>([]),
    [auto, setAuto] = useState(true),
    [useMemory, setUseMemory] = useState(true),
    [useWhoop, setUseWhoop] = useState(true),
    [loaded, setLoaded] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [edit, setEdit] = useState<MemoryItem | null>(null),
    [draft, setDraft] = useState<MemoryInput>(EMPTY),
    [editor, setEditor] = useState(false),
    [filter, setFilter] = useState("all");
  const visible = items.filter((m) => filter === "all" || m.scope === filter);
  function changeScope(scope: MemoryInput["scope"], id?: string | null) {
    const selected = scope === "global" ? undefined : journeys.find((j) => j.id === id);
    const trip = selected?.draft.trip;
    setDraft({
      ...draft,
      scope,
      journeyId: selected?.id ?? null,
      expiresOn:
        scope === "day" && selected
          ? destinationClock(trip?.destinationTimezone || "Asia/Shanghai").date
          : (trip?.returnDate ?? null),
    });
  }
  useEffect(() => {
    const abort = new AbortController();
    let revision = 0;
    const load = async () => {
      const current = ++revision;
      try {
        const value = await request<{
          memories: MemoryItem[];
          autoMemory: boolean;
          useMemory: boolean;
          useWhoop: boolean;
        }>("/api/memory", { signal: abort.signal });
        if (abort.signal.aborted || current !== revision) return;
        setItems(value.memories);
        setAuto(value.autoMemory);
        setUseMemory(value.useMemory);
        setUseWhoop(value.useWhoop);
        setLoaded(true);
        setError("");
      } catch (e) {
        if (!abort.signal.aborted && current === revision)
          setError(e instanceof Error ? e.message : "记忆读取失败。");
      }
    };
    void load();
    const changed = () => {
      void load();
    };
    window.addEventListener("biotrip:memory-changed", changed);
    return () => {
      abort.abort();
      window.removeEventListener("biotrip:memory-changed", changed);
    };
  }, []);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await fn();
      onChanged();
    } catch (e) {
      if (!loaded) setError(e instanceof Error ? e.message : "记忆读取失败。");
      else notify({ kind: "error", text: e instanceof Error ? e.message : "操作失败。" });
    } finally {
      setBusy(false);
    }
  }
  async function refresh() {
    const v = await request<{
      memories: MemoryItem[];
      autoMemory: boolean;
      useMemory: boolean;
      useWhoop: boolean;
    }>("/api/memory");
    setItems(v.memories);
    setAuto(v.autoMemory);
    setUseMemory(v.useMemory);
    setUseWhoop(v.useWhoop);
    setLoaded(true);
  }
  function start(item?: MemoryItem) {
    setForget(false);
    setEdit(item ?? null);
    setDraft(item ? { ...item } : { ...EMPTY });
    setEditor(true);
  }
  return (
    <section className={css.memory} aria-label="我的记忆">
      {editor && (
        <div className={css.memoryIntro}>
          <h3>{edit ? "编辑记忆" : "添加记忆"}</h3>
        </div>
      )}
      {!editor ? (
        <>
          <label className={css.switchRow}>
            <span>
              <strong>使用已保存的记忆</strong>
              <small>对话和规划会参考有效偏好</small>
            </span>
            <ToggleSwitch
              label="使用已保存的记忆"
              checked={useMemory}
              disabled={busy || !loaded}
              onChange={(value) => {
                const previous = useMemory;
                setUseMemory(value);
                void run(async () => {
                  try {
                    await request("/api/agent/settings", {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ useMemory: value, useWhoop }),
                    });
                  } catch (e) {
                    setUseMemory(previous);
                    throw e;
                  }
                });
              }}
            />
          </label>
          <label className={css.switchRow}>
            <span>
              <strong>从对话中自动记忆</strong>
              <small>明确偏好自动保存，可随时修改或忘记</small>
            </span>
            <ToggleSwitch
              label="从对话中自动记忆"
              checked={auto}
              disabled={busy || !loaded}
              onChange={(value) => {
                const previous = auto;
                setAuto(value);
                void run(async () => {
                  try {
                    await request("/api/memory/settings", {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ autoMemory: value }),
                    });
                  } catch (error) {
                    setAuto(previous);
                    throw error;
                  }
                });
              }}
            />
          </label>
          <div className={css.toolbar}>
            <button type="button" onClick={() => start()} disabled={busy || !loaded}>
              ＋ 添加记忆
            </button>
            <select
              aria-label="筛选记忆范围"
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                setLimit(6);
              }}
            >
              <option value="all">全部记忆</option>
              <option value="global">长期偏好</option>
              <option value="journey">本次旅程</option>
              <option value="day">当天状态</option>
            </select>
          </div>
        </>
      ) : null}
      {error && (
        <p role="alert" className={css.error}>
          {error}
          <button type="button" onClick={() => void run(refresh)}>
            重试读取
          </button>
        </p>
      )}
      {!loaded && !error && <p>正在读取记忆…</p>}
      {editor && (
        <div className={css.memoryEditor}>
          <label>
            记住什么
            <textarea
              aria-label="记忆内容"
              maxLength={5000}
              value={draft.note}
              onChange={(e) => setDraft({ ...draft, note: e.target.value })}
            />
          </label>
          <label>
            适用范围
            <select
              value={draft.scope}
              onChange={(e) => {
                const scope = e.target.value as MemoryInput["scope"];
                changeScope(scope, draft.journeyId ?? journeyId);
              }}
            >
              <option value="global">长期偏好</option>
              <option value="journey" disabled={!journeys.length}>
                本次旅程
              </option>
              <option value="day" disabled={!journeys.length}>
                当天状态
              </option>
            </select>
          </label>
          {draft.scope !== "global" && (
            <label>
              指定旅程
              <select
                value={draft.journeyId ?? ""}
                onChange={(e) => changeScope(draft.scope, e.target.value)}
              >
                <option value="">选择旅程</option>
                {journeys.map((j) => (
                  <option value={j.id} key={j.id}>
                    {j.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            {draft.scope === "day" ? "有效至（目的地日期）" : "有效期（可选）"}
            <input
              aria-label="记忆有效期"
              type="date"
              value={draft.expiresOn ?? ""}
              onChange={(e) => setDraft({ ...draft, expiresOn: e.target.value || null })}
            />
          </label>
          <label className={css.switchRow}>
            <span>启用这条记忆</span>
            <ToggleSwitch
              label="启用这条记忆"
              checked={draft.enabled !== false}
              disabled={busy}
              onChange={(enabled) => setDraft({ ...draft, enabled })}
            />
          </label>
          <div className={css.toolbar}>
            <button
              type="button"
              disabled={
                busy ||
                !draft.note.trim() ||
                (draft.scope !== "global" && !draft.journeyId) ||
                (draft.scope === "day" && !draft.expiresOn)
              }
              onClick={() =>
                void run(async () => {
                  await request(edit ? `/api/memory/${edit.id}` : "/api/memory", {
                    method: edit ? "PATCH" : "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      ...draft,
                      ...(edit ? { version: edit.version } : {}),
                    }),
                  });
                  setEditor(false);
                  notify({ text: edit ? "记忆已更新" : "已记下" });
                  await refresh();
                })
              }
            >
              保存记忆
            </button>
            <button type="button" disabled={busy} onClick={() => setEditor(false)}>
              返回记忆列表
            </button>
            {edit && !forget && (
              <button type="button" disabled={busy} onClick={() => setForget(true)}>
                忘记这条记忆
              </button>
            )}
            {edit && forget && (
              <div className={css.forget}>
                <button type="button" disabled={busy} onClick={() => setForget(false)}>
                  保留
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await request("/api/memory", {
                        method: "DELETE",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ id: edit.id }),
                      });
                      setEditor(false);
                      setItems((prev) => prev.filter((m) => m.id !== edit.id));
                      notify({ text: "已忘记这条记忆" });
                      await refresh();
                    })
                  }
                >
                  确认忘记
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      {!editor ? (
        <div className={css.memoryList}>
          {visible.slice(0, limit).map((m) => (
            <article key={m.id} className={css.memoryCard}>
              <button type="button" className={css.memoryNote} onClick={() => start(m)} disabled={busy}>
                <strong>{m.note}</strong>
                <span>{m.enabled ? "›" : "已停用 ›"}</span>
              </button>
              <small>
                {m.scope === "global" ? "长期偏好" : m.scope === "day" ? "当天状态" : "本次旅程"} ·{" "}
                {(
                  {
                    manual: "手动添加",
                    chat: "来自对话",
                    choice: "来自选择",
                    feedback: "来自反馈",
                    profile: "来自档案",
                  } as Record<string, string>
                )[m.source] ?? m.source}
                {m.journeyId ? ` · ${journeys.find((j) => j.id === m.journeyId)?.title ?? "指定旅程"}` : ""}
              </small>
              <small>{m.expiresOn ? `有效至 ${m.expiresOn}` : `更新于 ${m.updatedAt.slice(0, 10)}`}</small>
            </article>
          ))}
          {limit < visible.length && (
            <button type="button" onClick={() => setLimit((n) => n + 6)}>
              再看 {Math.min(6, visible.length - limit)} 条
            </button>
          )}
        </div>
      ) : null}
      {!editor && loaded && !visible.length && (
        <p>
          {items.length
            ? "这个范围还没有记忆，试试其他筛选。"
            : "还没有记忆。可以手动添加，也可以在对话中告诉我你的习惯。"}
        </p>
      )}
    </section>
  );
}
