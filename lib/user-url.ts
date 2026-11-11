// 사용자가 넣은 원본 주소를 고쳐 읽는 순수 규칙 — 화면과 /api/shorten 이 같은 것을 쓴다(tests/user-url.test.mjs).
//
// 2026-11-11 선생님 요청: `naver.com` 처럼 http:// 없이 넣으면 주소를 만들지 못했다.
// 칸이 type="url" 이라 브라우저가 보내기 전에 막았고, 서버의 new URL() 도 거절했다.
// 앞에 붙은 것이 없으면 https:// 를 붙여 읽는다(요즘 사이트는 거의 https). 점이 없는 낱말은 주소로 보지 않는다.

const SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;
// `naver.com:8080/x` 처럼 '호스트:숫자' 로 시작하면 이름표(mailto: 등)가 아니라 포트다.
const HOST_WITH_PORT = /^[^/?#:@\s]+:\d+(?:[/?#]|$)/;
const OTHER_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

export function normalizeUserUrl(raw: string): string {
  const value = raw.trim();
  if (!value || SCHEME.test(value)) return value;
  if (value.startsWith("//")) return `https:${value}`;
  if (OTHER_SCHEME.test(value) && !HOST_WITH_PORT.test(value)) return value; // mailto:, javascript: 는 그대로 두어 아래에서 거절
  return `https://${value}`;
}

/** 고쳐 읽은 뒤 http(s) 웹 주소면 URL, 아니면 null. */
export function parseUserUrl(raw: string): URL | null {
  const value = raw.trim();
  const normalized = normalizeUserUrl(value);
  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  // 앞을 붙여 준 경우에만: `hello` → https://hello 같은 것은 주소가 아니다.
  if (normalized !== value && !parsed.hostname.includes(".")) return null;
  return parsed;
}
