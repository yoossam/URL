import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { copyTextToClipboard } from '../lib/clipboard.ts';

// 2026-12-26 샘링크 전체 기능 점검에서 발견·수정한 결함 회귀 시험
const page = await readFile(new URL('../app/page.tsx', import.meta.url), 'utf8');
const css = await readFile(new URL('../app/globals.css', import.meta.url), 'utf8');
const myLinksRoute = await readFile(new URL('../app/api/my-links/route.ts', import.meta.url), 'utf8');
const admin = await readFile(new URL('../app/admin/admin-page-client.tsx', import.meta.url), 'utf8');

test('iframe 등 clipboard API 차단 환경에서 execCommand 폴백으로 복사한다', async () => {
  let copiedValue = '';
  let removed = false;
  const fakeTextarea = {
    value: '',
    style: {},
    setAttribute() {},
    focus() {},
    select() {},
    setSelectionRange() {},
    remove() { removed = true; },
  };
  const fakeDoc = {
    body: {
      appendChild(el) { copiedValue = el.value; },
    },
    createElement() { return fakeTextarea; },
    execCommand(cmd) { return cmd === 'copy'; },
  };

  // 1) clipboard API 성공
  let direct = '';
  const okDirect = await copyTextToClipboard('https://샘링크.kr/a', {
    clipboard: { writeText: async (v) => { direct = v; } },
    doc: fakeDoc,
  });
  assert.equal(okDirect, true);
  assert.equal(direct, 'https://샘링크.kr/a');

  // 2) clipboard API 권한 거부(iframe) → textarea + execCommand 폴백
  const okFallback = await copyTextToClipboard('https://샘링크.kr/b', {
    clipboard: { writeText: async () => { throw new Error('NotAllowedError'); } },
    doc: fakeDoc,
  });
  assert.equal(okFallback, true);
  assert.equal(copiedValue, 'https://샘링크.kr/b');
  assert.equal(removed, true);

  // 3) 둘 다 불가 → false
  const failed = await copyTextToClipboard('https://샘링크.kr/c', {
    clipboard: { writeText: async () => { throw new Error('NotAllowedError'); } },
    doc: { ...fakeDoc, execCommand: () => false },
  });
  assert.equal(failed, false);
});

test('복사·새 창(발표 모드)·항상 위에가 iframe 환경에서도 안내·폴백을 제공한다', () => {
  assert.match(page, /copyTextToClipboard\(url\)/);
  assert.match(page, /copyTextToClipboard\(resultUrl\)/);
  assert.match(page, /async function copySavedLink\(url: string\)[\s\S]{0,200}setToastMessage\("복사했어요"\)/);
  assert.match(page, /function openPresentView\(slug: string\)[\s\S]{0,420}opened\.opener = null[\s\S]{0,120}새 창이 차단되었어요/);
  // noopener 를 넘긴 window.open 은 늘 null 이라 차단 안내가 잘못 뜬다
  assert.doesNotMatch(page, /window\.open\([^)]*\)[^;]*noopener/);
  assert.match(page, /Document PiP 실패[\s\S]{0,160}setToastMessage\(/);
});

test('로그인 풀림(401) 시 폴더 자동 저장 무한 재시도를 멈추고, 관리자 작업도 401 시 로그아웃한다', () => {
  assert.match(page, /response\.status === 401[\s\S]{0,200}folderSyncReady\.current = false[\s\S]{0,120}setIsAccountConnected\(false\)/);
  assert.match(page, /else if \(retryLater && attempt < 3\)/);
  assert.equal((admin.match(/if \(response\.status === 401\)/g) ?? []).length >= 3, true);
});

test('별명 지우기/수정이 서버 목록과 결과 무대에도 반영되고, 띄운 제목·묶음 제목·조회수가 표시된다', () => {
  assert.match(page, /existing\.label = link\.label \?\? existing\.label;/);
  assert.match(page, /setMyLinks\(\(current\) =>\s*current\.map\(\(link\) => \(link\.slug === slug \? \{ \.\.\.link, label: nextLabel \} : link\)\)/);
  assert.match(page, /className="stage-title"/);
  assert.match(myLinksRoute, /click_count/);
  assert.match(myLinksRoute, /clickCount: link\.click_count \?\? 0/);
  assert.match(myLinksRoute, /link\.display_label \?\? \(bundleTitle \|\| undefined\)/);
  assert.match(page, /statsForLink\?\.clickCount \?\? link\.clickCount \?\? 0/);
});

test('떠 있는 QR 버튼 클릭 시 드래그가 시작되지 않고, 삭제 시 고정 QR 해제 및 서버 삭제 후 hiddenSlugs 미오염', () => {
  assert.match(page, /const handleMouseDown = [\s\S]{0,120}if \(target\.closest\("button"\)\) return;/);
  assert.match(page, /const handleTouchStart = [\s\S]{0,120}if \(target\.closest\("button"\)\) return;/);
  assert.match(page, /if \(pinnedSlug === slug\) \{\s*setPinnedQrUrl\(null\);\s*setPinnedSlug\(null\);\s*\}/);
  assert.match(page, /removeSavedLinkLocally\(slug, \{ hide: false \}\)/);
});

test('태블릿·휴대폰 폭에서 기기 옮기기·삭제 확인·떠 있는 QR 헤더가 넘치지 않는다', () => {
  assert.match(css, /\.link-transfer-actions, \.link-transfer-claim \{ display: flex; flex-wrap: wrap;/);
  assert.match(css, /\.link-transfer-code \{ display: flex; flex-wrap: wrap;/);
  assert.match(css, /\.inline-delete-confirm \{\s*display: flex;\s*flex-wrap: wrap;/);
  assert.match(css, /\.floating-qr-container \{\s*position: fixed;\s*width: min\(260px, calc\(100vw - 20px\)\);/);
  assert.match(css, /min-height: 38px;\s*height: auto;/);
});
