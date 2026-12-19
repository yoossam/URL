import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

// Node는 TSX와 CSS 모듈을 직접 읽지 못하므로 이 컴포넌트만 변환한다.
const component = new URL(import.meta.resolve('../app/b/[slug]/bundle-now.tsx'));
const hooks = registerHooks({
  load(url, context, nextLoad) {
    if (url === new URL('./bundle-now.module.css', component).href) {
      return { format: 'module', shortCircuit: true, source: 'export default { list: "list", badge: "badge" }' };
    }
    if (url !== component.href) return nextLoad(url, context);
    const { outputText } = ts.transpileModule(readFileSync(component, 'utf8'), {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    return { format: 'module', shortCircuit: true, source: outputText };
  },
});
const { bundleNowKey, readStep, BundleNow, BundleItem } = await import(component.href);
hooks.deregister();

test('같은 묶음에서 마지막으로 누른 번호만 복원하고 다른 묶음과 분리한다', () => {
  const stored = new Map();
  stored.set(bundleNowKey('과학'), '1');
  stored.set(bundleNowKey('과학'), '2');
  assert.equal(readStep(stored.get(bundleNowKey('과학')), 2), 2);
  assert.equal(stored.has(bundleNowKey('수학')), false);
});

test('목록에 있는 정수 번호만 복원한다', () => {
  assert.equal(readStep('1', 12), 1);
  assert.equal(readStep('12', 12), 12);
  for (const value of [null, '', '0', '-1', '13', '1.5', '2번', '01', ' 1', '1e1']) {
    assert.equal(readStep(value, 12), null);
  }
});

test('서버에서는 강조 없이 새 탭 링크와 번호를 렌더링한다', () => {
  const html = renderToStaticMarkup(createElement(BundleNow, { slug: '과학', count: 1 },
    createElement(BundleItem, { href: 'https://example.com/', step: 1, label: '영상', host: 'example.com' })));
  assert.match(html, /href="https:\/\/example.com\/" target="_blank" rel="noreferrer"/);
  assert.match(html, /class="bundle-item-index">1</);
  assert.doesNotMatch(html, /aria-current|지금 하는 활동/);
});
