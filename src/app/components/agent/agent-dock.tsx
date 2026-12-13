"use client";
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { readDay } from "@/lib/day-guide";
import { StatusNotice, useNotice } from "../ui/notices";
import { MODES, MODE_KEYS, STYLES } from "@/lib/companion";
import type { Journey } from "@/lib/journey-types";
import type { ActionResult, AgentMessage, Conversation } from "@/lib/agent/types";
import { Icon } from "../zen-ui";
import { Dialog } from "@base-ui/react/dialog";
import { Menu } from "@base-ui/react/menu";
import {
  Heart,
  Leaf,
  Footprints,
  Coffee,
  Bookmark,
  CalendarDays,
  Clock3,
  Sparkles,
  CornerDownLeft,
  ShieldCheck,
  ArrowLeft,
  ArrowUp,
  MoreHorizontal,
  Square,
  SquarePen,
  ChevronDown,
  BookOpen,
  History,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { AssistantBlocks } from "./assistant-blocks";
import { AgentSettings } from "./agent-settings";
import { MemoryManager } from "./memory-manager";
import { proactiveSuggestion } from "@/lib/agent/proactive";
import { AgentJobPanel } from "./job-panel";
import css from "./agent.module.css";

function PlainMessage({ content }: { content: string }) {
  return <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{content}</p>;
}
const RichMessage = lazy(() =>
  import("./assistant-message")
    .then((m) => ({ default: m.AssistantMessage }))
    .catch(() => ({ default: PlainMessage })),
);
function AssistantMessage({ content }: { content: string }) {
  const plain = <PlainMessage content={content} />;
  // Most short replies and status messages need no Markdown parser.
  if (!/[#*~_\x60|<>\[\]]|https?:|(?:^|\n)\s*(?:[-+]|\d+\.)\s/m.test(content)) return plain;
  return (
    <Suspense fallback={plain}>
      <RichMessage content={content} />
    </Suspense>
  );
}
type Request = <T>(url: string, options?: RequestInit) => Promise<T>;
const draftKey = (journey: string | null, thread: string | null) =>
  thread ? "conversation:" + thread : "journey:" + (journey || "");

function ConversationHistory({
  rows,
  current,
  journeys,
  disabled,
  onNew,
  onSelect,
  onRemove,
}: {
  rows: Conversation[];
  current: string | null;
  journeys: Journey[];
  disabled: boolean;
  onNew: () => void;
  onSelect: (chat: Conversation) => void;
  onRemove: (chat: Conversation) => Promise<void>;
}) {
  const [removing, setRemoving] = useState<string | null>(null);
  return (
    <div className={css.history}>
      <button type="button" disabled={disabled} className={css.startThread} onClick={onNew}>
        <SquarePen size={16} />
        新建会话
      </button>
      {rows.map((chat) => {
        const trip = chat.journeyId && journeys.find((j) => j.id === chat.journeyId);
        const when = new Date(chat.updatedAt);
        const stamp = Number.isFinite(when.getTime())
          ? when.toLocaleString("zh-CN", {
              month: "numeric",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
              hour12: false,
            })
          : "";
        return (
          <div className={css.thread} key={chat.id} data-current={current === chat.id}>
            <button
              type="button"
              className={css.threadTitle}
              disabled={disabled}
              aria-current={current === chat.id ? "true" : undefined}
              onClick={() => onSelect(chat)}
            >
              <strong>{chat.title}</strong>
              <span>
                {trip ? trip.title : "自由对话"} · {stamp}
              </span>
            </button>
            {removing === chat.id ? (
              <div className={css.removeThread} role="group" aria-label={"确认删除 " + chat.title}>
                <span>删除对话和草稿？</span>
                <button type="button" disabled={disabled} onClick={() => setRemoving(null)}>
                  取消
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    setRemoving(null);
                    void onRemove(chat);
                  }}
                >
                  确认删除
                </button>
              </div>
            ) : (
              <button
                type="button"
                className={css.trash}
                aria-label={"删除对话 " + chat.title}
                disabled={disabled}
                onClick={() => setRemoving(chat.id)}
              >
                <Trash2 size={17} />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

function sizeComposer(field: HTMLTextAreaElement | null) {
  if (!field) return;
  field.style.height = "auto";
  field.style.height = field.scrollHeight + "px";
}

export function AgentDock({
  now,
  journeys,
  journeyId,
  request,
  onSaved,
  beforeAction,
  onMemoryChanged,
  disabled,
  openSignal = 0,
  hideLauncher = false,
  openRequest,
  onBodyChanged,
  onCollectionsChanged,
}: {
  now: number;
  journeys: Journey[];
  journeyId: string | null;
  request: Request;
  onSaved: (journey: Journey) => void;
  beforeAction: () => Promise<unknown>;
  onMemoryChanged: () => void;
  disabled?: boolean;
  openSignal?: number;
  hideLauncher?: boolean;
  openRequest?: { id: number; prompt?: string };
  onBodyChanged?: () => void;
  onCollectionsChanged?: () => void;
}) {
  const [open, setOpen] = useState(false),
    [section, setSection] = useState<"chat" | "memory" | "history" | "settings" | "journeys">("chat"),
    [target, setTarget] = useState<string | null>(journeyId),
    [conversation, setConversation] = useState<string | null>(null),
    [conversations, setConversations] = useState<Conversation[]>([]),
    [messages, setMessages] = useState<AgentMessage[]>([]),
    [text, setText] = useState(""),
    [privateTurn, setPrivateTurn] = useState(false),
    [busy, setBusy] = useState(false),
    [stream, setStream] = useState(""),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false),
    [status, setStatus] = useState("正在理解你的安排…"),
    [canCancel, setCanCancel] = useState(false);
  const alive = useRef(true),
    sending = useRef(false),
    creatingConversation = useRef(false),
    log = useRef<HTMLDivElement>(null),
    signalSeen = useRef(openSignal),
    selectedHistory = useRef<string | null>(null),
    scrollToEnd = useRef(true),
    sendAbort = useRef<AbortController | null>(null),
    requestSeen = useRef(0),
    pageRef = useRef<HTMLDivElement>(null);
  const [dismissedSuggestion, setDismissedSuggestion] = useState("");
  const suggestion = proactiveSuggestion(journeys.find((j) => j.id === journeyId) ?? null);
  const current = journeys.find((j) => j.id === target);
  const day = current?.planCurrent && current.plan && now ? readDay(current, now) : null;
  const stop = day?.transfer;
  const protectedName = day?.anchor?.name;
  const modes = MODE_KEYS.filter((m) => !current?.draft.trip?.companion?.avoid?.includes(m)).map(
    (m) => MODES[m],
  );
  const finished = current?.status === "completed";
  const draft = !day && !finished ? current?.draft.trip : undefined;
  const city = draft?.destinationCity;
  const arrival = draft?.companion?.arrival;
  const lastThread = useRef(new Map<string | null, string | null>());
  const drafts = useRef(new Map<string, { text: string; privateTurn: boolean }>());

  const notify = useNotice();
  const stopName = stop?.name;
  const important = protectedName ? "保留「" + protectedName + "」和固定预约" : "保留重要安排";
  const ideas = finished
    ? [
        { icon: Heart, label: "回顾这次旅行", prompt: "帮我回顾走过的地方，看看哪次调整后轻松些。" },
        { icon: Bookmark, label: "下次还想去", prompt: "帮我整理下次想再去的地方，先别写入记忆。" },
      ]
    : day && stop
      ? [
          {
            icon: Footprints,
            label: "少走一点",
            prompt: "想少走点，" + important + "。先给我看调整前后的区别。",
          },
          {
            icon: Coffee,
            label: "坐下来歇歇",
            prompt:
              day.style === "flexible"
                ? "找两处顺路又能坐下的备选，先别排进日程。"
                : "附近想坐一会儿，找个不太吵的地方。",
          },
          {
            icon: Leaf,
            label: "想安静些",
            prompt:
              "今天想听听自然声。帮我在「" + stopName + "」附近找两处可能适合的地方，标出需要确认的情况。",
          },
          {
            icon: Clock3,
            label: modes.length ? "几点动身？" : "时间够吗？",
            prompt: modes.length
              ? "帮我查去「" + stopName + "」的路线，比较" + modes.join("、") + "，算上接驳和预留时间。"
              : "交通我自己安排，只看看时间够不够。",
          },
        ]
      : day
        ? [
            { icon: CalendarDays, label: "看看明天", prompt: "帮我看看下一天的第一站和预约。" },
            { icon: Heart, label: "回顾今天", prompt: "帮我回顾今天，先别改行程。" },
          ]
        : city
          ? [
              {
                icon: CalendarDays,
                label: "接着安排",
                prompt: "继续这趟" + city + "旅行，保留已有预约，先给我看建议。",
              },
              {
                icon: Coffee,
                label: arrival ? "抵达后歇歇" : "轻松的第一天",
                prompt: arrival
                  ? "到" + city + "后先安顿好，帮我把第一天留松一点。"
                  : "去" + city + "的第一天不想赶，找个适合坐下歇脚的地方。",
              },
            ]
          : [
              {
                icon: CalendarDays,
                label: "计划一趟旅行",
                prompt: "想安排一趟轻松的旅行，先陪我挑挑目的地。",
              },
              { icon: Leaf, label: "想去有绿意的地方", prompt: "想去安静有绿意的地方，先给我几个方向。" },
            ];
  const welcome = finished
    ? "想留住哪一刻？"
    : day?.current
      ? "这站逛得怎么样？"
      : day?.before
        ? "出发前，想再看看什么？"
        : day?.style === "flexible"
          ? "接下来想怎么逛？"
          : day
            ? "今天想怎么过？"
            : city
              ? city + "这趟，想先安排什么？"
              : "想去哪儿走走？";
  // A shortcut can prepare an editable question, but must never replace an unsent draft.
  const addPrompt = useCallback((draft: string, prompt: string) => {
    if (draft.includes(prompt)) return;
    const joined = draft.trim() ? draft + "\n" + prompt : prompt;
    if (joined.length > 4000) {
      setError("输入框快满了，先保留你写的内容。");
      return;
    }
    setText(joined);
  }, []);
  function fillPrompt(prompt: string) {
    addPrompt(text, prompt);
    composer.current?.focus({ preventScroll: true });
  }
  const composer = useRef<HTMLTextAreaElement>(null);
  // Base UI can mount this portal after the parent effect, including with a prefilled draft.
  const mountComposer = useCallback((field: HTMLTextAreaElement | null) => {
    composer.current = field;
    if (!field) return;
    let width = -1;
    const observer = new ResizeObserver(() => {
      if (field.clientWidth === width) return;
      width = field.clientWidth;
      sizeComposer(field);
    });
    observer.observe(field);
    sizeComposer(field);
    return () => {
      observer.disconnect();
      composer.current = null;
    };
  }, []);
  useLayoutEffect(() => sizeComposer(composer.current), [text]);
  const onSavedRef = useRef(onSaved);
  useEffect(() => {
    onSavedRef.current = onSaved;
  }, [onSaved]);
  const receiveJourney = useCallback((j: Journey) => onSavedRef.current(j), []);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const changeTarget = useCallback(
    (next: string | null, thread?: string) => {
      if (next === target && (!thread || thread === conversation)) return text;
      // Keep each draft and its privacy choice in this tab only, scoped to its conversation.
      lastThread.current.set(target, conversation);
      const key = draftKey(target, conversation);
      if (text || privateTurn) drafts.current.set(key, { text, privateTurn });
      else drafts.current.delete(key);
      const selected = thread ?? lastThread.current.get(next) ?? null;
      const nextKey = draftKey(next, selected);
      const previous = drafts.current.get(nextKey);
      drafts.current.delete(nextKey);
      selectedHistory.current = selected;
      setConversation(selected);
      setMessages([]);
      setStream("");
      setText(previous?.text ?? "");
      setPrivateTurn(previous?.privateTurn ?? false);
      setTarget(next);
      return previous?.text ?? "";
    },
    [target, text, privateTurn, conversation],
  );
  const launch = useCallback(() => {
    if (sending.current || creatingConversation.current) {
      setOpen(true);
      setSection("chat");
      return;
    }
    scrollToEnd.current = true;
    const draft = changeTarget(journeyId);
    setOpen(true);
    setSection("chat");
    setError("");
    setLoading(true);
    return draft;
  }, [journeyId, changeTarget]);
  useEffect(() => {
    if (openRequest && openRequest.id !== requestSeen.current) {
      requestSeen.current = openRequest.id;
      queueMicrotask(() => {
        const draft = launch();
        if (openRequest.prompt && draft !== undefined) addPrompt(draft, openRequest.prompt);
      });
    }
  }, [openRequest, launch, addPrompt]);
  useEffect(() => {
    if (!open || !window.visualViewport) return;
    const viewport = window.visualViewport;
    const resize = () => {
      pageRef.current?.style.setProperty("--assistant-width", `${window.innerWidth}px`);
      pageRef.current?.style.setProperty("--assistant-height", `${viewport.height}px`);
      pageRef.current?.style.setProperty("--assistant-top", `${viewport.offsetTop}px`);
    };
    resize();
    viewport.addEventListener("resize", resize);
    viewport.addEventListener("scroll", resize);
    return () => {
      viewport.removeEventListener("resize", resize);
      viewport.removeEventListener("scroll", resize);
    };
  }, [open]);
  useEffect(() => {
    if (openSignal !== signalSeen.current) {
      signalSeen.current = openSignal;
      queueMicrotask(launch);
    }
  }, [openSignal, launch]);
  useEffect(() => {
    if (!open || sending.current || creatingConversation.current) return;
    const abort = new AbortController();
    void request<{ conversations: Conversation[] }>("/api/agent/conversations", { signal: abort.signal })
      .then(async (v) => {
        if (abort.signal.aborted) return;
        setConversations(v.conversations);
        const match =
          v.conversations.find((c) => c.id === selectedHistory.current && c.journeyId === target) ??
          v.conversations.find((c) => c.journeyId === target);
        if (match) {
          const loaded = await request<{ messages: AgentMessage[] }>(`/api/agent/conversations/${match.id}`, {
            signal: abort.signal,
          });
          if (abort.signal.aborted) return;
          setConversation(match.id);
          setMessages(loaded.messages);
        } else {
          setConversation(null);
          setMessages([]);
        }
      })
      .catch((e) => {
        if (!abort.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [open, target, request]);
  useEffect(() => {
    const node = log.current;
    if (node && (scrollToEnd.current || node.scrollHeight - node.scrollTop - node.clientHeight < 250)) {
      node.scrollTop = node.scrollHeight;
      scrollToEnd.current = false;
    }
  }, [messages, stream, section]);
  async function loadConversation(c: Conversation) {
    if (sending.current || creatingConversation.current || loading) return;
    scrollToEnd.current = true;
    setError("");
    setLoading(true);
    try {
      const v = await request<{ messages: AgentMessage[] }>(`/api/agent/conversations/${c.id}`);
      changeTarget(c.journeyId, c.id);
      selectedHistory.current = c.id;
      setConversation(c.id);
      setMessages(v.messages);
      setSection("chat");
    } catch (e) {
      setError(e instanceof Error ? e.message : "读取失败");
    } finally {
      setLoading(false);
    }
  }
  async function deleteConversation(chat: Conversation) {
    if (loading || sending.current || creatingConversation.current) return;
    setLoading(true);
    setError("");
    try {
      await request(`/api/agent/conversations/${chat.id}`, { method: "DELETE" });
      if (!alive.current) return;
      drafts.current.delete(draftKey(chat.journeyId, chat.id));
      if (lastThread.current.get(chat.journeyId) === chat.id) lastThread.current.delete(chat.journeyId);
      setConversations((old) => old.filter((item) => item.id !== chat.id));
      if (conversation === chat.id) {
        selectedHistory.current = null;
        setConversation(null);
        setMessages([]);
        setPrivateTurn(false);
        setText("");
      }
      notify({ text: "已删除对话" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "删除失败");
    } finally {
      if (alive.current) setLoading(false);
    }
  }
  async function newConversation() {
    if (sending.current || creatingConversation.current || loading) return;
    creatingConversation.current = true;
    setLoading(true);
    setError("");
    setSection("chat");
    try {
      const { id } = await request<{ id: string }>("/api/agent/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ journeyId: target }),
      });
      if (!alive.current) return;
      if (conversation) changeTarget(target, id);
      selectedHistory.current = id;
      scrollToEnd.current = true;
      setConversation(id);
      setConversations((old) => [
        { id, journeyId: target, title: "新的对话", updatedAt: new Date().toISOString() },
        ...old,
      ]);
      setMessages([]);
      setStream("");
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : "新建会话失败，请重试。");
    } finally {
      creatingConversation.current = false;
      if (alive.current) setLoading(false);
    }
  }
  async function send(answer?: string) {
    const input = answer ?? text;
    if (!input.trim() || sending.current || creatingConversation.current || loading) return;
    sending.current = true;
    scrollToEnd.current = true;
    setBusy(true);
    setError("");
    setStream("");
    setStatus("正在理解你的安排…");
    const controller = new AbortController();
    sendAbort.current = controller;
    setCanCancel(true);
    const content = input.trim(),
      id = crypto.randomUUID();
    const keepDraft = answer !== undefined && text.trim().length > 0;
    if (!keepDraft) setText("");
    let chatId = conversation;
    try {
      if (!chatId) {
        chatId = (
          await request<{ id: string }>("/api/agent/conversations", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ journeyId: target }),
          })
        ).id;
        setConversation(chatId);
        selectedHistory.current = chatId;
      }
      setMessages((old) => [...old, { id, role: "user", content, createdAt: new Date().toISOString() }]);
      const response = await fetch("/api/agent/messages", {
        signal: controller.signal,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: chatId,
          messageId: id,
          text: content,
          privateTurn,
        }),
      });
      if (!response.ok || !response.body) {
        const v = (await response.json()) as { error?: string };
        throw new Error(v.error || "对话暂时不可用");
      }
      const reader = response.body.getReader(),
        decoder = new TextDecoder();
      let buffer = "";
      let completed = false;
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split("\n\n");
          buffer = events.pop() ?? "";
          for (const block of events) {
            const name = /^event: (.+)$/m.exec(block)?.[1],
              data = /^data: (.+)$/m.exec(block)?.[1];
            if (!data) continue;
            const v = JSON.parse(data);
            if (name === "text" && alive.current) setStream(v.text);
            if (name === "status" && alive.current) {
              setStatus(v.message);
              setStream("");
            }
            if (name === "error") throw new Error(v.error);
            if (name === "done") {
              completed = true;
              if (alive.current) {
                setMessages((old) => [...old, v.message]);
                if (!keepDraft) setPrivateTurn(false);
                setStream("");
                onMemoryChanged();
              }
            }
          }
        }
        if (!completed) throw new Error("连接已中断，可以重新打开对话恢复已保存的回复。");
      } finally {
        await reader.cancel().catch(() => undefined);
        reader.releaseLock();
      }
    } catch (e) {
      if (alive.current) {
        setStream("");
        if (!keepDraft) setText(content);
        setMessages((old) => old.filter((m) => m.id !== id));
        setError(
          controller.signal.aborted
            ? keepDraft
              ? "已停止回复"
              : "已停止回复，原文已放回输入框"
            : e instanceof Error
              ? e.message
              : "发送失败。",
        );
      }
    } finally {
      sendAbort.current = null;
      setCanCancel(false);
      sending.current = false;
      if (alive.current) setBusy(false);
    }
  }
  async function decide(message: AgentMessage, decision: "apply" | "discard") {
    if (!message.card || sending.current || creatingConversation.current || loading) return;
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      if (decision === "apply") await beforeAction();
      const result = await request<ActionResult>(`/api/agent/actions/${message.card.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      setMessages((old) =>
        old.map((m) =>
          m.id === message.id
            ? {
                ...m,
                card: {
                  ...m.card!,
                  state: decision === "apply" ? (result.state ?? "applied") : "discarded",
                  result,
                },
              }
            : m,
        ),
      );
      if (result.journey) {
        receiveJourney(result.journey);
        if (message.card.action.type === "create") setTarget(result.journey.id);
      }
      if (result.notice) notify({ text: result.notice, kind: "info" });
      else if (decision === "discard") notify({ text: "已跳过这条建议", kind: "info" });
      else if (result.journey) notify({ text: "行程已更新" });
      else if (result.bodyChanged) notify({ text: "这次感受已记下" });
      else if (result.collectionsChanged) notify({ text: "清单已更新" });
      if (result.forgotten) onMemoryChanged();
      if (result.bodyChanged) onBodyChanged?.();
      if (result.collectionsChanged) onCollectionsChanged?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失败。");
      if (conversation)
        try {
          const saved = await request<{ messages: AgentMessage[] }>(
            `/api/agent/conversations/${conversation}`,
          );
          setMessages(saved.messages);
        } catch {
          /* The saved action can still be recovered on reopen. */
        }
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  return (
    <>
      {!hideLauncher && (
        <button
          type="button"
          className={css.launcher}
          aria-label="打开 BioTrip 对话助手"
          disabled={disabled}
          onClick={launch}
        >
          <Icon name="chat" size={21} />
          <span>聊聊旅程</span>
        </button>
      )}
      {!hideLauncher && !open && suggestion && dismissedSuggestion !== suggestion.key && (
        <aside className={css.proactive}>
          <small>{suggestion.basis}</small>
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              const draft = launch();
              if (draft !== undefined) addPrompt(draft, suggestion.prompt);
              setDismissedSuggestion(suggestion.key);
            }}
          >
            {suggestion.text} ↗
          </button>
          <button
            type="button"
            aria-label="收起今天的建议"
            onClick={() => setDismissedSuggestion(suggestion.key)}
          >
            ×
          </button>
        </aside>
      )}
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Popup data-notice-host="" ref={pageRef} className={css.page} initialFocus={pageRef}>
            <StatusNotice text={error} kind={error.startsWith("已停止") ? "info" : "error"} />
            <header className={css.pageHeader}>
              <button
                type="button"
                className={css.headerIcon}
                aria-label={section === "chat" ? "返回旅程" : "返回对话"}
                onClick={() => (section === "chat" ? setOpen(false) : setSection("chat"))}
              >
                <ArrowLeft size={22} />
              </button>
              <div className={css.headerTitle}>
                <small>{section === "chat" ? "BIOTRIP · 旅程助手" : "BIOTRIP"}</small>
                <Dialog.Title>
                  {section === "chat"
                    ? current?.title || "旅程助手"
                    : { journeys: "选择旅程", settings: "助手设置", memory: "旅行记忆", history: "对话历史" }[
                        section
                      ]}
                </Dialog.Title>
              </div>
              <button
                type="button"
                className={css.newConversation}
                aria-label="新建会话"
                title="新建会话"
                disabled={busy || loading}
                onClick={() => void newConversation()}
              >
                <SquarePen size={18} />
                <span>新对话</span>
              </button>
              <Menu.Root>
                <Menu.Trigger className={css.headerIcon} aria-label="更多对话选项">
                  <MoreHorizontal size={24} />
                </Menu.Trigger>
                <Menu.Portal>
                  <Menu.Positioner sideOffset={8} align="end" className={css.menuPositioner}>
                    <Menu.Popup className={css.moreMenu}>
                      <Menu.Item onClick={() => void newConversation()} disabled={busy || loading}>
                        <SquarePen size={18} />
                        新建会话
                      </Menu.Item>
                      <Menu.Item onClick={() => setSection("journeys")} disabled={busy || loading}>
                        <ChevronDown size={18} />
                        切换旅程
                      </Menu.Item>
                      <Menu.Item onClick={() => setSection("memory")}>
                        <BookOpen size={18} />
                        旅行记忆
                      </Menu.Item>
                      <Menu.Item
                        onClick={() => {
                          setSection("history");
                          void request<{ conversations: Conversation[] }>("/api/agent/conversations")
                            .then((v) => setConversations(v.conversations))
                            .catch((e) => setError(e.message));
                        }}
                        disabled={busy || loading}
                      >
                        <History size={18} />
                        对话历史
                      </Menu.Item>
                      <Menu.Item onClick={() => setSection("settings")}>
                        <SlidersHorizontal size={18} />
                        助手设置
                      </Menu.Item>
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.Root>
            </header>
            <div className={css.pageContent}>
              {section === "journeys" ? (
                <div className={css.history}>
                  <p className={css.settingsNote}>选择后，对话中的修改只针对这段旅程。</p>
                  {[
                    { id: "", title: "规划一段新旅程", detail: "从目的地和日期开始" },
                    ...journeys.map((j) => ({
                      id: j.id,
                      title: j.title,
                      detail: j.draft.trip?.departureDate || "日期待定",
                    })),
                  ].map((item) => (
                    <button
                      type="button"
                      className={css.journeyOption}
                      key={item.id}
                      aria-pressed={(target ?? "") === item.id}
                      disabled={busy || loading}
                      onClick={() => {
                        if ((target ?? "") !== item.id) {
                          setLoading(true);
                          changeTarget(item.id || null);
                        }
                        setSection("chat");
                      }}
                    >
                      <span>
                        <strong>{item.title}</strong>
                        <small>{item.detail}</small>
                      </span>
                      <span aria-hidden="true">{(target ?? "") === item.id ? "✓" : "›"}</span>
                    </button>
                  ))}
                </div>
              ) : section === "settings" ? (
                <div className={css.scroller}>
                  <AgentSettings onOpenMemory={() => setSection("memory")} />
                </div>
              ) : section === "memory" ? (
                <div className={css.scroller}>
                  <MemoryManager journeyId={target} journeys={journeys} onChanged={onMemoryChanged} />
                </div>
              ) : section === "history" ? (
                <ConversationHistory
                  rows={conversations}
                  current={conversation}
                  journeys={journeys}
                  disabled={busy || loading}
                  onNew={() => void newConversation()}
                  onSelect={(chat) => void loadConversation(chat)}
                  onRemove={deleteConversation}
                />
              ) : (
                <div className={css.chat}>
                  <div ref={log} className={css.messages} role="log" aria-label="旅行对话" aria-live="polite">
                    {!messages.length && !loading && (
                      <div className={css.welcome}>
                        <div className={css.companionMark}>
                          <Sparkles size={19} />
                        </div>
                        <h3>{welcome}</h3>
                        {draft && city && (
                          <div className={css.next}>
                            <div>
                              <span>草稿</span>
                              <time>{draft.departureDate?.slice(5).replace("-", "/") || "待定"}</time>
                              <strong>
                                {draft.originCity ? draft.originCity + " → " : ""}
                                {city}
                              </strong>
                            </div>
                            {arrival && (
                              <div>
                                <span>抵达</span>
                                <time>{arrival.time}</time>
                                <strong>预留 {arrival.buffer} 分钟</strong>
                              </div>
                            )}
                            {draft.planningStyle && (
                              <div>
                                <span>安排</span>
                                <strong>{STYLES[draft.planningStyle].name}</strong>
                              </div>
                            )}
                          </div>
                        )}
                        {!finished && day?.next && (
                          <div className={css.next}>
                            <div>
                              <span>{day.current ? "正在这里" : day.before ? "第一站" : "下一站"}</span>
                              <time>{day.next.time}</time>
                              <strong>{day.next.name}</strong>
                            </div>
                            {day.anchor && day.anchor !== day.next && (
                              <div>
                                <span>{day.anchor.fixed ? "预约" : "必去"}</span>
                                <time>{day.anchor.time}</time>
                                <strong>{day.anchor.name}</strong>
                              </div>
                            )}
                          </div>
                        )}
                        {!text.trim() && (
                          <div className={css.suggestions}>
                            {ideas.map(({ icon: Symbol, label, prompt }) => (
                              <button type="button" key={label} onClick={() => fillPrompt(prompt)}>
                                <Symbol size={17} />
                                <span>{label}</span>
                                <CornerDownLeft size={12} />
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                    {loading && <p role="status">正在准备对话…</p>}
                    {messages.map((m) => (
                      <article key={m.id} className={`${css.message} ${m.role === "user" ? css.user : ""}`}>
                        {m.role === "assistant" && <span className={css.assistantLabel}>旅程助手</span>}
                        {m.role === "assistant" ? (
                          <AssistantMessage content={m.content} />
                        ) : (
                          <p>{m.content}</p>
                        )}
                        {m.blocks?.length ? (
                          <AssistantBlocks
                            blocks={m.blocks}
                            messageId={m.id}
                            journey={current}
                            disabled={busy || loading}
                            onAnswer={(answer) => void send(answer)}
                            request={request}
                            onCollectionsChanged={onCollectionsChanged}
                          />
                        ) : null}
                        {m.card && !(m.card.action.type === "forget" && m.card.state === "applied") && (
                          <div className={css.card}>
                            <h4>{m.card.title}</h4>
                            <p>{m.card.summary}</p>
                            {m.card.access && ["create", "plan", "consult"].includes(m.card.action.type) && (
                              <small>
                                {[
                                  !m.card.access.memory && "不用旅行记忆",
                                  !m.card.access.body ? "不用身体记录" : !m.card.access.whoop && "不用 WHOOP",
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </small>
                            )}
                            {m.card.preview && (
                              <ul>
                                {m.card.preview.map((p, i) => (
                                  <li key={i}>
                                    <span>{p.before}</span>
                                    {p.after}
                                  </li>
                                ))}
                              </ul>
                            )}
                            {(m.card.action.type === "create" || m.card.action.type === "plan") && (
                              <p>
                                {m.card.action.draft.trip?.originCity} →{" "}
                                {m.card.action.draft.trip?.destinationCity}
                                <br />
                                {m.card.action.draft.trip?.departureDate} —{" "}
                                {m.card.action.draft.trip?.returnDate}
                              </p>
                            )}
                            {m.card.state === "proposed" &&
                            m.card.requiresApproval !== false &&
                            !["consult", "forget"].includes(m.card.action.type) ? (
                              <>
                                {"version" in m.card.action && m.card.action.version !== current?.version ? (
                                  <p>行程已更新，这份建议已失效，请重新生成。</p>
                                ) : (
                                  m.card.action.type !== "day_style" && (
                                    <p>
                                      {m.card.action.type === "collection"
                                        ? "确认后保存到这段旅程。"
                                        : m.card.action.type === "checkin" ||
                                            m.card.action.type === "feedback"
                                          ? "这次感受只用于当下安排。"
                                          : "确认后更新行程，也可以保留原安排。"}
                                    </p>
                                  )
                                )}
                                <div className={css.toolbar}>
                                  <button
                                    type="button"
                                    className={css.primary}
                                    disabled={
                                      busy ||
                                      loading ||
                                      ("version" in m.card.action &&
                                        m.card.action.version !== current?.version)
                                    }
                                    onClick={() => void decide(m, "apply")}
                                  >
                                    {m.card.action.type === "consult"
                                      ? "允许获取建议"
                                      : m.card.action.type === "create"
                                        ? "确认创建旅程"
                                        : m.card.action.type === "plan"
                                          ? "生成待确认方案"
                                          : m.card.action.type === "forget"
                                            ? "允许忘记"
                                            : m.card.action.type === "checkin" ||
                                                m.card.action.type === "feedback"
                                              ? "确认今天的感受"
                                              : m.card.action.type === "day_style"
                                                ? "确认切换"
                                                : m.card.action.type === "collection"
                                                  ? "确认保存"
                                                  : "确认修改"}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy || loading}
                                    onClick={() => void decide(m, "discard")}
                                  >
                                    {m.card.action.type === "collection" ||
                                    m.card.action.type === "checkin" ||
                                    m.card.action.type === "feedback"
                                      ? "暂不保存"
                                      : "保留原安排"}
                                  </button>
                                </div>
                              </>
                            ) : (
                              <small>
                                {
                                  (
                                    {
                                      applied:
                                        m.card.requiresApproval === false
                                          ? m.card.action.type === "forget"
                                            ? "已忘记"
                                            : "已开始准备建议"
                                          : "已应用",
                                      proposed: "这次处理尚未完成，请重新发送。",
                                      discarded: "已保留原安排或被后续方案替代",
                                      applying: "操作已提交，正在确认",
                                      failed: "未应用，请重新生成",
                                    } as Record<string, string>
                                  )[m.card.state]
                                }
                              </small>
                            )}
                            {m.card.result?.notice && <p role="status">{m.card.result.notice}</p>}
                            {m.card.result?.jobId && (
                              <AgentJobPanel
                                id={m.card.result.jobId}
                                request={request}
                                onSaved={receiveJourney}
                              />
                            )}
                          </div>
                        )}
                        {m.memories?.map((memory) => (
                          <div className={css.remembered} key={memory.id}>
                            <span>已记住：{memory.note}</span>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                try {
                                  await request(memory.undoId ? "/api/memory/undo" : "/api/memory", {
                                    method: memory.undoId ? "POST" : "DELETE",
                                    headers: {
                                      "Content-Type": "application/json",
                                    },
                                    body: JSON.stringify({ id: memory.id }),
                                  });
                                  setMessages((old) =>
                                    old.map((x) => ({
                                      ...x,
                                      memories: x.memories?.filter((v) => v.id !== memory.id),
                                    })),
                                  );
                                  onMemoryChanged();
                                } catch (e) {
                                  setError(e instanceof Error ? e.message : "撤销失败");
                                }
                              }}
                            >
                              撤销记忆
                            </button>
                          </div>
                        ))}
                      </article>
                    ))}
                    {busy && (
                      <article className={css.message}>
                        <span className={css.assistantLabel}>旅程助手</span>
                        <AssistantMessage content={stream || status} />
                        {!stream && (
                          <span className={css.thinkingDots} aria-hidden="true">
                            <i />
                            <i />
                            <i />
                          </span>
                        )}
                      </article>
                    )}
                  </div>
                  <div className={css.turnAccess}>
                    <button
                      type="button"
                      aria-pressed={privateTurn}
                      disabled={busy}
                      onClick={() => setPrivateTurn((v) => !v)}
                    >
                      <ShieldCheck size={16} aria-hidden="true" />
                      {privateTurn ? "这条已排除记忆和身体记录" : "这条不用记忆和身体记录"}
                    </button>
                    {privateTurn && <small>只用当前消息和行程，对话仍会保存。</small>}
                  </div>
                  <div className={css.composer}>
                    <textarea
                      ref={mountComposer}
                      aria-label="对话内容"
                      placeholder="说说你想怎样安排…"
                      maxLength={4000}
                      rows={1}
                      value={text}
                      disabled={busy}
                      onChange={(e) => setText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          void send();
                        }
                      }}
                    />
                    {busy ? (
                      <button
                        type="button"
                        className={css.sendButton}
                        aria-label="停止回复"
                        onClick={() => sendAbort.current?.abort()}
                        disabled={!canCancel}
                      >
                        <Square size={18} />
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={css.sendButton}
                        aria-label="发送消息"
                        disabled={loading || !text.trim()}
                        onClick={() => void send()}
                      >
                        <ArrowUp size={22} />
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
