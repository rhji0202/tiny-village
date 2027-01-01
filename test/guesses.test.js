// 결말 맞히기의 채점이 마을에서 실제로 벌어진 일과 맞는지 소식과 견주어 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HOURS_PER_YEAR } from '../src/sim/config.js';
import { openQuestions } from '../src/sim/questions.js';
import { sellPrice } from '../src/sim/market.js';
import { createVillage, step } from '../src/sim/village.js';
import { betOn, createGuesses } from '../src/ui/guesses.js';

test('결말 맞히기는 마을 소식과 똑같이 채점한다', () => {
  const answers = {};
  for (let seed = 1; seed <= 24; seed++) {
    const v = createVillage(seed);
    const guesses = createGuesses();
    const asked = new Set();
    let present = new Set(); // 잔치 시간에 장터에 있던 사람을 따로 센다
    for (let h = 0; h < HOURS_PER_YEAR; h++) {
      for (const q of openQuestions(v)) {
        const bet = betOn(v, q);
        if (!bet || asked.has(bet.key)) continue;
        asked.add(bet.key);
        guesses.choose(bet, true, `${q.kind}|${v.residents[q.who].name}|${q.text.match(/앙숙 (.+)도/)?.[1]}`);
      }
      step(v);
      if (v.hour === 17) present = new Set();
      if (v.hour === 17 || v.hour === 18) for (const r of v.residents) if (r.place === 'market') present.add(r.name);
      for (const done of guesses.settle(v)) {
        const [kind, name, foe] = done.text.split('|');
        const now = v.events.filter((e) => e.day === v.day && e.hour === v.hour).map((e) => e.text);
        const [yes, no] = {
          job: [/되었습니다|직접 요리하기로/, /접었습니다|계속하기로/],
          famine: [null, /이겨 냈습니다/],
          plague: [/옮아 앓아누웠습니다/, /돌림병이 물러갔습니다/],
          debt: [/갚았습니다/, /갚지 못했습니다|받지 않기로/],
        }[kind] ?? [];
        answers[`${kind} ${done.right}`] = (answers[`${kind} ${done.right}`] ?? 0) + 1;
        if (kind === 'feast') {
          assert.equal(present.has(foe), done.right, `시드 ${seed}, ${v.day}일 ${foe}`);
          continue;
        }
        // 흉년과 돌림병은 마을 전체의 일이라 물어본 사람의 이름이 아니라 소식과 그때의 값, 앓은 사람 수를 견준다
        if (kind === 'famine' || kind === 'plague') {
          const t = v.trials.at(-1);
          const reached = kind === 'famine' ? sellPrice(v, 'grain') >= v.config.famineGuess : t.sick.length >= t.folk * v.config.plagueGuess;
          assert.equal(reached, done.right, `시드 ${seed}, ${v.day}일 ${kind}`);
          if (kind === 'plague' || !done.right) assert.ok(now.some((text) => (done.right ? yes : no).test(text)), `시드 ${seed}, ${v.day}일 ${kind}: ${now.join(' / ')}`);
          continue;
        }
        // 두 번째로 늦은 빚은 소식 없이 미뤄진다
        if (kind === 'debt' && !done.right) assert.ok(!now.some((text) => yes.test(text) && text.startsWith(name)), `시드 ${seed}, ${v.day}일 ${name}`);
        else assert.ok(now.some((text) => (done.right ? yes : no).test(text) && text.includes(name)), `시드 ${seed}, ${v.day}일 ${done.text} → ${done.answer}: ${now.join(' / ')}`);
      }
    }
  }
  for (const kind of ['job', 'debt', 'feast', 'famine', 'plague']) for (const right of [true, false]) assert.ok(answers[`${kind} ${right}`] > 0, `${kind} ${right}인 결말을 보지 못했다`);
});

test('돈을 빌린 둘이 부부가 되어 빚이 없어지면 맞고 틀림을 가리지 않는다', () => {
  for (const marry of [true, false]) {
    const v = createVillage(1);
    const debt = { from: 0, to: 1, amount: 80, due: 30, late: 0 };
    v.debts = [debt];
    const guesses = createGuesses();
    guesses.choose(betOn(v, { kind: 'debt', who: 1 }), true, '빚');
    assert.deepEqual(guesses.settle(v), []);
    v.debts = [];
    if (marry) [v.residents[0].spouse, v.residents[1].spouse] = [1, 0];
    assert.equal(guesses.settle(v).length, marry ? 0 : 1);
  }
});
