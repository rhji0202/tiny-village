// "다음 사건"이 멈추는 곳과, 계절과, 집에 걸리는 물건
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG } from '../src/sim/config.js';
import { createVillage, step } from '../src/sim/village.js';
import { lifeOf } from '../src/sim/history.js';
import { JOBS } from '../src/sim/words.js';
import { createSights } from '../src/ui/sights.js';
import { AUTUMN, seasonOf, SPRING, SUMMER, WINTER } from '../src/ui/seasons.js';
import { TOKEN_NAMES } from '../src/ui/scenery.js';

/** 한 해 동안 볼거리에서 멈춘 기록 */
function year(seed, who = null) {
  const v = createVillage(seed);
  const sights = createSights();
  sights.skip(v);
  const stops = [];
  for (let h = 0; h < 360 * 24; h++) {
    const before = v.events.at(-1) ?? null;
    step(v);
    const copy = JSON.stringify(v);
    const sight = sights.find(v, v.events.slice(v.events.indexOf(before) + 1), who);
    assert.equal(JSON.stringify(v), copy, '볼거리를 찾다가 마을이 바뀌었다');
    if (sight) stops.push({ hour: h, day: v.day, tasks: v.residents.map((r) => r.task.kind), ...sight });
  }
  return { v, stops };
}

test('다음 사건은 며칠에 한 번꼴로 있고, 멈춘 곳에는 늘 볼거리가 있다', () => {
  for (const seed of [1, 7, 11]) {
    const { stops } = year(seed);
    assert.ok(stops.length > 50 && stops.length < 360, `시드 ${seed}: 한 해에 ${stops.length}번`);
    for (const s of stops) assert.ok(s.event || s.ids.some((id) => ['quarrel', 'makeup', 'wed', 'feast'].includes(s.tasks[id])));
    const feasts = stops.filter((s) => !s.event && s.ids.some((id) => s.tasks[id] === 'feast')).map((s) => s.day);
    assert.equal(new Set(feasts).size, feasts.length, '같은 잔치에 두 번 멈췄다');
  }
});

test('한 사람을 따라가면 그 사람이 나오는 일에만 멈춘다', () => {
  const { stops } = year(7, 2);
  assert.ok(stops.length > 3);
  for (const s of stops) assert.ok(s.ids.includes(2));
});

test('계절은 석 달마다 바뀌고 해마다 되풀이된다', () => {
  const months = [WINTER, WINTER, SPRING, SPRING, SPRING, SUMMER, SUMMER, SUMMER, AUTUMN, AUTUMN, AUTUMN, WINTER];
  for (const y of [0, 1, 99]) months.forEach((season, m) => {
    for (const date of [1, 30]) assert.equal(seasonOf(y * 360 + m * 30 + date), season);
  });
});

test('상인이 파는 물건과 명인의 직업마다 집에 걸 그림이 있다', () => {
  for (const name of [...DEFAULT_CONFIG.keepsakes, ...Object.keys(JOBS)]) assert.ok(TOKEN_NAMES.includes(name), name);
});

test('지난날에는 본인이 겪은 일만 있고, 아이가 태어난 일은 두 부모 모두에게 있다', () => {
  const v = createVillage(3);
  for (let h = 0; h < 360 * 24 * 12; h++) step(v);
  const child = v.residents.find((r) => r.id >= v.config.startFolk.length && r.parents.length);
  for (const id of [child.id, ...child.parents]) assert.ok(lifeOf(v, id).some((e) => e.kind === 'birth' && e.who === child.id));
  for (const r of v.residents) for (const e of lifeOf(v, r.id)) assert.ok(e.text.includes(r.name), `${r.name}: ${e.text}`);
});
