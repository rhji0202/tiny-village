// 마을의 역사책. 살아온 일을 연표로 엮는다. 상태를 바꾸지 않고, 난수도 쓰지 않는다.
// 소식(v.events)은 최근 것만 남으므로, 사람(v.residents)과 어려움(v.trials)의 기록, 그리고 v.chronicle에서 엮는다.
// 한번 쓴 줄은 나중에 바뀌지 않는다. '가장 큰'은 늘 '그때까지 가장 큰'이라는 뜻이다.
import { DAYS_PER_YEAR, HOURS_PER_DAY } from './config.js';
import { JOBS, josa } from './words.js';

export const yearOf = (day) => Math.floor((day - 1) / DAYS_PER_YEAR) + 1;
export const DECADE = 10;

/** 잔치, 혼례, 명인처럼 다른 곳에 남지 않는 일을 적어 둔다 */
export const record = (v, kind, who, more = {}) => v.chronicle.push({ day: v.day, kind, who, ...more });

const isFounder = (v, r) => r.id < v.config.startFolk.length;

/** 그날이 시작될 때 마을에 살던 사람 수. 그날 오거나 떠난 사람은 다음 날부터 셈에 나타난다 */
export const populationOn = (v, day) => v.residents.filter((r) => (isFounder(v, r) || r.joined < day) && (r.died === null || r.died >= day)).length;
const populationNow = (v) => v.residents.filter((r) => r.alive).length;

/** 처음 살던 부모 없는 사람이 1세대다. 이웃 마을에서 온 사람도 1세대로 친다 */
function generations(v) {
  const out = [];
  for (const r of v.residents) out[r.id] = 0;
  const of = (id) => (out[id] ||= 1 + Math.max(0, ...v.residents[id].parents.map(of)));
  for (const r of v.residents) of(r.id);
  return out;
}

const ORDER = ['', '첫', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];
/** 이름은 물려 쓰기도 한다. 같은 이름의 앞사람이 있으면 몇 번째인지 밝힌다 */
function namer(v) {
  const seen = {};
  const names = v.residents.map((r) => {
    const n = (seen[r.name] = (seen[r.name] ?? 0) + 1);
    return n === 1 ? r.name : `${ORDER[n] ?? n} 번째 ${r.name}`;
  });
  return (id) => names[id];
}

const sentence = (...parts) => parts.filter(Boolean).join(' ');

/** 마을이 정말 겪은 어려움. 흉년은 조짐이 아니라 든 날부터, 돌림병은 앓은 사람이 있을 때만 친다 */
const happenedTrials = (v) => v.trials.filter((t) => v.day >= t.start && (t.kind === 'famine' || t.sick.length));

function trialLines(v) {
  const top = { famine: 0, plague: 0 };
  const trials = happenedTrials(v);
  return trials.map((t) => {
    const first = trials.find((o) => o.kind === t.kind) === t;
    const over = t.recovered !== null;
    const size = t.kind === 'famine' ? t.peak : t.sick.length;
    const worst = over && !first && size > top[t.kind];
    if (over) top[t.kind] = Math.max(top[t.kind], size);
    const base = { day: t.start, kind: t.kind, who: null, other: null, big: true, open: !over };
    if (t.kind === 'famine') {
      if (!over) return { ...base, text: '흉년이 들었습니다. 마을은 아직 이겨 내는 중입니다.' };
      return { ...base, text: sentence(
        `${first ? '첫 ' : ''}흉년이 ${t.until - t.start}일 동안 이어져 곡식값이 ${t.peak}냥까지 올랐습니다.`,
        worst && '그때까지 가장 비싼 값이었습니다.',
        t.helped.length > 0 && `곳간을 열어 ${t.helped.length}집에 곡식을 나눠 주었습니다.`,
        t.dead ? `${t.dead}명이 굶어 죽었습니다.` : '굶어 죽은 사람은 없었습니다.') };
    }
    if (!over) return { ...base, text: '돌림병이 돌기 시작했습니다. 마을은 아직 이겨 내는 중입니다.' };
    return { ...base, text: sentence(
      `${first ? '첫 ' : ''}돌림병이 ${t.recovered - t.start}일 동안 돌아 ${t.folk}명 가운데 ${t.sick.length}명이 앓았습니다.`,
      worst && '그때까지 가장 크게 번진 병이었습니다.',
      t.dead ? `${t.dead}명이 세상을 떠났습니다.` : !t.sick.some((id) => v.residents[id].died !== null && v.residents[id].died <= t.recovered) && '모두 자리를 털고 일어났습니다.') };
  });
}

