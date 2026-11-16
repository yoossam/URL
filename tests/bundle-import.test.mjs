import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { addImportedItems, BUNDLE_MAX_ITEMS, BUNDLE_MIN_ITEMS, importableLinks } from '../lib/bundle-items.ts';

// 2026-11-16 선생님: 만들어 둔 개별 링크를 불러와 묶음으로, 항목 상한 12, 넣는 주소는 원래 주소.
const NOW = Date.parse('2026-11-16T12:00:00Z');
const link = (slug, extra = {}) => ({ slug, destination: `https://example.com/${slug}`, ...extra });

test('상한은 12, 서버와 화면이 같은 값을 쓴다', async () => {
  assert.equal(BUNDLE_MIN_ITEMS, 2);
  assert.equal(BUNDLE_MAX_ITEMS, 12);
  const route = await readFile(new URL('../app/api/shorten/route.ts', import.meta.url), 'utf8');
  assert.match(route, /from "@\/lib\/bundle-items"/);
  assert.doesNotMatch(route, /const BUNDLE_MAX_ITEMS/);
  const page = await readFile(new URL('../app/page.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /\/8\)|< 8 \?/);
});

test('불러올 수 있는 것: 개별 링크 중 멈추지 않고 끝나지 않은 것만', () => {
  const list = [
    link('a'),
    link('bundle', { isBundle: true }),
    link('stopped', { isActive: false }),
    link('ended', { expiresAt: '2026-11-15T00:00:00Z' }),
    link('later', { expiresAt: '2026-12-01T00:00:00Z' }),
    { slug: 'empty', destination: '' },
  ];
  assert.deepEqual(importableLinks(list, NOW).map((entry) => entry.slug), ['a', 'later']);
});

test('넣기: 빈 칸부터 채우고, 이름은 이름표(없으면 주소 이름), 주소는 원래 주소', () => {
  const start = [{ label: '', url: '' }, { label: '', url: '' }];
  const { items, added } = addImportedItems(start, [link('a', { label: '활동지' }), link('b'), link('c')]);
  assert.equal(added, 3);
  assert.deepEqual(items, [
    { label: '활동지', url: 'https://example.com/a' },
    { label: 'b', url: 'https://example.com/b' },
    { label: 'c', url: 'https://example.com/c' },
  ]);
});

test('같은 주소는 건너뛰고, 12개를 넘는 것은 넣지 않는다', () => {
  const start = [{ label: '직접', url: 'https://example.com/a/' }];
  const many = Array.from({ length: 15 }, (_, i) => link(`n${i}`));
  const { items, added, skipped } = addImportedItems(start, [link('a'), ...many]);
  assert.equal(items.length, BUNDLE_MAX_ITEMS);
  assert.equal(added, 11);
  assert.deepEqual(skipped, { duplicate: 1, overflow: 4 });
  assert.equal(items[0].label, '직접', '직접 넣은 칸은 그대로');
});
