import type { GuardedLookup } from "@/lib/link-lookup";

function acceptsHtml(accept: string | null) {
  return accept?.split(",").some((range) => {
    const [type, ...params] = range.toLowerCase().split(";");
    return type.trim() === "text/html" && !params.some((p) => /^q\s*=\s*0(?:\.0*)?$/.test(p.trim()));
  });
}

const errors = {
  missing: { status: 404, error: "링크를 찾을 수 없습니다." },
  blocked: { status: 429, error: "없는 주소를 너무 많이 열었어요. 잠시 후 다시 시도해 주세요." },
  unavailable: { status: 503, error: "잠시 후 다시 시도해 주세요." },
};

export function linkErrorResponse(accept: string | null, lookup: Exclude<GuardedLookup, { status: "found" }>) {
  const { status, error } = errors[lookup.status];
  const headers = new Headers({ Vary: "Accept" });
  if (lookup.status !== "missing") {
    headers.set("Retry-After", String(lookup.retryAfterSeconds));
  }
  if (!acceptsHtml(accept)) {
    return Response.json({ error }, { status, headers });
  }

  const title = status === 404 ? "주소를 찾을 수 없어요" : "지금은 링크를 열 수 없어요";
  const message = status === 404 ? "입력한 주소에 오타가 없는지 확인해 주세요." : "잠시 후 다시 시도해 주세요.";
  headers.set("Content-Type", "text/html; charset=utf-8");
  return new Response(`<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <style>
    body { margin:0; min-height:100vh; display:grid; place-items:center; background:linear-gradient(#f6fbff,#fff4ef); color:#22263a; font-family:system-ui,sans-serif }
    main { margin:16px; padding:32px 24px; background:white; border-radius:28px; text-align:center; word-break:keep-all }
    h1 { margin:0; font-size:1.5rem }
    p { margin:20px 0; line-height:1.6 }
    a { display:inline-flex; align-items:center; min-height:44px; padding:0 16px; border-radius:12px; background:#214ad8; color:white; text-decoration:none; font-weight:700 }
  </style>
</head>
<body>
  <main>
    <h1>${title}</h1>
    <p>${message}</p>
    <a href="/">샘링크 홈으로</a>
  </main>
</body>
</html>`, { status, headers });
}
