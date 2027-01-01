// 시드 하나를 100년 돌리고 매시간 살핀 결과를 돌려준다.
import { parentPort } from 'node:worker_threads';
import { createVillage, explain, step, totalMoney } from '../src/sim/village.js';
import { HOURS_PER_YEAR } from '../src/sim/config.js';
import { historyBook } from '../src/sim/history.js';
import { createWitness } from './witness.js';

const YEARS = 100;

function generation(v, r, memo = new Map()) {
  if (!memo.has(r.id)) memo.set(r.id, r.parents.length ? 1 + Math.max(...r.parents.map((p) => generation(v, v.residents[p], memo))) : 1);
  return memo.get(r.id);
}

parentPort.on('message', (seed) => {
  const v = createVillage(seed);
  const money = totalMoney(v);
  const witness = createWitness(v);
  const started = performance.now();
  const births = [0]; // 아기가 태어난 해. 가장 긴 공백을 재려고 처음과 끝을 함께 둔다
  const still = [];
  const problems = [];
  let [fewest, most, known] = [Infinity, 0, v.residents.length];
  for (let h = 0; h < YEARS * HOURS_PER_YEAR && problems.length < 5; h++) {
    const before = v.residents.map((r) => ({ kind: r.task.kind, hunger: r.hunger }));
    step(v);
    witness.look();
    const where = `${v.day}일 ${v.hour}시`;
    if (totalMoney(v) !== money) problems.push(`${where}: 돈의 총합이 달라졌다`);
    let living = 0;
    for (const r of v.residents) {
      if (!r.alive) continue;
      living++;
      if (!r.task.why || !r.task.doing) problems.push(`${where}: ${r.name}의 결정에 이유가 없다`);
      if (r.money < 0 || r.goods.grain < 0 || r.goods.wood < 0 || r.goods.food < 0) problems.push(`${where}: ${r.name}의 돈이나 물건이 음수다`);
      if (before[r.id]?.kind === 'eat' && r.hunger >= before[r.id].hunger) problems.push(`${where}: ${r.name}이(가) 먹는다면서 빈 그릇을 들었다`);
      still[r.id] = before[r.id]?.kind === r.task.kind ? still[r.id] + 1 : 0;
      if (still[r.id] >= 48) problems.push(`${where}: ${r.name}이(가) 이틀째 "${explain(r)}"에 멈춰 있다`);
    }
    if (v.market.money < 0 || Object.values(v.market.stock).some((n) => n < 0)) problems.push(`${where}: 시장의 돈이나 재고가 음수다`);
    fewest = Math.min(fewest, living);
    most = Math.max(most, living);
    for (; known < v.residents.length; known++) if (v.residents[known].parents.length) births.push(h / HOURS_PER_YEAR);
  }
  const alive = v.residents.filter((r) => r.alive);
  const opened = performance.now();
  const book = historyBook(v);
  const pages = { ms: performance.now() - opened, wrong: [...witness.disagreements(), ...witness.falseLegends()], years: book.passed, chapters: book.chapters.filter((c) => c.done).map((c) => ({ name: c.name, big: c.lines.filter((e) => e.big).length })), lines: book.lines.length };
  parentPort.postMessage({
    book: pages,
    seed, problems, fewest, most,
    trials: v.trials.map(({ kind, start, until, recovered, sick, dead }) => ({ kind, late: recovered === null ? null : recovered - (kind === 'plague' ? start : until), sick: sick.length, dead })),
    births: births.length - 1,
    gap: Math.max(...[...births, YEARS].map((year, i, all) => (i ? year - all[i - 1] : 0))),
    now: alive.length,
    kids: alive.filter((r) => r.job === null).length,
    arrivals: v.residents.slice(10).filter((r) => !r.parents.length).length,
    founders: v.residents.slice(0, 10).filter((r) => r.alive).length,
    generations: Math.max(...v.residents.map((r) => generation(v, r))),
    starved: v.residents.filter((r) => r.cause === 'hunger').map((r) => r.name),
    missed: v.missed.map((m) => `${m.day}일 ${v.residents[m.who].name}(${m.what === 'eat' ? '못 먹음' : '못 잠'}): ${m.why}`),
    seconds: (performance.now() - started) / 1000,
  });
});
