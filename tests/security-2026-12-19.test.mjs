import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { readJsonObject } from '../lib/json-body.ts';
import { toDisplayUrl } from '../lib/display-url.ts';

// 2026-12-19 샘링크 점검(덱스 보안 점검 개선안 3·4·5)
test('연결 요청 본문이 객체가 아니면 빈 객체 — null·배열·숫자에서 500 이 나지 않게', () => {
  for (const v of [null, undefined, 1, 'x', [], true]) assert.deepEqual(readJsonObject(v), {});
  assert.deepEqual(readJsonObject({ ticket: 'a', state: 'b' }), { ticket: 'a', state: 'b' });
});

test('두 연결 길이 모두 readJsonObject 로 본문을 읽는다', async () => {
  for (const f of ['app/api/account/connect/route.ts', 'app/api/account/connect-embed/route.ts']) {
    const src = await readFile(new URL(`../${f}`, import.meta.url), 'utf8');
    assert.match(src, /readJsonObject\(await request\.json\(\)\.catch\(\(\) => null\)\)/, f);
  }
});

test('짧은 주소 보이기: 한글 도메인·한글 경로·쿼리 보존, 깨진 인코딩·이상한 값은 그대로', () => {
  assert.equal(toDisplayUrl('https://xn--9y2br3k43n.kr/%EA%B0%80%EB%82%98'), 'https://샘링크.kr/가나');
  assert.equal(toDisplayUrl('https://xn--9y2br3k43n.kr/abcd?x=1#h'), 'https://샘링크.kr/abcd?x=1#h');
  assert.equal(toDisplayUrl('https://xn--9y2br3k43n.kr/%E0%A4%A'), 'https://샘링크.kr/%E0%A4%A');
  assert.equal(toDisplayUrl('http://localhost:3002/ab'), 'http://localhost:3002/ab');
  assert.equal(toDisplayUrl('not a url'), 'not a url');
});

test('만들기와 내 링크 목록이 같은 toDisplayUrl 을 쓴다(복사본 없음)', async () => {
  for (const f of ['app/api/shorten/route.ts', 'app/api/my-links/route.ts']) {
    const src = await readFile(new URL(`../${f}`, import.meta.url), 'utf8');
    assert.match(src, /from "@\/lib\/display-url"/, f);
    assert.doesNotMatch(src, /function toDisplayUrl/, f);
  }
});

test('방문 기록이 실패하면 ok:true 로 답하지 않는다', async () => {
  const src = await readFile(new URL('../app/api/page-visit/route.ts', import.meta.url), 'utf8');
  assert.match(src, /const \{ error: visitError \} = await admin/);
  assert.match(src, /if \(visitError\) \{\s*return NextResponse\.json\(\{ ok: false \}/);
});

test('실행 이미지는 node 사용자로', async () => {
  const src = await readFile(new URL('../Dockerfile', import.meta.url), 'utf8');
  assert.match(src, /\nUSER node\nCMD \["node", "server\.js"\]/);
});
