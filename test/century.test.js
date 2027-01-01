// docs/PRODUCT.md "다음 단계" 1번: 나이, 출생, 가족을 넣고 100년을 돌려도 마을이 유지되는지 본다.
// 1년 기준과 같은 시드 30개를 쓴다. SEEDS=5처럼 줄이는 것은 고치는 동안에만 쓴다.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';

const SEEDS = Array.from({ length: Number(process.env.SEEDS ?? 30) }, (_, i) => i + 1);
const results = [];

before(async () => {
  const left = [...SEEDS];
  await Promise.all(Array.from({ length: Math.min(left.length, availableParallelism()) }, () => new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./century-worker.js', import.meta.url));
    const next = () => (left.length ? worker.postMessage(left.shift()) : worker.terminate().then(resolve));
    worker.on('message', (result) => { results.push(result); next(); });
    worker.on('error', reject);
    next();
  })));
  results.sort((a, b) => a.seed - b.seed);
});
after(() => {
  console.log('시드  주민(최소~최대, 100년 뒤)  아이  세대  태어난 아기  아기가 없던 가장 긴 기간(년)  이웃 마을에서 온 사람  못 먹거나 못 잔 날  흉년  돌림병(떠난 사람)  초');
  for (const r of results) console.log([r.seed, `${r.fewest}~${r.most}, ${r.now}`, r.kids, r.generations, r.births, r.gap.toFixed(1), r.arrivals, r.missed.length, r.trials.filter((t) => t.kind === 'famine').length, `${r.trials.filter((t) => t.kind === 'plague').length}(${r.trials.reduce((sum, t) => sum + t.dead, 0)})`, r.seconds.toFixed(0)].join('\t'));
  for (const r of results) for (const m of r.missed) console.log(`시드 ${r.seed}, ${m}`);
});
const every = (check) => {
  assert.equal(results.length, SEEDS.length);
  for (const r of results) check(r, `시드 ${r.seed}`);
};

test('100년 동안 매시간 돈이 보존되고, 음수가 없고, 멈춘 사람이 없다', () => every((r, seed) => assert.deepEqual(r.problems, [], seed)));
test('100년 동안 굶어 죽는 주민이 없다', () => every((r, seed) => assert.deepEqual(r.starved, [], seed)));
test('마을이 비거나 넘치지 않는다: 주민은 늘 7명에서 20명 사이다', () => every((r, seed) => assert.ok(r.fewest >= 7 && r.most <= 20, `${seed}: ${r.fewest}~${r.most}명`)));
test('처음 살던 사람이 모두 떠난 뒤에도 마을은 이어진다: 4세대 넘게 내려가고, 아기가 없는 기간이 한 세대(19년)를 넘지 않는다', () => every((r, seed) => {
  assert.equal(r.founders, 0, `${seed}: 처음 주민이 아직 살아 있다`);
  assert.ok(r.generations >= 4, `${seed}: ${r.generations}세대`);
  assert.ok(r.gap < 19, `${seed}: ${r.gap.toFixed(1)}년 동안 아기가 없었다`);
}));
test('흉년과 돌림병을 여러 번 겪고, 그때마다 두 달 안에 회복한다', () => every((r, seed) => {
  for (const kind of ['famine', 'plague']) assert.ok(r.trials.filter((t) => t.kind === kind).length >= 8, `${seed}: ${kind}`);
  // 마지막 것은 100년이 끝날 때 아직 겪는 중일 수 있다
  for (const t of r.trials.slice(0, -1)) assert.ok(t.late !== null && t.late <= 60, `${seed}: ${JSON.stringify(t)}`);
}));
test('먹지 못하거나 자지 못한 날은 드물고, 모두 이유가 남는다', () => every((r, seed) => {
  assert.ok(r.missed.every((m) => /: ./.test(m)), seed);
  assert.ok(r.missed.length <= 36, `${seed}: ${r.missed.length}일`); // 100년 36,000일 가운데 0.1%
}));
test('역사책에 100년 동안의 큰 사건이 빠짐없이 남고, 장마다 읽을 만한 만큼의 큰 사건이 있다', () => every(({ book }, seed) => {
  assert.deepEqual(book.wrong, [], seed);
  assert.equal(book.years, 100);
  assert.equal(book.chapters.length, 10);
  for (const c of book.chapters) assert.ok(c.big >= 1 && c.big <= 20, `${seed}: ${c.name}에 큰 사건 ${c.big}개`);
  assert.ok(new Set(book.chapters.map((c) => c.name)).size >= 3, `${seed}: 시대 이름이 다 비슷하다`);
  assert.ok(book.ms < 200, `${seed}: 역사책을 엮는 데 ${book.ms.toFixed(0)}ms`);
}));
