// 결말 맞히기. 보는 사람의 예상을 적어 두었다가 일이 끝나면 맞았는지 알려 준다.
// 마을 상태는 읽기만 한다. 무엇을 고르든 마을의 역사는 달라지지 않는다.
import { foesOf } from '../sim/bonds.js';
import { trouble } from '../sim/events.js';

/** 지금 이 질문에 걸 수 있는 내기. 결말을 분명히 가릴 수 있는 질문에만 있다 */
export function betOn(v, question) {
  const r = v.residents[question.who];
  if (question.kind === 'job' && r.mulling) {
    const { mulling, job } = r;
    return {
      key: `job:${r.id}:${mulling.until}`,
      options: ['바꾼다', '그대로다'],
      // 마음을 정하면 mulling이 비워진다
      outcome: () => {
        if (!r.alive) return 'void';
        if (r.mulling === mulling) return null;
        // 살림이 급해 엉뚱한 일로 옮겼다면 어느 쪽도 맞히지 못한 것이라 없던 일로 한다
        return r.job === mulling.job || (r.job === job ? false : 'void');
      },
    };
  }
  if (question.kind === 'debt') {
    const debt = v.debts.find((d) => d.to === question.who);
    if (!debt) return null;
    const { late, due, from, to, amount } = debt;
    const married = v.residents[from].spouse === to;
    return {
      key: `debt:${from}:${to}:${due}`,
      options: ['갚는다', '못 갚는다'],
      outcome: (now) => {
        if (!now.residents[from].alive || !now.residents[to].alive) return 'void';
        if (now.debts.includes(debt)) return debt.late > late ? false : null;
        if (!married && now.residents[from].spouse === to) return 'void'; // 둘이 부부가 되면 빚은 없던 일이 된다
        // 빚이 사라졌다면 갚았거나, 빌려준 사람이 받지 않기로 한 것이다
        return now.events.some((e) => e.kind === 'debt' && e.day >= due && e.who === to && e.other === from && e.text.includes(`${amount}냥`));
      },
    };
  }
  if (question.kind === 'feast' && v.feast) {
    const { feast } = v;
    const foe = foesOf(v, v.residents[feast.host])[0];
    if (!foe || (feast.day === v.day && v.hour >= v.config.feastStart)) return null;
    return {
      key: `feast:${feast.host}:${feast.day}:${foe.id}`,
      options: ['온다', '안 온다'],
      outcome: (now) => (now.feast === feast ? null : feast.ate.length ? feast.guests.includes(foe.id) : 'void'),
    };
  }
  const t = trouble(v);
  if (question.kind === 'famine' && t.peak < v.config.famineGuess && v.day < t.until) {
    return {
      key: `famine:${t.from}`,
      options: ['오른다', '안 오른다'],
      outcome: (now) => (t.peak >= now.config.famineGuess ? true : t.recovered === null ? null : false),
    };
  }
  if (question.kind === 'plague') {
    const many = Math.ceil(t.folk * v.config.plagueGuess);
    if (t.sick.length >= many) return null;
    return {
      key: `plague:${t.from}`,
      options: ['번진다', '안 번진다'],
      outcome: () => (t.sick.length >= many ? true : t.recovered === null ? null : false),
    };
  }
  return null;
}

export function createGuesses() {
  const open = new Map();
  const score = { right: 0, total: 0 };
  return {
    score,
    /** 이 내기에 고른 답. 아직 고르지 않았으면 undefined */
    chosen: (key) => open.get(key)?.yes,
    choose(bet, yes, text) {
      if (!open.has(bet.key)) open.set(bet.key, { ...bet, yes, text });
    },
    /** 한 시간이 흐를 때마다 부른다. 결말이 난 내기들을 돌려준다 */
    settle(v) {
      const done = [];
      for (const [key, bet] of open) {
        const result = bet.outcome(v);
        if (result === null) continue;
        open.delete(key);
        if (result === 'void') continue;
        const right = result === bet.yes;
        score.total++;
        if (right) score.right++;
        done.push({ right, text: bet.text, answer: bet.options[result ? 0 : 1] });
      }
      return done;
    },
    /** 다른 마을을 열면 걸어 둔 것은 거둔다. 점수는 남는다 */
    reset: () => open.clear(),
  };
}
