// 지금 궁금한 일: 아직 결말이 나지 않은 일을 질문으로 돌려준다. 상태를 바꾸지 않는다.
import { ageOf, bondOf, canMarry, childrenOf, dreamProgress, foesOf, isChild } from './bonds.js';
import { DAYS_PER_YEAR } from './config.js';
import { trouble } from './events.js';
import { JOBS, josa } from './words.js';

const alive = (v) => v.residents.filter((r) => r.alive);

const inDays = (n) => (n <= 0 ? '오늘' : n === 1 ? '내일' : `${n}일 뒤`);

/** 가까운 일부터 차례로 */
export function openQuestions(v) {
  const out = [];
  const name = (id) => v.residents[id].name;
  if (v.feast) {
    const host = v.residents[v.feast.host];
    const foe = foesOf(v, host)[0];
    const when = v.feast.day === v.day && v.hour >= v.config.feastStart ? '지금' : `${inDays(v.feast.day - v.day)} 저녁`;
    out.push({ rank: 0, kind: 'feast', who: host.id, text: `${when} ${host.name}의 잔치, ${foe ? `앙숙 ${foe.name}도 올까요?` : '몇 명이나 모일까요?'}` });
  }
  if (v.wedding) {
    const [a, b] = v.wedding.pair.map((id) => v.residents[id]);
    const when = v.wedding.day === v.day ? '오늘' : inDays(v.wedding.day - v.day);
    out.push({ rank: 0.5, kind: 'wedding', who: a.id, text: b ? `${when} 혼례를 올리는 ${josa(a.name, '과/와')} ${josa(b.name, '은/는')} 잘 살까요?` : `${when} ${josa(a.name, '과/와')} 혼인하러 이웃 마을에서 누가 올까요?` });
  }
  const t = trouble(v);
  if (t && alive(v).length) {
    const adults = alive(v).filter((r) => !isChild(r));
    const poorest = adults.reduce((a, b) => (a && a.money <= b.money ? a : b), null) ?? alive(v)[0];
    if (t.kind === 'famine') {
      const text = v.day < t.start ? `${inDays(t.start - v.day)} 흉년이 들면 ${v.config.famineGuess}냥까지 곡식값이 오를까요?` : t.peak < v.config.famineGuess && v.day < t.until ? `이번 흉년에 곡식값이 ${v.config.famineGuess}냥까지 오를까요?` : v.day < t.until ? `${josa(poorest.name, '은/는')} 이 흉년을 무사히 넘길까요?` : `흉년이 지난 지금, ${poorest.name}의 살림도 다시 일어설까요?`;
      out.push({ rank: -1, kind: 'famine', who: poorest.id, text });
    } else {
      const many = Math.ceil(t.folk * v.config.plagueGuess);
      const ill = alive(v).find((r) => r.ill?.plague) ?? poorest;
      out.push({ rank: -1, kind: 'plague', who: ill.id, text: t.sick.length < many ? `${ill.name}도 걸린 돌림병이 주민 ${many}명에게까지 번질까요?` : `돌림병에 걸린 ${josa(ill.name, '은/는')} 곧 자리를 털고 일어날까요?` });
    }
  }
  if (v.trader?.left && !t) {
    const fan = alive(v).filter((r) => !isChild(r)).reduce((a, b) => (a && a.money >= b.money ? a : b), null);
    if (fan) out.push({ rank: 0.3, kind: 'trader', who: fan.id, text: `떠돌이 상인의 ${josa(v.trader.keepsake, '을/를')} 누가 사게 될까요?` });
  }
  const single = [];
  for (const r of alive(v)) {
    if (r.ill && !out.some((q) => q.kind === 'plague' && q.who === r.id)) out.push({ rank: 0.7, kind: 'ill', who: r.id, text: `앓아누운 ${ageOf(v, r)}살 ${josa(r.name, '은/는')} 다시 일어날까요?` });
    if (r.expecting !== null) {
      const days = r.expecting - v.day;
      const first = childrenOf(v, r).length === 0;
      out.push({ rank: days <= 30 ? 0.9 : 3.2, kind: 'birth', who: r.id, text: `${days <= 10 ? '곧' : days <= 30 ? '이달 안에' : `${Math.ceil(days / 30)}달 뒤`} 태어날 ${r.name}의 ${first ? '첫 ' : ''}아기는 누구를 닮을까요?` });
    }
    if (isChild(r)) {
      const days = r.born + v.config.adultAge * DAYS_PER_YEAR - v.day;
      if (days <= 60) out.push({ rank: 2.2, kind: 'grown', who: r.id, text: `곧 ${v.config.adultAge}살이 되는 ${josa(r.name, '은/는')} 어떤 일을 고를까요?` });
    }
    for (const o of single) if (canMarry(v, r, o) && bondOf(v, r.id, o.id).score >= v.config.courtHint) out.push({ rank: 1.8, kind: 'court', who: o.id, text: `요즘 부쩍 가까운 ${josa(o.name, '과/와')} ${josa(r.name, '은/는')} 혼인하게 될까요?` });
    single.push(r);
    if (r.mulling) out.push({ rank: 1, kind: 'job', who: r.id, text: `${josa(r.name, '은/는')} ${josa(JOBS[r.job].name, '을/를')} 그만두고 ${josa(JOBS[r.mulling.job].name, '이/가')} 될까요?` });
  }
  for (const d of v.debts) {
    const days = d.due - v.day;
    out.push({ rank: d.late ? 1.5 : 2 + days / 10, kind: 'debt', who: d.to, text: `${josa(name(d.to), '은/는')} ${name(d.from)}에게 빌린 ${d.amount}냥을 ${d.late ? '이번에는' : `${inDays(days)}까지`} 갚을까요?` });
  }
  const near = alive(v).filter((r) => !isChild(r)).map((r) => ({ r, k: dreamProgress(v, r)[0] / dreamProgress(v, r)[1] })).filter(({ k }) => k < 1).sort((a, b) => b.k - a.k);
  // 거의 이룬 꿈만 묻되, 마을이 잠잠하면 가장 가까운 꿈 하나라도 묻는다
  for (const { r, k } of near.filter((one, i) => one.k >= v.config.dreamNear || (i === 0 && !out.length))) {
    const [now, goal] = dreamProgress(v, r);
    const text = { rich: `${goal}냥까지 ${goal - now}냥 남은 ${josa(r.name, '은/는')} 큰 부자가 될까요?`, feast: `${josa(r.name, '은/는')} ${goal - now}냥을 더 모아 잔치를 열까요?`, friends: `${josa(r.name, '은/는')} 친구를 ${goal - now}명 더 사귈까요?`, master: `${josa(r.name, '은/는')} ${goal - now}일을 더 버텨 명인이 될까요?` }[r.dream];
    out.push({ rank: 3 + (1 - k), kind: 'dream', who: r.id, text });
  }
  const seen = new Set();
  for (const r of alive(v)) {
    for (const foe of foesOf(v, r)) {
      if (seen.has(foe.id)) continue;
      out.push({ rank: 4 + Math.min(0.9, (v.day - bondOf(v, r.id, foe.id).since) / 400), kind: 'quarrel', who: r.id, text: `앙숙인 ${josa(r.name, '과/와')} ${josa(foe.name, '은/는')} 언제 화해할까요?` });
    }
    seen.add(r.id);
  }
  return out.sort((a, b) => a.rank - b.rank);
}

