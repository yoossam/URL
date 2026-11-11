import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { normalizeUserUrl, parseUserUrl } from '../lib/user-url.ts';

// 2026-11-11 선생님 요청: http:// 없이 넣은 주소도 만들 수 있어야 한다.
test('앞에 아무것도 없으면 https:// 를 붙여 읽는다', () => {
  assert.equal(parseUserUrl('naver.com')?.toString(), 'https://naver.com/');
  assert.equal(parseUserUrl('  docs.google.com/forms/d/abc?x=1 ')?.toString(), 'https://docs.google.com/forms/d/abc?x=1');
  assert.equal(parseUserUrl('www.youtube.com/watch?v=1')?.toString(), 'https://www.youtube.com/watch?v=1');
  assert.equal(parseUserUrl('naver.com:8080/a')?.toString(), 'https://naver.com:8080/a');
  assert.equal(parseUserUrl('//example.com/x')?.toString(), 'https://example.com/x');
  assert.equal(parseUserUrl('샘링크.kr/abc')?.hostname, 'xn--9y2br3k43n.kr');
});

test('이미 붙어 있으면 그대로 두고 http 도 그대로 둔다', () => {
  assert.equal(normalizeUserUrl('http://example.com'), 'http://example.com');
  assert.equal(normalizeUserUrl('HTTPS://Example.com/A'), 'HTTPS://Example.com/A');
  assert.equal(parseUserUrl('http://localhost:3000')?.toString(), 'http://localhost:3000/');
});

test('웹 주소가 아닌 것은 받지 않는다', () => {
  for (const bad of ['', 'hello', '안녕', 'javascript:alert(1)', 'mailto:a@b.com', 'data:text/html,x', 'ftp://example.com']) {
    assert.equal(parseUserUrl(bad), null, bad);
  }
});

test('화면 칸은 type="url" 로 막지 않고, 서버도 같은 규칙을 쓴다', async () => {
  const page = await readFile('app/page.tsx', 'utf8');
  const route = await readFile('app/api/shorten/route.ts', 'utf8');
  assert.doesNotMatch(page, /type="url"/);
  assert.match(page, /parseUserUrl/);
  assert.equal((route.match(/normalizeUserUrl\(/g) || []).length, 2);
});