function birthLines(v, name) {
  const gen = generations(v);
  let newest = Math.max(...v.residents.filter((r) => isFounder(v, r)).map((r) => gen[r.id]));
  let first = true;
  return v.residents.filter((r) => !isFounder(v, r) && r.parents.length).map((r) => {
    const opens = gen[r.id] > newest;
    newest = Math.max(newest, gen[r.id]);
    const big = opens || first;
    const text = sentence(`${josa(name(r.parents[0]), '과/와')} ${name(r.parents[1])}의 아이 ${josa(name(r.id), '이/가')} 태어났습니다.`, first && '마을에서 태어난 첫 아기입니다.', opens && `마을의 ${gen[r.id]}세대가 시작되었습니다.`);
    first = false;
    return { day: r.born, kind: 'birth', who: r.id, other: r.parents[0], big, text };
  });
}

function deathLines(v, name) {
  const founders = v.residents.filter((r) => isFounder(v, r));
  const last = founders.every((r) => !r.alive) ? founders.reduce((a, b) => (b.died >= a.died ? b : a)) : null;
  return v.residents.filter((r) => !r.alive).map((r) => {
    const kids = v.residents.filter((o) => o.parents.includes(r.id) && o.born <= r.died).length;
    const how = { hunger: '굶주림 끝에 ', plague: '돌림병을 앓다 ' }[r.cause] ?? '';
    const life = [r.master && `${JOBS[r.master].name} 명인이었고`, kids && `자식 ${kids}명을 두었고`].filter(Boolean).join(', ').replace(/고$/, '습니다.');
    return { day: r.died, kind: 'death', who: r.id, other: null, big: r === last || r.cause === 'hunger', text: sentence(
      `${josa(name(r.id), '이/가')} ${how}${Math.floor((r.died - r.born) / DAYS_PER_YEAR)}살에 세상을 떠났습니다.`, life,
      r === last && '이로써 마을을 처음 일군 사람이 모두 떠났습니다.') };
  });
}

function chronicleLines(v, name) {
  const firsts = new Set();
  const first = (key) => !firsts.has(key) && !!firsts.add(key);
  let guests = 0;
  return v.chronicle.map((e) => {
    const line = { day: e.day, kind: e.kind, who: e.who, other: e.other ?? null };
    if (e.kind === 'wedding') {
      const big = first('wedding');
      return { ...line, big, text: sentence(`${josa(name(e.who), '과/와')} ${e.outsider ? '이웃 마을에서 온 ' : ''}${josa(name(e.other), '이/가')} 부부가 되었습니다.`, big && '마을에서 열린 첫 혼례입니다.') };
    }
    if (e.kind === 'master') {
      const big = first(e.job);
      const again = !first(`${e.who} ${e.job}`); // 다른 일을 하다 돌아와 다시 명인이 되기도 한다
      return { ...line, big, text: `${josa(name(e.who), '이/가')} ${big ? '마을의 첫 ' : again ? '다시 ' : ''}${JOBS[e.job].name} 명인이 되었습니다.` };
    }
    const opening = first('feast');
    const big = opening || e.guests > guests;
    guests = Math.max(guests, e.guests);
    return { ...line, big, text: sentence(`${name(e.who)}의 잔치에 손님 ${e.guests}명이 모였습니다.`, opening && '마을에서 열린 첫 잔치입니다.', big && !opening && '그때까지 가장 큰 잔치였습니다.') };
  });
}

/** 연표의 모든 줄. 오래된 일부터 */
export function timeline(v) {
  const name = namer(v);
  const start = v.residents.filter((r) => isFounder(v, r)).length;
  return [
    { day: 1, kind: 'start', who: null, other: null, big: true, text: `주민 ${start}명이 마을을 이루고 살기 시작했습니다.` },
    ...trialLines(v), ...birthLines(v, name), ...deathLines(v, name), ...chronicleLines(v, name),
  ].sort((a, b) => a.day - b.day);
}

/** 한 사람이 겪은 일. 부모는 둘 다 아이가 태어난 일을 겪은 것으로 친다 */
export const lifeOf = (v, id) => timeline(v).filter((e) => e.who === id || e.other === id || (e.kind === 'birth' && v.residents[e.who].parents.includes(id)));

const count = (lines, kind) => lines.filter((e) => e.kind === kind).length;

/** 10년에 붙이는 이름. 평소보다 가장 두드러지게 많았던 일에서 따온다 */
function eraName(v, lines) {
  const { eraUsual, eraStands } = v.config;
  const starved = v.residents.filter((r) => r.cause === 'hunger' && lines.some((e) => e.kind === 'death' && e.who === r.id)).length;
  if (starved) return '굶주림의 시대';
  const names = { famine: '흉년이 잦던 시대', plague: '돌림병의 시대', birth: '아기 울음의 시대', death: '이별의 시대', wedding: '혼례의 시대', feast: '잔치의 시대', master: '명인의 시대' };
  const [top, times] = Object.keys(names).map((kind) => [kind, count(lines, kind) / eraUsual[kind]]).reduce((a, b) => (b[1] > a[1] ? b : a));
  return times >= eraStands ? names[top] : '잔잔한 시대';
}

