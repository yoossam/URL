import { NextResponse } from "next/server";
import { serverError } from "@/lib/api-error";
import { authorizeScheduler } from "@/lib/auth/scheduler";
import {
  disableFlaggedLinks,
  extractRescanUrls,
  safelyRecordRescanAlert,
  type FlaggedLink,
  type RescanLinkRow,
} from "@/lib/rescan-links";
import { describeThreat, findUnsafeUrls } from "@/lib/safe-browsing";
import { createAdminClient } from "@/lib/supabase/admin";

// 사용 중인 링크의 목적지를 Google Safe Browsing 으로 매일 다시 검사한다(2026-10-04, 선생님 결정).
// 걸린 링크는 곧바로 멈추고(is_active=false → 방문자는 /expired), 아지트 관리자 경고를 연다.
// 관리자 경고는 아지트 관리자 화면과 텔레그램 서버 점검(30분마다)에 함께 뜬다.
// cleanup 컨테이너가 하루 한 번 부른다(docker-compose.yml).
const ALERT_KEY = "samlink_unsafe_link";

async function rescanActiveLinks(request: Request) {
  try {
    await authorizeScheduler(request);
  } catch {
    return NextResponse.json({ error: "인증이 필요합니다." }, { status: 401 });
  }

  const admin = createAdminClient();
  // 번호 순서로 1,000개씩 넘겨 가며 사용 중인 링크를 전부 읽는다. 전에는 5,000개까지만 읽어 그 뒤 링크는 검사 밖이었다
  // (2026-10-11 보안 점검). 안전 상한은 5만 개 — 넘으면 일부를 읽지 못한 것이라 오류로 알린다.
  const PAGE_SIZE = 1000;
  const MAX_LINKS = 50_000;
  const nowIso = new Date().toISOString();
  const links: RescanLinkRow[] = [];
  let lastId = 0;
  for (;;) {
    const { data, error } = await admin
      .from("short_links")
      .select("id, slug, destination, bundle_items")
      .eq("is_active", true)
      .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
      .gt("id", lastId)
      .order("id", { ascending: true })
      .limit(PAGE_SIZE);
    if (error) {
      console.error("[rescan-links] read failed:", error.message);
      return NextResponse.json({ error: "링크 목록을 읽지 못했습니다." }, { status: 500 });
    }
    const page = (data ?? []) as RescanLinkRow[];
    links.push(...page);
    if (page.length < PAGE_SIZE) break;
    lastId = page[page.length - 1].id;
    if (links.length >= MAX_LINKS) {
      return NextResponse.json({ error: "검사할 링크가 너무 많아 전부 읽지 못했습니다." }, { status: 500 });
    }
  }

  const unsafe = await findUnsafeUrls(links.flatMap(extractRescanUrls));
  if (!unsafe) {
    // 검사 자체를 못 한 날은 링크를 건드리지 않는다. 다음 날 다시 시도.
    return NextResponse.json({ error: "Safe Browsing 검사에 실패했습니다." }, { status: 502 });
  }

  const flagged: FlaggedLink[] = links
    .map((link) => ({ link, threat: extractRescanUrls(link).map((url) => unsafe.get(url)).find(Boolean) }))
    .filter((row): row is FlaggedLink => Boolean(row.threat));

  if (flagged.length) {
    const { succeeded, failed } = await disableFlaggedLinks(flagged, {
      disableMany: async (ids) => await admin.from("short_links").update({ is_active: false }).in("id", ids),
      disableOne: async (id) => await admin.from("short_links").update({ is_active: false }).eq("id", id),
    });

    if (failed.length) {
      console.error(
        "[rescan-links] failed to disable some flagged links:",
        failed.map(({ item }) => item.link.id).join(","),
      );
    }
    if (succeeded.length === 0) {
      return NextResponse.json({ error: "위험 링크를 멈추지 못했습니다." }, { status: 500 });
    }

    const detail = `쌤링크 위험 링크 ${succeeded.length}개 자동 중지: `
      + succeeded.slice(0, 5).map(({ link, threat }) => `${link.slug}(${describeThreat(threat)})`).join(", ")
      + (failed.length ? ` (중지 실패 ${failed.length}개)` : "");
    await safelyRecordRescanAlert(
      async () => await admin.schema("public").rpc("record_system_alert_v1", {
        p_alert_key: ALERT_KEY,
        p_is_problem: true,
        p_detail: detail,
      }),
      (alertError) => console.error("[rescan-links] alert record failed:", String(alertError).slice(0, 300)),
    );

    return NextResponse.json({ checked: links.length, blocked: succeeded.map(({ link }) => link.slug) });
  }

  // 깨끗한 날에는 전날 연 경고를 닫는다(링크는 이미 멈췄으므로 하루 알리면 충분).
  await safelyRecordRescanAlert(
    async () => await admin.schema("public").rpc("record_system_alert_v1", { p_alert_key: ALERT_KEY, p_is_problem: false }),
    (alertError) => console.error("[rescan-links] alert clear failed:", String(alertError).slice(0, 300)),
  );

  return NextResponse.json({ checked: links.length, blocked: [] });
}

export async function POST(request: Request) {
  try {
    return await rescanActiveLinks(request);
  } catch (error) {
    return serverError(error, "rescan-links");
  }
}
