"use client";

import { useEffect, type RefObject } from "react";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// 2026-12-19 점검(화면 #2): 창(대화 상자)을 열면 안으로 초점을 옮기고, Tab 은 창 안에서만 돌고, 닫으면 연 단추로 초점을 돌려준다.
// 창이 겹쳐 열리면(링크 정보 위 QR) 맨 위(문서에서 마지막) 창만 Tab 을 붙잡는다. Esc 닫기는 각 창이 따로 한다.
// 창 밖에서 마지막으로 초점을 받은 것 — 창 안 칸의 autoFocus 가 effect 보다 먼저 초점을 가져가도 '연 단추'를 잃지 않게
let lastOutside: HTMLElement | null = null;
if (typeof document !== "undefined") {
  document.addEventListener("focusin", (event) => {
    const target = event.target;
    if (target instanceof HTMLElement && !target.closest('[aria-modal="true"]')) lastOutside = target;
  }, true);
}

/** 이 창이 맨 위(문서에서 마지막) 창인가 — 창이 없으면(아직 안 그려짐) 참 */
export function isTopDialog(el: HTMLElement | null) {
  if (!el) return true;
  const top = topDialog();
  return !top || top === el;
}

function topDialog() {
  const dialogs = document.querySelectorAll<HTMLElement>('[aria-modal="true"]');
  return dialogs.length ? dialogs[dialogs.length - 1] : null;
}

export function useDialogFocus(open: boolean, ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // 연 단추: 이 창 밖의 지금 초점(아래 창 안의 'QR 크게 보기' 단추도 됨). 창 안 칸이 autoFocus 로 먼저 가져갔으면 창 밖 마지막 초점
    const inThis = active && ref.current ? ref.current.contains(active) : Boolean(active?.closest('[aria-modal="true"]'));
    const opener = active && !inThis && active !== document.body ? active : lastOutside;
    const frame = window.requestAnimationFrame(() => {
      const dialog = ref.current;
      if (dialog && !dialog.contains(document.activeElement)) dialog.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    });
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const dialog = ref.current;
      if (!dialog) return;
      if (topDialog() !== dialog) return;
      const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !dialog.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !dialog.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKey);
      // 닫힌 뒤에도 아래에 창이 남아 있으면(링크 정보 위의 QR 만 닫음) 그 창 안으로, 아니면 연 단추로
      window.requestAnimationFrame(() => {
        const below = topDialog();
        if (below && !(opener && below.contains(opener))) {
          if (!below.contains(document.activeElement)) below.querySelector<HTMLElement>(FOCUSABLE)?.focus();
        } else if (opener && opener.isConnected) opener.focus();
      });
    };
  }, [open, ref]);
}
