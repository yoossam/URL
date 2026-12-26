import { NextRequest, NextResponse } from "next/server";
import { toDisplayUrl } from "@/lib/display-url";
import { setDeviceCookie } from "@/lib/device-cookie";
import { createAdminClient } from "@/lib/supabase/admin";
import { getBaseUrl } from "@/lib/site-url";
import { getAccessibleLinkIds, getAccountAccess } from "@/lib/link-ownership";
import { getViewer } from "@/lib/account-session";
import { serverError } from "@/lib/api-error";


export async function GET(request: NextRequest) {
  try {
    const viewer = await getViewer(request);
    const { deviceId } = viewer;
    const admin = createAdminClient();
    const accessibleIds = await getAccessibleLinkIds(admin, viewer);
    const accountAccess = await getAccountAccess(admin, viewer.userId);

    const { data, error } = await admin
      .from("short_links")
      .select("id, slug, destination, expires_at, is_active, created_at, bundle_items, display_label, created_by, click_count")
      .in("id", accessibleIds.length ? accessibleIds : [-1])
      .order("created_at", { ascending: false })
      .limit(1000);

    if (error) {
      return serverError(error, "my-links");
    }

    const baseUrl = getBaseUrl(request);
    const links = (data ?? []).map((link) => {
      const shortUrl = `${baseUrl}/${encodeURIComponent(link.slug)}`;
      const bundle = link.bundle_items as { title?: unknown } | null;
      const bundleTitle = typeof bundle?.title === "string" ? bundle.title.trim() : "";
      return {
        slug: link.slug,
        destination: link.destination,
        shortUrl,
        displayShortUrl: toDisplayUrl(shortUrl),
        expiresAt: link.expires_at,
        isActive: link.is_active,
        createdAt: link.created_at,
        isBundle: Boolean(link.bundle_items),
        label: link.display_label ?? (bundleTitle || undefined),
        clickCount: link.click_count ?? 0,
        isOwner: link.created_by === deviceId || accountAccess.get(link.id) === true,
      };
    });

    const response = NextResponse.json({ links });
    setDeviceCookie(response, deviceId);
    return response;
  } catch (error) {
    return serverError(error, "my-links");
  }
}
