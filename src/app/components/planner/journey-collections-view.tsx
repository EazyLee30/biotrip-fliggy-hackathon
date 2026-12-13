"use client";
import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  ListChecks,
  MapPin,
  Plus,
  Trash2,
} from "lucide-react";
import type { Journey } from "@/lib/journey-types";
import type { JourneyCollectionItem } from "@/lib/journey-collections";
import { AppSheet } from "../ui/app-sheet";
import { SwipeDeck } from "../ui/swipe-deck";
import { useNotice } from "../ui/notices";
import css from "./collections.module.css";

type Request = <T>(url: string, options?: RequestInit) => Promise<T>;
type Kind = JourneyCollectionItem["kind"];
type Props = {
  journey: Journey;
  request: Request;
  onAsk: (prompt: string) => void;
  revision: number;
  onChanged: () => void;
};
const sections = [
  {
    id: "backlog",
    name: "待安排",
    icon: MapPin,
    input: "添加想去的地方",
    prompt: "找两个适合当前行程、能轻松停留的地方。",
  },
  {
    id: "checklist",
    name: "旅行清单",
    icon: ListChecks,
    input: "添加清单事项",
    prompt: "根据当前行程，准备一份简短的出发核对清单。",
  },
] as const;
const PAGE_SIZE = 6;

