import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  disableFlaggedLinks,
  extractRescanUrls,
  safelyRecordRescanAlert,
} from '../lib/rescan-links.ts';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const COMPOSE_PATH = path.join(ROOT, 'docker-compose.yml');

/** docker-compose.yml 에서 cleanup 서비스의 sh -c 블록 스크립트를 꺼낸다(외부 YAML 패키지 없이). */
function extractCleanupScript() {
  const src = readFileSync(COMPOSE_PATH, 'utf8');
  const lines = src.split(/\r?\n/);

  const cleanupIdx = lines.findIndex((line) => /^  cleanup:\s*$/.test(line));
  assert.ok(cleanupIdx >= 0, 'docker-compose.yml 에 cleanup 서비스가 있어야 해요');

  let cmdIdx = -1;
  for (let i = cleanupIdx + 1; i < lines.length; i += 1) {
    if (/^  [a-zA-Z0-9_-]+:\s*$/.test(lines[i]) || /^\S/.test(lines[i])) break;
    if (/^    command:\s*$/.test(lines[i])) {
      cmdIdx = i;
      break;
    }
  }
  assert.ok(cmdIdx >= 0, 'cleanup 서비스에 command 블록이 있어야 해요');

  let blockStart = -1;
  let listIndent = 0;
  for (let i = cmdIdx + 1; i < lines.length; i += 1) {
    const m = lines[i].match(/^(\s*)-\s*\|\s*$/);
    if (m) {
      blockStart = i + 1;
      listIndent = m[1].length;
      break;
    }
  }
  assert.ok(blockStart > 0, 'cleanup.command 에 - | 블록 스크립트가 있어야 해요');

  let contentIndent = -1;
  const bodyLines = [];
  for (let i = blockStart; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim() === '') {
      bodyLines.push('');
      continue;
    }
    const indent = line.match(/^(\s*)/)[1].length;
    if (indent <= listIndent) break;
    if (contentIndent < 0) contentIndent = indent;
    bodyLines.push(line.slice(contentIndent));
  }

  const rawScript = bodyLines.join('\n').trimEnd() + '\n';
  // Docker Compose 환경변수 치환에 먹히지 않도록 cleanup.command 안의 모든 $ 는 $$ 로 이스케이프돼야 한다.
  assert.doesNotMatch(
    rawScript,
    /(^|[^$])\$(?!\$)/,
    'cleanup.command 안에는 이스케이프 안 된 단일 $ 가 없어야 해요',
  );
  return { rawCompose: src, script: rawScript.replaceAll('$$', '$') };
}

/**
 * compose 에서 꺼낸 실제 셸 고리를 가짜 curl·sleep 함수로 한 바퀴(CLEANUP_INTERVAL_SECONDS 전까지) 돌려
 * stdout, stderr, curl 호출 기록, sleep 인자 기록을 돌려준다.
 */