/** 10년씩 묶은 장. 아직 다 지나지 않은 장에는 이름이 없다 */
function chapters(v, lines) {
  const out = [];
  for (let from = 1; from <= yearOf(v.day); from += DECADE) {
    const to = from + DECADE - 1;
    const inside = lines.filter((e) => yearOf(e.day) >= from && yearOf(e.day) <= to);
    const done = yearOf(v.day) > to;
    out.push({
      from, to, done, lines: inside,
      name: done ? eraName(v, inside) : null,
      folk: [populationOn(v, (from - 1) * DAYS_PER_YEAR + 1), done ? populationOn(v, to * DAYS_PER_YEAR + 1) : populationNow(v)],
      counts: Object.fromEntries(['birth', 'death', 'wedding', 'feast', 'famine', 'plague'].map((kind) => [kind, count(inside, kind)])),
    });
  }
  return out.filter((c) => c.done || c.lines.length); // 막 시작한 장은 첫 일이 생기면 연다
}

/** 이름을 남긴 사람들. 견줄 만한 사람이 없으면 빠진다 */
function legends(v, name) {
  const best = (list, score) => list.reduce((a, b) => (score(b) > (a ? score(a) : 0) ? b : a), null);
  const heirs = (id) => {
    const found = new Set();
    // 처음 주민은 자식의 번호가 부모보다 작기도 해서, 더 늘지 않을 때까지 훑는다
    for (let size = -1; size !== found.size;) {
      size = found.size;
      for (const r of v.residents) if (r.parents.some((p) => p === id || found.has(p))) found.add(r.id);
    }
    return [...found];
  };
  const out = [];
  const gone = v.residents.filter((r) => !r.alive);
  const days = (r) => (r.died ?? v.day) - r.born;
  const oldest = best(v.residents, days);
  if (gone.length) out.push({ title: '가장 오래 산 사람', who: oldest.id, name: name(oldest.id), text: `${Math.floor(days(oldest) / DAYS_PER_YEAR)}살${oldest.alive ? '이 된 지금도 마을에 살고 있습니다' : '까지 살았습니다'}.` });
  const root = best(v.residents.filter((r) => isFounder(v, r)), (r) => heirs(r.id).filter((id) => v.residents[id].alive).length);
  if (root) out.push({ title: '핏줄이 가장 많이 남은 처음 주민', who: root.id, name: name(root.id), text: `지금 사는 주민 가운데 ${heirs(root.id).filter((id) => v.residents[id].alive).length}명이 자손입니다.` });
  const rich = best(gone, (r) => r.estate ?? 0);
  if (rich) out.push({ title: '가장 많은 돈을 남긴 사람', who: rich.id, name: name(rich.id), text: `${rich.estate}냥을 남기고 떠났습니다.` });
  const party = best(v.chronicle.filter((e) => e.kind === 'feast'), (e) => e.guests);
  if (party) out.push({ title: '가장 큰 잔치를 연 사람', who: party.who, name: name(party.who), text: `${yearOf(party.day)}년째에 손님 ${party.guests}명을 불렀습니다.` });
  return out;
}

/** 화면이 그대로 보여 줄 수 있는 역사책 한 권 */
export function historyBook(v) {
  const lines = timeline(v);
  const years = yearOf(v.day);
  const passed = years - 1; // 다 지나간 햇수
  const now = (v.day - 1 + (v.day === 1 ? 0 : v.hour / HOURS_PER_DAY)) / DAYS_PER_YEAR;
  const n = (kind) => count(lines, kind);
  const over = happenedTrials(v).filter((t) => t.recovered !== null);
  const endured = (kind) => over.filter((t) => t.kind === kind).length;
  const happened = [['태어난 아기', n('birth'), '명'], ['떠난 사람', n('death'), '명'], ['이겨 낸 흉년', endured('famine'), '번'], ['이겨 낸 돌림병', endured('plague'), '번']].filter(([, many]) => many).map(([what, many, unit]) => `${what} ${many}${unit}`);
  return {
    years,
    passed,
    lines,
    chapters: chapters(v, lines),
    legends: legends(v, namer(v)),
    // 해마다 첫날이 시작될 때의 주민 수. 마지막은 지금
    folk: [
      ...Array.from({ length: years }, (_, i) => ({ year: i, count: populationOn(v, i * DAYS_PER_YEAR + 1) })),
      ...(now > passed ? [{ year: now, count: populationNow(v) }] : []),
    ],
    summary: `${v.config.startFolk.length}명으로 시작한 마을이 ${passed ? `${passed}년을 살아왔습니다` : '첫해를 보내고 있습니다'}.${happened.length ? ` 그동안 ${happened.join(', ')}이 있었습니다.` : ''} ${populationNow(v) ? `지금은 ${populationNow(v)}명이 살고 있습니다` : '지금은 아무도 살지 않습니다'}.`,
  };
}
