// 완료 기준을 눈으로 확인하기 위한 요약표: node scripts/report.mjs [시드 수]
import { createVillage, step, totalMoney } from '../src/sim/village.js';
import { HOURS_PER_YEAR } from '../src/sim/config.js';

const seeds = Number(process.argv[2] ?? 30);
const sum = { 사망: 0, 못먹은날: 0, 못잔날: 0 };
let slowest = 0;
console.log('시드  사망  못먹음  못잠  전직  곡식  장작  음식(재고 최소~최대)  주민 돈(최소~최대)  ms');
for (let seed = 1; seed <= seeds; seed++) {
  const v = createVillage(seed);
  const money = totalMoney(v);
  const range = { grain: [1e9, 0], wood: [1e9, 0], food: [1e9, 0] };
  let jobs = 0;
  const before = v.residents.map((r) => r.job);
  const t = performance.now();
  for (let i = 0; i < HOURS_PER_YEAR; i++) {
    step(v);
    for (const g in range) range[g] = [Math.min(range[g][0], v.market.stock[g]), Math.max(range[g][1], v.market.stock[g])];
    v.residents.forEach((r, k) => { if (r.job !== before[k]) { jobs++; before[k] = r.job; } });
  }
  const ms = performance.now() - t;
  slowest = Math.max(slowest, ms);
  if (totalMoney(v) !== money) throw new Error(`시드 ${seed}: 돈의 총합이 달라짐`);
  const dead = v.residents.filter((r) => !r.alive).length;
  const eat = v.missed.filter((m) => m.what === 'eat').length;
  const sleep = v.missed.filter((m) => m.what === 'sleep').length;
  sum.사망 += dead; sum.못먹은날 += eat; sum.못잔날 += sleep;
  const wallets = v.residents.map((r) => r.money);
  console.log([seed, dead, eat, sleep, jobs, ...Object.values(range).map((r) => r.join('~')), `${Math.min(...wallets)}~${Math.max(...wallets)}`, ms.toFixed(0)].join('\t'));
}
console.log(sum, `가장 느린 1년 ${slowest.toFixed(0)}ms`);