function runCleanupOneCycle(script, fakeCurlCases) {
  const dir = mkdtempSync(path.join(tmpdir(), 'samlink-cleanup-test-'));
  try {
    const counterFile = path.join(dir, 'count');
    const curlLogFile = path.join(dir, 'curl.log');
    const sleepLogFile = path.join(dir, 'sleep.log');
    writeFileSync(counterFile, '0', 'utf8');

    const casesSh = fakeCurlCases
      .map((entry, idx) => {
        const n = idx + 1;
        if (entry.exitCode) {
          return `    ${n}) return ${entry.exitCode} ;;`;
        }
        const safeBody = String(entry.body ?? '').replaceAll("'", "'\\''");
        return `    ${n}) printf '%s\\n%s' '${safeBody}' '${entry.httpCode}'; return 0 ;;`;
      })
      .join('\n');

    const harness = [
      `COUNTER_FILE='${counterFile}'`,
      `CURL_LOG='${curlLogFile}'`,
      `SLEEP_LOG='${sleepLogFile}'`,
      'curl() {',
      '  n=$(cat "$COUNTER_FILE")',
      '  n=$((n + 1))',
      '  printf "%s" "$n" > "$COUNTER_FILE"',
      '  last=""',
      '  for arg in "$@"; do last="$arg"; done',
      '  printf "%s\\n" "$last" >> "$CURL_LOG"',
      '  case "$n" in',
      casesSh,
      '    *) return 7 ;;',
      '  esac',
      '}',
      'sleep() {',
      '  printf "%s\\n" "$1" >> "$SLEEP_LOG"',
      '  if [ "$1" = "$CLEANUP_INTERVAL_SECONDS" ]; then exit 0; fi',
      '}',
      script,
    ].join('\n');

    const res = spawnSync('sh', ['-c', harness], {
      encoding: 'utf8',
      env: {
        PATH: process.env.PATH,
        CLEANUP_URL: 'http://app:3000/api/cleanup-expired',
        RESCAN_URL: 'http://app:3000/api/rescan-links',
        CLEANUP_INTERVAL_SECONDS: '3600',
        RESCAN_EVERY_LOOPS: '24',
        CLEANUP_TOKEN: 'SECRET-TOKEN-DO-NOT-LEAK',
      },
      timeout: 5000,
    });

    assert.equal(res.status, 0, `셸 고리가 정상 종료해야 해요: stderr=${res.stderr}`);
    const curlCalls = readFileSync(curlLogFile, 'utf8').trim().split('\n').filter(Boolean);
    const sleeps = readFileSync(sleepLogFile, 'utf8').trim().split('\n').filter(Boolean);
    return { stdout: res.stdout, stderr: res.stderr, curlCalls, sleeps };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('docker-compose.yml cleanup 고리가 sh -n 문법 검사를 통과하고 주기·주소·토큰 설정을 유지한다', () => {
  const { rawCompose, script } = extractCleanupScript();
  execFileSync('sh', ['-n'], { input: script, encoding: 'utf8' });

  assert.match(rawCompose, /CLEANUP_INTERVAL_SECONDS:\s*"3600"/);
  assert.match(rawCompose, /RESCAN_EVERY_LOOPS:\s*"24"/);
  assert.match(rawCompose, /CLEANUP_URL:\s*http:\/\/app:3000\/api\/cleanup-expired/);
  assert.match(rawCompose, /RESCAN_URL:\s*http:\/\/app:3000\/api\/rescan-links/);
  assert.match(rawCompose, /CLEANUP_TOKEN:\s*"\$\{SHORTENER_ADMIN_TOKEN\}"/);
});

test('cleanup 셸 고리: 두 번 실패(연결 실패·500) 뒤 성공하면 10초씩 기다린 뒤 정상 응답만 남긴다', () => {
  const { script } = extractCleanupScript();
  const { stdout, stderr, curlCalls, sleeps } = runCleanupOneCycle(script, [
    { exitCode: 6 },
    { httpCode: 500, body: '{"error":"db busy"}' },
    { httpCode: 200, body: '{"deleted":3}' },
    { httpCode: 200, body: '{"checked":12,"blocked":[]}' },
  ]);

  assert.deepEqual(curlCalls, [
    'http://app:3000/api/cleanup-expired',
    'http://app:3000/api/cleanup-expired',
    'http://app:3000/api/cleanup-expired',
    'http://app:3000/api/rescan-links',
  ]);
  assert.deepEqual(sleeps, ['60', '10', '10', '3600']);
  assert.deepEqual(stdout.trim().split('\n'), ['{"deleted":3}', '{"checked":12,"blocked":[]}']);
  assert.equal(stderr.trim(), '', '재시도 끝에 성공하면 오류 줄을 남기지 않아야 해요');
  assert.ok(!stdout.includes('SECRET-TOKEN-DO-NOT-LEAK') && !stderr.includes('SECRET-TOKEN-DO-NOT-LEAK'));
});

test('cleanup 셸 고리: 세 번 모두 실패하면 시각·호출 이름 한 줄만 남기고 다음 주기로 넘어간다', () => {
  const { script } = extractCleanupScript();
  const { stdout, stderr, curlCalls, sleeps } = runCleanupOneCycle(script, [
    { exitCode: 6 },
    { exitCode: 6 },
    { httpCode: 500, body: '{"error":"server"}' },
    { httpCode: 502, body: '{"error":"safe browsing"}' },
    { httpCode: 502, body: '{"error":"safe browsing"}' },
    { httpCode: 500, body: '{"error":"server"}' },
  ]);

  assert.deepEqual(curlCalls, [
    'http://app:3000/api/cleanup-expired',
    'http://app:3000/api/cleanup-expired',
    'http://app:3000/api/cleanup-expired',
    'http://app:3000/api/rescan-links',
    'http://app:3000/api/rescan-links',
    'http://app:3000/api/rescan-links',
  ]);
  assert.deepEqual(sleeps, ['60', '10', '10', '10', '10', '3600']);
  assert.equal(stdout.trim(), '');

  const errLines = stderr.trim().split('\n').filter(Boolean);
  assert.equal(errLines.length, 2, '호출마다 실패 요약 한 줄씩만 남겨야 해요');
  assert.match(errLines[0], /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z cleanup-expired /);
  assert.match(errLines[1], /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z rescan-links /);
  assert.ok(!stderr.includes('SECRET-TOKEN-DO-NOT-LEAK'), '토큰 값이 로그에 찍히면 안 돼요');
});

test('cleanup 셸 고리: 4xx 응답은 재시도하지 않고 한 줄로만 남긴다', () => {
  const { script } = extractCleanupScript();
  const { stderr, curlCalls, sleeps } = runCleanupOneCycle(script, [
    { httpCode: 401, body: '{"error":"인증이 필요합니다."}' },
    { httpCode: 200, body: '{"checked":0,"blocked":[]}' },
  ]);

  assert.deepEqual(curlCalls, [
    'http://app:3000/api/cleanup-expired',
    'http://app:3000/api/rescan-links',
  ]);
  assert.deepEqual(sleeps, ['60', '3600']);
  const errLines = stderr.trim().split('\n').filter(Boolean);
  assert.equal(errLines.length, 1);
  assert.match(errLines[0], /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z cleanup-expired .*401/);
  assert.ok(!stderr.includes('SECRET-TOKEN-DO-NOT-LEAK'));
});

test('extractRescanUrls: 깨진 bundle_items 나 빈 destination 이 섞여도 던지지 않고 유효한 http(s) 주소만 꺼낸다', () => {
  assert.deepEqual(
    extractRescanUrls({ id: 1, slug: 'a', destination: 'https://example.com/1', bundle_items: null }),
    ['https://example.com/1'],
  );
  assert.deepEqual(
    extractRescanUrls({
      id: 2,
      slug: 'b',
      destination: 'https://fallback.example',
      bundle_items: { items: 'corrupted-not-array' },
    }),
    ['https://fallback.example'],
  );
  assert.deepEqual(
    extractRescanUrls({
      id: 3,
      slug: 'c',
      destination: '',
      bundle_items: {
        items: [null, 42, { url: '' }, { url: 'javascript:alert(1)' }, { url: ' https://good.example/x ' }],
      },
    }),
    ['https://good.example/x'],
  );
  assert.deepEqual(
    extractRescanUrls({ id: 4, slug: 'd', destination: null, bundle_items: null }),
    [],
  );
});

test('disableFlaggedLinks: 일괄 중지가 실패해도 한 건씩 격리해 나머지 위험 링크를 멈춘다', async () => {
  const flagged = [
    { link: { id: 10, slug: 'bad1', destination: 'https://bad1.example', bundle_items: null }, threat: 'MALWARE' },
    { link: { id: 11, slug: 'bad2', destination: 'https://bad2.example', bundle_items: null }, threat: 'SOCIAL_ENGINEERING' },
    { link: { id: 12, slug: 'bad3', destination: 'https://bad3.example', bundle_items: null }, threat: 'MALWARE' },
  ];

  const oneCalls = [];
  const res = await disableFlaggedLinks(flagged, {
    disableMany: async () => ({ error: new Error('bulk failed') }),
    disableOne: async (id) => {
      oneCalls.push(id);
      if (id === 11) throw new Error('row lock timeout');
      return { error: null };
    },
  });

  assert.deepEqual(oneCalls, [10, 11, 12]);
  assert.deepEqual(res.succeeded.map((x) => x.link.slug), ['bad1', 'bad3']);
  assert.deepEqual(res.failed.map((x) => x.item.link.slug), ['bad2']);
});

test('safelyRecordRescanAlert: 경고 RPC 가 실패하거나 예외를 던져도 전체 재검사를 500 으로 멈추지 않는다', async () => {
  const errors = [];
  const ok1 = await safelyRecordRescanAlert(
    async () => ({ error: { message: 'rpc down' } }),
    (e) => errors.push(e),
  );
  const ok2 = await safelyRecordRescanAlert(
    async () => { throw new Error('network drop'); },
    (e) => errors.push(e),
  );
  const ok3 = await safelyRecordRescanAlert(
    async () => ({ error: null }),
    (e) => errors.push(e),
  );

  assert.equal(ok1, false);
  assert.equal(ok2, false);
  assert.equal(ok3, true);
  assert.equal(errors.length, 2);
});
