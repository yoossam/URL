"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import styles from "./bundle-now.module.css";

export function bundleNowKey(slug: string) {
  return `bundle-now:${slug}`;
}

export function readStep(value: string | null, count: number) {
  const step = Number(value);
  return Number.isInteger(step) && step >= 1 && step <= count && String(step) === value
    ? step
    : null;
}

const Activity = createContext<{ current: number | null; select: (step: number) => void } | null>(null);

export function BundleNow({ slug, count, children }: { slug: string; count: number; children: ReactNode }) {
  const [current, setCurrent] = useState<number | null>(null);
  const storageKey = bundleNowKey(slug);

  useEffect(() => {
    try {
      setCurrent(readStep(sessionStorage.getItem(storageKey), count));
    } catch {
      // 저장소가 차단된 탭에서도 클릭한 항목은 표시한다.
    }
  }, [storageKey, count]);

  function select(step: number) {
    setCurrent(step);
    try {
      sessionStorage.setItem(storageKey, String(step));
    } catch {
      // 저장 실패가 새 탭 열기를 방해하지 않도록 한다.
    }
  }

  return (
    <Activity.Provider value={{ current, select }}>
      <div className={`bundle-list ${styles.list}`}>{children}</div>
    </Activity.Provider>
  );
}

type ItemProps = { href: string; step: number; label: string; host: string };

export function BundleItem({ href, step, label, host }: ItemProps) {
  const activity = useContext(Activity);
  const active = activity?.current === step && href !== "#";

  return (
    <a
      className="bundle-item"
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-current={active ? "step" : undefined}
      onClick={() => {
        if (href !== "#") activity?.select(step);
      }}
    >
      <span className="bundle-item-index">{step}</span>
      <span className="bundle-item-body">
        {active && <span className={styles.badge}>지금 하는 활동</span>}
        <strong>{label}</strong>
        {host ? <span className="bundle-item-host">{host}</span> : null}
      </span>
      <span className="bundle-item-arrow" aria-hidden="true">
        →
      </span>
    </a>
  );
}
