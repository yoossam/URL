// 링크 묶음 항목 규칙 — 서버(/api/shorten)와 화면(묶음 만들기·내 링크 불러오기)이 같이 쓴다.
// 2026-11-16 선생님: 만들어 둔 개별 링크를 불러와 묶음으로, 항목 상한 8 → 12, 넣는 주소는 원래 주소.
export const BUNDLE_MIN_ITEMS = 2;
export const BUNDLE_MAX_ITEMS = 12;

export type BundleItem = { label: string; url: string };

export type ImportableLink = {
  slug: string;
  destination: string;
  label?: string;
  expiresAt?: string | null;
  isActive?: boolean;
  isBundle?: boolean;
};

/** 불러올 수 있는 링크: 묶음이 아니고, 멈추지 않았고, 아직 만료되지 않은 개별 링크. */
export function importableLinks<T extends ImportableLink>(links: T[], now: number = Date.now()): T[] {
  return links.filter((link) => {
    if (link.isBundle || link.isActive === false || !link.destination) return false;
    if (link.expiresAt) {
      const end = new Date(link.expiresAt).getTime();
      if (Number.isFinite(end) && end <= now) return false;
    }
    return true;
  });
}

const sameUrl = (a: string, b: string) => a.trim().replace(/\/+$/, "") === b.trim().replace(/\/+$/, "");

/**
 * 고른 링크를 묶음 항목에 넣는다. 이름은 이름표(없으면 짧은 주소 이름), 주소는 원래 주소(destination).
 * 비어 있는 칸부터 채우고, 이미 있는 주소는 건너뛰며, 상한을 넘는 것은 넣지 않는다.
 * 돌려주는 `skipped` 는 { duplicate, overflow } 개수(안내 문구용).
 */
export function addImportedItems(
  current: BundleItem[],
  picked: ImportableLink[],
  max: number = BUNDLE_MAX_ITEMS,
): { items: BundleItem[]; added: number; skipped: { duplicate: number; overflow: number } } {
  const items = current.map((item) => ({ ...item }));
  let added = 0;
  let duplicate = 0;
  let overflow = 0;
  for (const link of picked) {
    if (items.some((item) => item.url && sameUrl(item.url, link.destination))) {
      duplicate += 1;
      continue;
    }
    const entry = { label: (link.label || link.slug).slice(0, 40), url: link.destination };
    const empty = items.findIndex((item) => !item.url.trim() && !item.label.trim());
    if (empty >= 0) {
      items[empty] = entry;
    } else if (items.length < max) {
      items.push(entry);
    } else {
      overflow += 1;
      continue;
    }
    added += 1;
  }
  return { items, added, skipped: { duplicate, overflow } };
}
