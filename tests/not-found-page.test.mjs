import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { linkErrorResponse } from '../lib/html-accept.ts';

for (const [lookup, status, error] of [
  [{ status: 'missing' }, 404, '링크를 찾을 수 없습니다.'],
  [{ status: 'blocked', retryAfterSeconds: 37 }, 429, '없는 주소를 너무 많이 열었어요. 잠시 후 다시 시도해 주세요.'],
  [{ status: 'unavailable', retryAfterSeconds: 11 }, 503, '잠시 후 다시 시도해 주세요.'],
]) {
  test(`${status} 안내와 JSON의 상태 코드 및 재시도 시간 유지`, async () => {
    function response(accept) {
      const result = linkErrorResponse(accept, lookup);
      assert.equal(result.status, status);
      assert.equal(result.headers.get('retry-after'), lookup.retryAfterSeconds?.toString() ?? null);
      assert.equal(result.headers.get('vary'), 'Accept');
      return result;
    }

    for (const accept of [null, '*/*', 'application/json', 'text/htmlx', 'text/html;q=0.00, */*']) {
      const result = response(accept);
      assert.match(result.headers.get('content-type'), /^application\/json/);
      assert.deepEqual(await result.json(), { error });
    }

    for (const accept of ['text/html', 'application/xhtml+xml, TEXT/HTML;q=0.8, */*']) {
      const result = response(accept);
      assert.equal(result.headers.get('content-type'), 'text/html; charset=utf-8');
      const html = await result.text();
      assert.ok(html.includes('<a href="/">샘링크 홈으로</a>'));
      assert.match(html, /min-height:\s*44px/);
      if (status === 404) {
        assert.ok(html.includes('<title>주소를 찾을 수 없어요</title>'));
        assert.match(html, /오타.*확인/);
      } else {
        assert.match(html, /잠시 후 다시 시도/);
      }
    }
  });
}

test('짧은 주소 조회 실패에만 Accept에 맞춘 응답 사용', async () => {
  const route = await readFile('app/[slug]/route.ts', 'utf8');
  assert.ok(route.includes('if (lookup.status !== "found")'));
  assert.ok(route.includes('return linkErrorResponse(request.headers.get("accept"), lookup)'));
});

test('묶음 차단·누락과 만료 안내에 44px 홈 단추 표시', async () => {
  const home = await readFile('app/link-missing/home-link.tsx', 'utf8');
  assert.ok(home.includes('href="/"'));
  assert.match(home, /minHeight:\s*44\b/);
  assert.match(home, /샘링크 홈으로/);
  const bundle = await readFile('app/b/[slug]/page.tsx', 'utf8');
  assert.match(bundle, /if \(bundle && "blocked" in bundle\)[^}]*<HomeLink \/>/);
  assert.match(bundle, /if \(!bundle\)[^}]*<HomeLink \/>/);
  assert.ok((await readFile('app/expired/page.tsx', 'utf8')).includes('<HomeLink />'));
});

test('연결 화면의 서비스명과 홈 링크', async () => {
  const connect = await readFile('app/connect/page.tsx', 'utf8');
  assert.doesNotMatch(connect, /쌤링크/);
  assert.match(connect, /샘링크 계정 연결/);
  assert.match(connect, /href="\/".*샘링크로 돌아가기/);
});
