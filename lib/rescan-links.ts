// /api/rescan-links 의 한 건 실패 격리·입력 방어 도우미.
// 한 링크의 잘못된 bundle_items/주소나 단일 DB 갱신·경고 기록 오류가 전체 재검사를 500 으로 멈추지 않게 한다.

export type RescanLinkRow = {
  id: number;
  slug: string;
  destination: string | null;
  bundle_items: { items?: unknown } | null;
};

export type FlaggedLink = {
  link: RescanLinkRow;
  threat: string;
};

function toValidHttpUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return trimmed;
  } catch {
    return null;
  }
}

/** 링크 한 건에서 검사할 http/https 목적지 목록을 안전하게 꺼낸다. 깨진 항목은 건너뛰어 전체가 멈추지 않게 한다. */
export function extractRescanUrls(link: RescanLinkRow): string[] {
  const rawItems = link.bundle_items && typeof link.bundle_items === "object"
    ? link.bundle_items.items
    : null;
  if (Array.isArray(rawItems) && rawItems.length > 0) {
    const urls: string[] = [];
    for (const item of rawItems) {
      if (!item || typeof item !== "object") continue;
      const valid = toValidHttpUrl((item as { url?: unknown }).url);
      if (valid) urls.push(valid);
    }
    return urls;
  }
  const dest = toValidHttpUrl(link.destination);
  return dest ? [dest] : [];
}

export type DisableLinksResult = {
  succeeded: FlaggedLink[];
  failed: { item: FlaggedLink; error: unknown }[];
};

/** 위험 링크 일괄 중지를 먼저 시도하고, 실패하면 한 건씩 중지해 한 건 오류가 나머지를 막지 않게 한다. */
export async function disableFlaggedLinks(
  flagged: FlaggedLink[],
  deps: {
    disableMany: (ids: number[]) => PromiseLike<{ error: unknown | null }>;
    disableOne: (id: number) => PromiseLike<{ error: unknown | null }>;
  },
): Promise<DisableLinksResult> {
  if (flagged.length === 0) {
    return { succeeded: [], failed: [] };
  }

  try {
    const { error } = await deps.disableMany(flagged.map(({ link }) => link.id));
    if (!error) {
      return { succeeded: flagged, failed: [] };
    }
  } catch {
    // 일괄 갱신 자체가 던졌을 때도 한 건씩 격리해 최대한 중지한다.
  }

  const succeeded: FlaggedLink[] = [];
  const failed: { item: FlaggedLink; error: unknown }[] = [];
  for (const item of flagged) {
    try {
      const { error } = await deps.disableOne(item.link.id);
      if (error) {
        failed.push({ item, error });
      } else {
        succeeded.push(item);
      }
    } catch (error) {
      failed.push({ item, error });
    }
  }
  return { succeeded, failed };
}

/** 시스템 경고 RPC 기록 실패(반환 error 또는 throw)가 완료된 재검사 전체를 500 으로 만들지 않게 삼키고 기록한다. */
export async function safelyRecordRescanAlert(
  run: () => Promise<{ error?: unknown } | void>,
  onError: (error: unknown) => void,
): Promise<boolean> {
  try {
    const result = await run();
    if (result && result.error) {
      onError(result.error);
      return false;
    }
    return true;
  } catch (error) {
    onError(error);
    return false;
  }
}
