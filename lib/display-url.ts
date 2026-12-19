import { domainToUnicode } from "node:url";

// 짧은 주소를 사람이 읽는 꼴로(한글 도메인·한글 경로) — 만들 때(/api/shorten)와 목록(/api/my-links)이 같은 것을 쓴다(2026-12-19 점검: 두 곳에 똑같은 함수가 있었다).
export function toDisplayUrl(shortUrl: string) {
  try {
    const parsed = new URL(shortUrl);
    const unicodeHost = domainToUnicode(parsed.hostname) || parsed.hostname;
    let pathname = parsed.pathname;
    try {
      pathname = decodeURIComponent(pathname);
    } catch {
      // 인코딩 해제가 안 되면 원본 경로를 그대로 보여줍니다.
    }
    return `${parsed.protocol}//${unicodeHost}${parsed.port ? `:${parsed.port}` : ""}${pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return shortUrl;
  }
}
