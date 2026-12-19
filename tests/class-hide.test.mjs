import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

// 2026-12-19 선생님: 수업 활용 제안 2번(떠 있는 QR 잠시 가리기)·5번(기기 옮기기 코드 가리기)
const page = await readFile(new URL('../app/page.tsx', import.meta.url), 'utf8');

test('떠 있는 QR: 가리기 단추가 있고, 가리면 QR 대신 안내, 새로 고정하면 다시 보임', () => {
  assert.match(page, /className="drag-hide-btn"[\s\S]{0,200}aria-pressed=\{isPinnedHidden\}/);
  assert.match(page, /\{isPinnedHidden \? \(\s*<button type="button" className="floating-qr-hidden"/);
  assert.match(page, /setPinnedQrUrl\(url\);\s*setIsPinnedHidden\(false\);/);
});

test('항상 위에 창에도 가리기 단추', () => {
  assert.match(page, /hideButton\.addEventListener\("click"/);
  assert.match(page, /card\.append\(title, imageBox, hiddenNote, label, liveCount, hideButton\)/);
});

test('6자리 코드는 처음에 가려지고, 보기를 누르면 30초 뒤 다시 가려진다', () => {
  assert.match(page, /setTransferCode\(data\.code\);\s*setIsTransferCodeShown\(false\);/);
  assert.match(page, /\{isTransferCodeShown \? transferCode : "●●●●●●"\}/);
  assert.match(page, /const TRANSFER_CODE_SHOW_SECONDS = 30;/);
  assert.match(page, /if \(!isTransferCodeShown\) return;\s*const timer = window\.setTimeout\(\(\) => setIsTransferCodeShown\(false\), TRANSFER_CODE_SHOW_SECONDS \* 1000\);\s*return \(\) => window\.clearTimeout\(timer\);\s*\}, \[isTransferCodeShown\]\);/);
  // 실제 29초·30초 동작은 리드가 브라우저 가상 시계로 확인(2026-12-19)
});