export function JourneyCollectionsView({ journey, request, onAsk, revision, onChanged }: Props) {
  const [items, setItems] = useState<JourneyCollectionItem[]>([]);
  const [tab, setTab] = useState("backlog");
  const [draft, setDraft] = useState({ backlog: "", checklist: "" });
  const [page, setPage] = useState({ backlog: 0, checklist: 0 });
  const [removing, setRemoving] = useState<JourneyCollectionItem | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [pending, setPending] = useState(false);
  const [loading, setLoading] = useState(true);
  const lock = useRef(false);
  const notify = useNotice();
  const endpoint = `/api/journeys/${journey.id}/collections`;
  useEffect(() => {
    const abort = new AbortController();
    request<{ items: JourneyCollectionItem[] }>(endpoint, { signal: abort.signal })
      .then((v) => {
        if (!abort.signal.aborted) {
          setItems(v.items);
          setLoading(false);
          setError("");
        }
      })
      .catch((e) => {
        if (!abort.signal.aborted) {
          setError(e instanceof Error ? e.message : "暂时无法读取收藏");
          setLoading(false);
        }
      });
    return () => abort.abort();
  }, [endpoint, request, revision, retry]);
  async function mutate(operation: Record<string, unknown>) {
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    try {
      const value = await request<{ items: JourneyCollectionItem[] }>(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedVersion: journey.version, ...operation }),
      });
      setItems(value.items);
      setError("");
      if (operation.operation === "remove") {
        setRemoving(null);
        notify({ text: "已移除" });
      }
      onChanged();
      return true;
    } catch (e) {
      notify({ kind: "error", text: e instanceof Error ? e.message : "保存失败，请重试。" });
      return false;
    } finally {
      lock.current = false;
      setPending(false);
    }
  }
  async function add(kind: Kind) {
    const title = draft[kind].trim();
    if (!title) return;
    const created = await mutate({
      operation: "add",
      kind,
      requestId: crypto.randomUUID(),
      items: [{ title }],
    });
    if (created) {
      setDraft((prev) => (prev[kind] === draft[kind] ? { ...prev, [kind]: "" } : prev));
      setPage((prev) => ({ ...prev, [kind]: 0 }));
      notify({ text: kind === "backlog" ? "已放进待安排" : "已加入清单" });
    }
  }
  if (loading)
    return (
      <div className={css.root} role="status">
        正在打开收藏…
      </div>
    );
  if (error)
    return (
      <div className={css.root}>
        <section className={css.empty}>
          <p role="alert">{error}</p>
          <button
            onClick={() => {
              setLoading(true);
              setRetry((v) => v + 1);
            }}
          >
            重新加载
          </button>
        </section>
      </div>
    );
  return (
    <div className={css.root}>
      <SwipeDeck
        label="旅行收藏类型"
        active={tab}
        onChange={setTab}
        pages={sections.map(({ id, name, icon: Icon, input, prompt }) => {
          const list = items.filter((item) => item.kind === id);
          const checklist = id === "checklist";
          const done = list.filter((item) => item.checked).length;
          const pages = Math.ceil(list.length / PAGE_SIZE);
          const index = Math.min(page[id], Math.max(pages - 1, 0));
          const changePage = (n: number) => setPage((prev) => ({ ...prev, [id]: n }));
          return {
            id,
            name,
            tab: (
              <span className={css.tab}>
                <Icon size={16} />
                {name}
                {!!list.length && (
                  <small>
                    {checklist ? done + "/" : ""}
                    {list.length}
                  </small>
                )}
              </span>
            ),
            content: (
              <div className={css.panel}>
                <form
                  className={css.add}
                  onSubmit={(e) => {
                    e.preventDefault();
                    void add(id);
                  }}
                >
                  <input
                    aria-label={input}
                    value={draft[id]}
                    maxLength={160}
                    autoComplete="off"
                    onChange={(e) => setDraft({ ...draft, [id]: e.target.value })}
                    placeholder={input}
                  />
                  <button disabled={pending || !draft[id].trim()} aria-label="添加">
                    <Plus size={20} />
                  </button>
                </form>
                {list.length ? (
                  <div className={css.items}>
                    {list.slice(index * PAGE_SIZE, (index + 1) * PAGE_SIZE).map((item) => (
                      <article key={item.id} data-checked={item.checked}>
                        {checklist ? (
                          <button
                            className={css.check}
                            aria-label={`${item.checked ? "取消完成" : "完成"}${item.title}`}
                            aria-pressed={item.checked}
                            disabled={pending}
                            onClick={() =>
                              void mutate({ operation: "check", id: item.id, checked: !item.checked })
                            }
                          >
                            <span>{item.checked && <Check size={14} />}</span>
                          </button>
                        ) : null}
                        <div>
                          {item.detail ? (
                            <details>
                              <summary>
                                {item.title}
                                <ChevronRight size={15} />
                              </summary>
                              <p>{item.detail}</p>
                            </details>
                          ) : (
                            <h2>{item.title}</h2>
                          )}
                          {(!checklist || item.sourceUrl) && (
                            <div className={css.actions}>
                              {!checklist && (
                                <button
                                  onClick={() =>
                                    onAsk(`请把待安排中的「${item.title}」加入当前旅程，先给我时间安排预览。`)
                                  }
                                >
                                  安排进旅程 <ArrowUpRight size={14} />
                                </button>
                              )}
                              {item.sourceUrl && (
                                <a href={item.sourceUrl} target="_blank" rel="noreferrer">
                                  来源 <ArrowUpRight size={13} />
                                </a>
                              )}
                            </div>
                          )}
                        </div>
                        <button
                          className={css.remove}
                          aria-label={`移除${item.title}`}
                          disabled={pending}
                          onClick={() => setRemoving(item)}
                        >
                          <Trash2 size={16} />
                        </button>
                      </article>
                    ))}
                    {pages > 1 && (
                      <div className={css.pages}>
                        <button aria-label="上一页" disabled={!index} onClick={() => changePage(index - 1)}>
                          <ChevronLeft size={17} />
                        </button>
                        <span aria-live="polite">
                          {index + 1} / {pages}
                        </span>
                        <button
                          aria-label="下一页"
                          disabled={index === pages - 1}
                          onClick={() => changePage(index + 1)}
                        >
                          <ChevronRight size={17} />
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className={css.empty}>
                    <Icon size={26} />
                    <p>{checklist ? "出发前，有什么要记得带的？" : "没排进今天的，先收在这里。"}</p>
                    <button onClick={() => onAsk(prompt)}>
                      {checklist ? "请助手列清单" : "找两个轻松的去处"} <ArrowUpRight size={16} />
                    </button>
                  </div>
                )}
              </div>
            ),
          };
        })}
      />
      {removing && (
        <AppSheet
          title={removing.kind === "backlog" ? "从待安排移除？" : "从清单移除？"}
          busy={pending}
          onClose={() => setRemoving(null)}
          footer={
            <div className={css.confirm}>
              <button disabled={pending} onClick={() => setRemoving(null)}>
                保留
              </button>
              <button
                disabled={pending}
                onClick={() => void mutate({ operation: "remove", id: removing.id })}
              >
                {pending ? "移除中…" : "确认移除"}
              </button>
            </div>
          }
        >
          <p className={css.name}>{removing.title}</p>
        </AppSheet>
      )}
    </div>
  );
}
