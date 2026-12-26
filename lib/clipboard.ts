// 클립보드 복사 도우미(2026-12-26): 아지트 안 iframe 처럼 Permissions Policy 로
// navigator.clipboard.writeText 가 막힌 환경에서는 숨김 textarea + execCommand("copy") 로 폴백한다.

type ClipboardEnv = {
  clipboard?: { writeText?: (value: string) => Promise<void> };
  doc?: Document;
};

export async function copyTextToClipboard(text: string, env?: ClipboardEnv): Promise<boolean> {
  const clipboard = env?.clipboard ?? (typeof navigator !== "undefined" ? navigator.clipboard : undefined);
  if (clipboard?.writeText) {
    try {
      await clipboard.writeText(text);
      return true;
    } catch {
      // 교차 출처 iframe 등에서 권한이 거부되면 아래 폴백으로 시도한다.
    }
  }

  const doc = env?.doc ?? (typeof document !== "undefined" ? document : undefined);
  if (!doc?.body || typeof doc.execCommand !== "function") return false;

  const textarea = doc.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.top = "-9999px";
  textarea.style.left = "-9999px";
  textarea.style.opacity = "0";
  doc.body.appendChild(textarea);
  try {
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange?.(0, text.length);
    return doc.execCommand("copy");
  } catch {
    return false;
  } finally {
    textarea.remove();
  }
}
