// docs/PRODUCT.md "다음 단계" 3번: 100년 동안의 큰 사건을 연표로 보여 준다. 여기서는 30년을, century.test.js에서는 100년을 본다.
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { HOURS_PER_YEAR } from '../src/sim/config.js';
import { historyBook, yearOf } from '../src/sim/history.js';
import { createVillage, run, step } from '../src/sim/village.js';
import { createWitness } from './witness.js';

const SEEDS = [1, 2, 3];
const YEARS = 30;
const villages = [];

before(() => {
  for (const seed of SEEDS) {
    const v = createVillage(seed);
    const witness = createWitness(v);
    const falseLegends = [];
    const books = []; // 다섯 해마다 펴 본 역사책
    for (let h = 1; h <= YEARS * HOURS_PER_YEAR; h++) {
      step(v);
      witness.look();
      if (h % HOURS_PER_YEAR === 0) falseLegends.push(...witness.falseLegends());
      if (h % (5 * HOURS_PER_YEAR) === 0) books.push(historyBook(v));
    }
    villages.push({ seed, falseLegends, v, witness, books, book: historyBook(v) });
  }
});
const every = (check) => {
  assert.equal(villages.length, SEEDS.length);
  for (const one of villages) check(one, `시드 ${one.seed}`);
};

test('일어난 일은 빠짐없이, 일어나지 않은 일은 하나도 없이 적힌다', () => every(({ witness }, seed) => {
  assert.deepEqual(witness.disagreements(), [], seed);
  for (const [kind, list] of Object.entries(witness.seen)) assert.ok(list.length, `${seed}: ${kind}을 한 번도 보지 못했다`);
}));

test('이름을 남긴 사람들은 해마다 펴 보아도 정말 으뜸이다', () => every(({ falseLegends, book }, seed) => {
  assert.deepEqual(falseLegends, [], seed);
  assert.equal(book.legends.length, 4, seed);
}));

test('그래프는 오늘까지만 그린다', () => {
  const v = createVillage(1);
  assert.deepEqual(historyBook(v).folk, [{ year: 0, count: 10 }]);
  run(v, HOURS_PER_YEAR - v.hour);
  assert.deepEqual(historyBook(v).folk.map((one) => one.year), [0, 1]);
  run(v, HOURS_PER_YEAR / 2);
  assert.deepEqual(historyBook(v).folk.map((one) => one.year), [0, 1, 1.5]);
});

test('한번 쓴 줄은 세월이 흘러도 바뀌지 않는다', () => every(({ books }, seed) => {
  for (let i = 1; i < books.length; i++) {
    const old = books[i - 1].lines.filter((e) => !e.open);
    const now = new Set(books[i].lines.map((e) => JSON.stringify(e)));
    for (const e of old) assert.ok(now.has(JSON.stringify(e)), `${seed}: 사라지거나 바뀐 줄: ${e.text}`);
    const named = (b) => b.chapters.filter((c) => c.done).map((c) => c.name);
    assert.deepEqual(named(books[i]).slice(0, named(books[i - 1]).length), named(books[i - 1]), seed);
  }
}));

test('역사책을 펴 보아도 마을의 역사는 달라지지 않는다', () => {
  const [read, plain] = [createVillage(5), createVillage(5)];
  for (let i = 0; i < 60; i++) {
    const before = JSON.stringify(read);
    historyBook(read);
    assert.equal(JSON.stringify(read), before);
    run(read, 48);
  }
  assert.deepEqual(read, run(plain, 60 * 48));
});

test('첫 일과 가장 큰 일은 사실이다', () => every(({ v, witness, book }, seed) => {
  const text = (kind) => book.lines.filter((e) => e.kind === kind).map((e) => e.text);
  const only = (list, word, at) => assert.deepEqual(list.flatMap((t, i) => (t.includes(word) ? [i] : [])), at, `${seed}: ${word}`);
  only(text('birth'), '첫 아기', [0]);
  only(text('wedding'), '첫 혼례', [0]);
  only(text('feast'), '첫 잔치', [0]);
  only(text('famine'), '첫 흉년', [0]);
  only(text('plague'), '첫 돌림병', [0]);
  const records = (sizes) => sizes.flatMap((n, i) => (i && n > Math.max(...sizes.slice(0, i)) ? [i] : []));
  only(text('feast'), '그때까지 가장 큰', records(witness.seen.feast.map((e) => e.guests)));
  const over = (kind) => v.trials.filter((t) => t.kind === kind && t.recovered !== null);
  only(text('famine'), '그때까지 가장 비싼', records(over('famine').map((t) => t.peak)));
  only(text('plague'), '그때까지 가장 크게', records(over('plague').map((t) => t.sick.length)));
  // 떠난 사람의 나이와 자식 수
  for (const e of book.lines.filter((one) => one.kind === 'death')) {
    const r = v.residents[e.who];
    assert.ok(e.text.includes(`${Math.floor((r.died - r.born) / 360)}살에`), e.text);
    const kids = v.residents.filter((o) => o.parents.includes(r.id) && o.born <= r.died).length;
    assert.equal(Number(e.text.match(/자식 (\d+)명/)?.[1] ?? 0), kids, e.text);
  }
}));

test('연표는 날짜 순서이고, 10년마다 한 장으로 나뉘며, 다 지나간 장에만 이름이 있다', () => every(({ book }, seed) => {
  assert.ok(book.lines.every((e, i) => !i || e.day >= book.lines[i - 1].day), seed);
  assert.equal(book.passed, YEARS);
  assert.deepEqual(book.chapters.filter((c) => c.done).map((c) => [c.from, c.to]), [[1, 10], [11, 20], [21, 30]]);
  assert.deepEqual(book.chapters.flatMap((c) => c.lines), book.lines, `${seed}: 장으로 나누며 잃어버린 줄이 있다`);
  for (const c of book.chapters) {
    assert.equal(Boolean(c.name), c.done);
    assert.ok(c.lines.every((e) => yearOf(e.day) >= c.from && yearOf(e.day) <= c.to));
    assert.equal(c.counts.birth, c.lines.filter((e) => e.kind === 'birth').length);
  }
}));

test('첫날에도, 모두 굶어 사라진 마을에서도 역사책이 펼쳐진다', () => {
  const first = historyBook(createVillage(1));
  assert.equal(first.lines.length, 1);
  assert.match(first.summary, /첫해/);
  const gone = run(createVillage(1, { grainPerHour: 0 }), HOURS_PER_YEAR);
  const book = historyBook(gone);
  assert.ok(book.lines.some((e) => e.kind === 'death' && e.big && e.text.includes('굶주림')));
  assert.ok(!gone.residents.some((r) => r.alive) === (book.folk.at(-1).count === 0));
  assert.doesNotMatch(JSON.stringify(book), /NaN|undefined|Infinity/);
});

test('같은 이름을 물려 쓴 사람은 몇 번째인지 밝힌다', () => {
  const v = createVillage(1);
  Object.assign(v.residents[1], { name: v.residents[0].name });
  v.chronicle.push({ day: 1, kind: 'master', who: 1, job: 'cook' });
  assert.ok(historyBook(v).lines.at(-1).text.startsWith(`두 번째 ${v.residents[0].name}`));
});
