"use client";

import { SwipeDeck } from "../ui/swipe-deck";
import { useNotice, StatusNotice } from "../ui/notices";
import { ChevronDown, Globe2 } from "lucide-react";
import ui from "./share-dialog.module.css";
import { ToggleSwitch } from "../toggle-switch";
import { useRef, useState } from "react";
import type { Journey } from "@/lib/journey-types";
import {
  DEFAULT_SHARE_OPTIONS,
  publicJourneySnapshot,
  type ShareOptions,
  type JourneyShareSnapshot,
} from "@/lib/journey-share";
import { shareThroughSystem } from "@/lib/browser-share";
import { PublicVisuals } from "./public-visuals";
import { SharePosterPanel } from "./share-poster-panel";
import { SELECTABLE_SHARE_ASSETS, shareCoverAsset, coverCaption } from "@/lib/visual-assets";
import { Icon, Modal } from "../zen-ui";
import styles from "../zen-dashboard.module.css";

export function ShareDialog({
  journey,
  onClose,
  onCreated,
}: {
  journey: Journey;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [options, setOptions] = useState<ShareOptions>({ ...DEFAULT_SHARE_OPTIONS });
  const [stage, setStage] = useState<"select" | "preview">("select");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [published, setPublished] = useState<JourneyShareSnapshot | null>(null);
  const [path, setPath] = useState("");
  const [tab, setTab] = useState("content");
  const notify = useNotice();
  const lock = useRef(false);
  const sharing = useRef(false);
  const [shareBusy, setShareBusy] = useState(false);
  const linkField = useRef<HTMLInputElement>(null);
  const plan = journey.plan?.plan;
  const preview = published ?? (journey.planCurrent && plan ? publicJourneySnapshot(journey, options) : null);
  const cover = shareCoverAsset(preview?.coverAssetId ?? options.coverAssetId);
  const url = path && typeof window !== "undefined" ? new URL(path, window.location.origin).href : "";
  async function publish() {
    if (lock.current || !confirmed || !journey.planCurrent || !plan) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ journeyId: journey.id, version: journey.version, ...options }),
      });
      const result = (await response.json()) as {
        path?: string;
        error?: string;
        share?: JourneyShareSnapshot;
      };
      if (
        !response.ok ||
        !result.path ||
        !result.share ||
        !/^\/share\/[A-Za-z0-9_-]{6,80}$/.test(result.path)
      )
        throw new Error(result.error || "暂时无法创建分享链接，请重试。");
      setPath(result.path);
      setPublished(result.share!);
      notify({ text: "公开链接已创建" });
      onCreated();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "暂时无法创建分享链接，请重试。");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      notify({ text: "链接已复制" });
      setError("");
    } catch {
      linkField.current?.focus();
      linkField.current?.select();
      setError("请长按链接复制，或用浏览器的分享功能。");
    }
  }
  async function share() {
    if (!url || sharing.current) return;
    sharing.current = true;
    setShareBusy(true);
    setError("");
    try {
      const result = await shareThroughSystem(navigator, {
        title: published?.headline || "BioTrip 旅程",
        url,
      });
      if (result === "failed" || result === "unsupported") setError("系统分享暂不可用，可以复制链接。");
    } finally {
      sharing.current = false;
      setShareBusy(false);
    }
  }

  const automatic = options.template === "postcard" && preview?.template === "journal";
  const choose = !path && stage === "select";
  const scope = (
    key:
      | "includePlaces"
      | "includeSummary"
      | "includeItinerary"
      | "includeExactDates"
      | "includeFixed"
      | "includeActivityDetails",
    label: string,
    note?: string,
  ) => (
    <label className={ui.row}>
      <span>
        {label}
        {note && <small>{note}</small>}
      </span>
      <ToggleSwitch
        label={label}
        checked={options[key]}
        disabled={busy}
        onChange={(enabled) => {
          setOptions((current) => ({
            ...current,
            [key]: enabled,
            ...(key === "includeItinerary" && !enabled
              ? { includeExactDates: false, includeFixed: false, includeActivityDetails: false }
              : {}),
          }));
          setConfirmed(false);
        }}
      />
    </label>
  );
  const content = (
    <section className={ui.group}>
      {scope("includePlaces", "推荐地点与来源")}
      {options.includePlaces && !!plan?.places.length && (
        <details className={ui.more}>
          <summary>
            已选 {preview?.places.length ?? 0} 处 <ChevronDown size={15} />
          </summary>
          <fieldset className={ui.grid}>
            <legend>挑选公开推荐</legend>
            {plan?.places.map((item) => (
              <label className={styles.checkLabel} key={item.url}>
                <input
                  type="checkbox"
                  checked={
                    options.selectedPlaceUrls === undefined || options.selectedPlaceUrls.includes(item.url)
                  }
                  onChange={(event) =>
                    setOptions((current) => {
                      const urls = current.selectedPlaceUrls ?? plan.places.map((place) => place.url);
                      return {
                        ...current,
                        selectedPlaceUrls: event.target.checked
                          ? [...new Set([...urls, item.url])]
                          : urls.filter((url) => url !== item.url),
                      };
                    })
                  }
                />
                <span>{item.name}</span>
              </label>
            ))}
          </fieldset>
        </details>
      )}
      {scope("includeItinerary", "每日活动与时间")}
      {options.includeItinerary && (
        <div className={ui.sub}>
          {scope("includeActivityDetails", "活动说明与地点")}
          {scope("includeExactDates", "具体出行日期")}
          {scope("includeFixed", "固定预约")}
        </div>
      )}
      {scope("includeSummary", "旅程摘要", "可能含个人感受，请仔细核对")}
      {!!journey.plan?.visuals?.cover.length && (
        <details className={ui.more}>
          <summary>
            目的地图片 · {options.selectedCoverUrls?.length || 0} / 4 <ChevronDown size={15} />
          </summary>
          <fieldset className={ui.grid}>
            <legend>公开目的地图片 · 默认不公开，最多四张</legend>
            {journey.plan.visuals.cover.map((image) => (
              <label className={styles.checkLabel} key={image.url}>
                <input
                  type="checkbox"
                  checked={options.selectedCoverUrls?.includes(image.url) ?? false}
                  disabled={
                    busy ||
                    (!options.selectedCoverUrls?.includes(image.url) &&
                      (options.selectedCoverUrls?.length ?? 0) >= 4)
                  }
                  onChange={(event) =>
                    setOptions((current) => ({
                      ...current,
                      selectedCoverUrls: event.target.checked
                        ? [...(current.selectedCoverUrls ?? []), image.url]
                        : (current.selectedCoverUrls ?? []).filter((url) => url !== image.url),
                    }))
                  }
                />
                <span>
                  {image.name} · {image.kind === "poi" ? "实景" : "商品图片"}
                </span>
              </label>
            ))}
            <small>图片仅在分享页展示，海报使用手记封面。</small>
          </fieldset>
        </details>
      )}
    </section>
  );
  const style = (
    <section className={ui.style}>
      <label>
        标题 · 最多 40 字
        <input
          value={options.title ?? ""}
          placeholder={preview?.destination + "旅行札记"}
          maxLength={80}
          onChange={(event) =>
            setOptions((current) => ({
              ...current,
              title: Array.from(event.target.value).slice(0, 40).join(""),
            }))
          }
        />
      </label>
      <div className={ui.templates} role="group" aria-label="分享样式">
        {(
          [
            ["postcard", "旅行明信片"],
            ["journal", "行程手记"],
          ] as const
        ).map(([template, label]) => (
          <button
            type="button"
            key={template}
            aria-pressed={options.template === template}
            onClick={() => setOptions((current) => ({ ...current, template }))}
          >
            {label}
          </button>
        ))}
      </div>
      <div className={styles.shareCoverChoices} role="group" aria-label="分享封面">
        {SELECTABLE_SHARE_ASSETS.map((asset) => (
          <button
            type="button"
            key={asset.id}
            aria-pressed={cover.id === asset.id}
            disabled={busy}
            onClick={() => setOptions((current) => ({ ...current, coverAssetId: asset.id }))}
            style={{ backgroundImage: `url(${asset.thumbnail})` }}
          >
            <span>{asset.alt.split("，")[0]}</span>
          </button>
        ))}
      </div>
      <small>封面是生成的氛围图，不代表当地实景。</small>
    </section>
  );
  const footer = path ? (
    <div className={styles.actions}>
      <button type="button" className={styles.primaryButton} onClick={() => void copy()}>
        <Icon name="share" />
        复制链接
      </button>
      {typeof navigator !== "undefined" && typeof navigator.share === "function" && (
        <button
          type="button"
          className={styles.secondaryButton}
          disabled={shareBusy}
          onClick={() => void share()}
        >
          {shareBusy ? "分享中…" : "系统分享"}
        </button>
      )}
    </div>
  ) : choose ? (
    <button
      type="button"
      className={styles.primaryButton}
      disabled={!journey.planCurrent || !plan}
      onClick={() => {
        setStage("preview");
        setConfirmed(false);
      }}
    >
      预览公开内容 <Icon name="arrow" />
    </button>
  ) : (
    <div className={styles.actions}>
      <button
        className={styles.secondaryButton}
        disabled={busy}
        onClick={() => {
          setStage("select");
          setConfirmed(false);
          setError("");
        }}
      >
        返回编辑
      </button>
      <button
        type="button"
        className={styles.primaryButton}
        disabled={busy || !confirmed || !journey.planCurrent || !plan}
        onClick={() => void publish()}
      >
        {busy ? "正在创建…" : "创建公开链接"}
      </button>
    </div>
  );
  return (
    <Modal
      title={path ? "分享或保存" : choose ? "分享行程" : "确认公开预览"}
      onClose={onClose}
      busy={busy}
      footer={footer}
    >
      <div className={ui.body} key={path || stage}>
        <div className={ui.visibility}>
          <Globe2 size={16} />
          <span>
            持链接可见 · 90 天有效 · 可在「我的」撤回
            <small>仅公开预览中的内容，不附带 WHOOP 读数或个人档案。</small>
          </span>
        </div>
        {!journey.planCurrent && <p role="alert">偏好已更新，生成新行程后才能分享。</p>}
        {choose ? (
          <SwipeDeck
            label="编辑分享"
            active={tab}
            onChange={setTab}
            pages={[
              { id: "content", name: "公开范围", tab: "公开范围", content },
              { id: "design", name: "标题与封面", tab: "标题与封面", content: style },
            ]}
          />
        ) : null}
        {automatic && !path && (
          <p className={ui.note}>
            内容较多，将排成行程手记。明信片适合最多 3 条简短推荐，不含每日安排和摘要。
          </p>
        )}
        {path && (
          <>
            <label className={styles.shareLinkField}>
              <span className={styles.note}>链接</span>
              <input
                aria-label="旅程分享链接"
                ref={linkField}
                readOnly
                value={url}
                onFocus={(event) => event.currentTarget.select()}
              />
            </label>
            <a href={path} target="_blank" rel="noopener noreferrer" className={styles.textButton}>
              打开分享页面 ↗
            </a>
            <p className={ui.note}>
              行程版本 {published?.journeyVersion ?? journey.version} · 后续修改不会同步到这个链接。
            </p>
            {published && <SharePosterPanel inApp snapshot={published} url={url} />}
          </>
        )}
        {!choose && (
          <>
            <div
              className={styles.sharePreviewCover}
              style={{ backgroundImage: `url(${cover.src})` }}
              role="img"
              aria-label={cover.alt}
            >
              <span>{coverCaption(cover)}</span>
            </div>
            <section className={styles.sharePreview} aria-label="公开分享内容预览">
              <PublicVisuals images={preview?.coverImages} />
              <small>{preview?.destination}</small>
              <h3>{preview?.headline}</h3>
              <p>{preview?.summary}</p>
              {preview?.days?.map((day) => (
                <div key={day.dayIndex}>
                  <h4>
                    第 {day.dayIndex} 天{day.date ? ` · ${day.date}` : ""}
                  </h4>
                  {day.items.map((item, index) => (
                    <div className={styles.summaryRow} key={index}>
                      <span>
                        {item.time}
                        {item.fixed ? " · 固定安排" : ""}
                      </span>
                      <div>
                        <strong>{item.name}</strong>
                        {item.detail ? <p>{item.detail}</p> : null}
                      </div>
                    </div>
                  ))}
                </div>
              ))}
              {preview?.itinerary?.map((item, index) => (
                <div className={styles.summaryRow} key={index}>
                  <span>
                    {item.date} {item.time}
                    {item.fixed ? " · 固定安排" : ""}
                  </span>
                  <div>
                    <strong>{item.name}</strong>
                    <p>{item.detail}</p>
                  </div>
                </div>
              ))}
              {preview?.places.map((item, index) => (
                <div className={styles.summaryRow} key={`${item.url}-${index}`}>
                  <div>
                    <strong>{item.name}</strong>
                    <a href={item.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
                      {item.source} ↗
                    </a>
                  </div>
                  <span>{item.category}</span>
                </div>
              ))}
            </section>
          </>
        )}
        {!path && stage === "preview" && (
          <label className={styles.checkLabel}>
            <input
              type="checkbox"
              checked={confirmed}
              disabled={busy}
              onChange={(event) => setConfirmed(event.target.checked)}
            />
            <span>我已查看预览，确认公开这些内容。</span>
          </label>
        )}
        <StatusNotice text={error} kind="error" />
      </div>
    </Modal>
  );
}
