/** 요청 본문(JSON)이 객체일 때만 그대로, 아니면(null·배열·숫자·문자열) 빈 객체 — 속성을 읽다 500 이 나지 않게(2026-12-19 점검) */
export function readJsonObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}
