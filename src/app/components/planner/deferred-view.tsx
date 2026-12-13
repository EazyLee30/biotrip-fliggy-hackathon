"use client";

import { createContext, useContext, lazy, Suspense, type ComponentType, type ReactNode } from "react";
import styles from "../zen-dashboard.module.css";
import { useOffline } from "./use-offline";

const ReturnToToday = createContext<(() => void) | undefined>(undefined);
function ScreenUnavailable() {
  const offline = useOffline();
  const onToday = useContext(ReturnToToday);
  return (
    <section role="alert" className={styles.loading}>
      <strong>这一页暂时没能打开。</strong>
      <p>{offline ? "等网络恢复就会继续打开，也可以先看已打开的行程。" : "可以先返回看行程，或刷新重试。"}</p>
      <button type="button" className={styles.secondaryButton} onClick={onToday}>
        返回今天
      </button>
      <button
        type="button"
        className={styles.primaryButton}
        disabled={offline}
        onClick={() => window.location.reload()}
      >
        {offline ? "联网后刷新" : "刷新重试"}
      </button>
    </section>
  );
}

/** An unavailable optional bundle must not take down Today or an open conversation. */
export function deferredView<Props extends object>(load: () => Promise<ComponentType<Props>>) {
  let downloaded = false;
  const View = lazy(async () => {
    try {
      const screen = await load();
      downloaded = true;
      return { default: screen };
    } catch {
      return { default: ScreenUnavailable as ComponentType<Props> };
    }
  }) as ComponentType<Props>;
  return function DeferredView(props: Props) {
    const offline = useOffline();
    // React.lazy caches a rejected import. Keep an unseen screen unrequested until reconnect.
    if (offline && !downloaded) return <ScreenUnavailable />;
    return <View {...props} />;
  };
}

export function ViewLoader({ children, onToday }: { children: ReactNode; onToday: () => void }) {
  return (
    <ReturnToToday.Provider value={onToday}>
      <Suspense
        fallback={
          <div className={styles.loading} role="status">
            <div className={styles.spinner} aria-hidden="true" />
            <span>正在打开…</span>
          </div>
        }
      >
        {children}
      </Suspense>
    </ReturnToToday.Provider>
  );
}
