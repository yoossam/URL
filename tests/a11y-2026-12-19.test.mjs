import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

// 2026-12-19 샘링크 화면 점검(네오 #2·#3·#4·#5·#6·#7) — 되돌아가지 않게
const page = await readFile(new URL('../app/page.tsx', import.meta.url), 'utf8');
const css = await readFile(new URL('../app/globals.css', import.meta.url), 'utf8');
const admin = await readFile(new URL('../app/admin/admin-page-client.tsx', import.meta.url), 'utf8');

test('창 넷 모두 초점 관리(열면 안으로·Tab 가두기·닫으면 복귀)', () => {
  for (const ref of ['qrModalRef', 'savedLinkModalRef', 'savedQrModalRef', 'importModalRef']) {
    assert.match(page, new RegExp(`useDialogFocus\\([^;]*, ${ref}\\)`), ref);
    assert.match(page, new RegExp(`ref=\\{${ref}\\}`), ref);
  }
});

test('첫 화면 h1, 모드 단추 눌림 상태, 묶음 입력칸 이름', () => {
  assert.match(page, /<h1 className="brand-heading">/);
  assert.equal((page.match(/aria-pressed=\{createMode === "(single|bundle|manage)"\}/g) ?? []).length, 3);
  assert.match(page, /aria-label="묶음 제목"/);
  assert.match(page, /aria-label=\{`\$\{index \+ 1\}번째 링크 이름`\}/);
  assert.match(page, /aria-label=\{`\$\{index \+ 1\}번째 링크 주소`\}/);
});

test('모든 조작 요소에 초점 링, 대비 AA 색, 휴대폰 44px', () => {
  assert.match(css, /button:focus-visible,\na:focus-visible,\ninput:focus-visible/);
  assert.match(css, /\.mini-button\.danger \{ background: #dc2626; \}/);
  assert.match(css, /\.present-goal-banner \{ background: #15803d; \}/);
  assert.match(css, /\.list-more \{ min-height: 44px; \}/);
});

test('교사에게 낯선 말(AOT·DB) 없음, 관리자 로그인은 누르는 동안 막힘', () => {
  assert.doesNotMatch(page, /항상 위에 \(AOT\)/);
  assert.doesNotMatch(page, /DB에서도/);
  assert.match(admin, /disabled=\{isLoggingIn\}/);
  assert.match(admin, /aria-label="링크 검색"/);
});
