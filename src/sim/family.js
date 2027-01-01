// 세대가 이어지는 일: 태어나고, 자라고, 혼인하고, 늙고, 떠난다.
// 돈은 새로 생기지 않는다. 새로 온 사람은 빈손이고, 떠난 사람의 돈은 누군가에게 그대로 이어진다.
import { ageOf, bondOf, canMarry, childrenOf, dropBond, homeFood, housemates, isBaby, isChild, isIll, isSingle, kinship, kinWord, related, spouseOf } from './bonds.js';
import { DAYS_PER_YEAR, HOURS_PER_DAY } from './config.js';
import { expectedIncome } from './decide.js';
import { buyPrice } from './market.js';
import { chance, randInt } from './rng.js';
import { trouble } from './events.js';
import { record } from './history.js';
import { giveNature, greet, log, makeKin, newDream, shift } from './story.js';
import { JOBS, josa, NAMES } from './words.js';

const alive = (v) => v.residents.filter((r) => r.alive);
const pick = (v, list) => list[randInt(v, [0, list.length - 1])];
const most = (list, score) => list.reduce((a, b) => (a && score(a) >= score(b) ? a : b), null);
export const randomSex = (v) => (chance(v, 50) ? 'f' : 'm');

/** 아직 아무도 쓰지 않은 이름. 다 썼으면 떠난 사람의 이름을 물려받는다 */
function newName(v) {
  const used = new Set(v.residents.map((r) => r.name));
  const living = new Set(alive(v).map((r) => r.name));
  const fresh = NAMES.filter((n) => !used.has(n));
  return pick(v, fresh.length ? fresh : NAMES.filter((n) => !living.has(n)));
}

/** 주민 한 명을 마을에 들인다. 빈손의 아이로 시작하고, 일과 돈은 부르는 쪽에서 정한다 */
export function makeResident(v, { sex, born, home, parents = [], spouse = null, expecting = null }) {
  const c = v.config;
  const r = {
    id: v.residents.length,
    name: newName(v),
    sex,
    born,
    joined: v.day, // 마을에 살기 시작한 날
    died: null,
    estate: null, // 떠나며 남긴 돈
    cause: null,
    parents,
    spouse,
    keepsakes: [], // 간직한 물건 { name, from: 준 사람, day }
    expecting, // 아기가 태어날 날
    ill: null, // { until } 앓아누운 동안
    helped: -99, // 가족의 도움을 받은 소식을 마지막으로 전한 날
    grief: null, // { who, until } 가족을 떠나보낸 뒤
    home,
    job: null, // 아이는 아직 일이 없다
    alive: true,
    place: 'home',
    from: 'home',
    money: 0,
    goods: { grain: 0, wood: 0, food: 0 },
    progress: 0, // 만들다 만 것 (1000이면 1개)
    hunger: randInt(v, c.startHunger),
    fatigue: randInt(v, c.startFatigue),
    starving: 0,
    bedtime: c.childBedtime,
    wake: 0,
    workHours: randInt(v, c.workHours),
    thrift: Math.round(randInt(v, c.comfortMoney) / 10) * 10, // 타고난 씀씀이
    comfort: 0, // 지금 모으려는 돈. 꿈에 따라 늘어난다
    pantry: randInt(v, c.pantry),
    sociable: randInt(v, c.sociable),
    talent: { farmer: randInt(v, c.talent), woodcutter: randInt(v, c.talent), cook: randInt(v, c.talent) },
    workedToday: 0,
    ateToday: 0,
    sleptToday: 0,
    dayOff: false,
    retired: false,
    outing: false,
    jobSince: -99,
    jobDays: 0, // 지금 일을 이어 온 날
    master: null, // 명인이 된 직업
    nature: null,
    dream: null,
    dreamGoal: 0,
    dreamsDone: 0,
    dreamed: {}, // 꿈마다 이룬 횟수
    restedOn: 0,
    mulling: null, // { job, until } 전직을 고민하는 중
    broke: false,
    hungerNote: '',
    task: { kind: 'rest', why: '', doing: '' },
    diary: [], // 최근에 한 일
  };
  if (v.day - born >= c.adultAge * DAYS_PER_YEAR) r.bedtime = randInt(v, c.bedtime);
  r.wake = r.bedtime + c.sleepHours - HOURS_PER_DAY;
  giveNature(v, r);
  v.residents.push(r);
  return r;
}

// ---------- 태어나고 자란다 ----------

/** 마을에 아이가 많을수록 아기가 덜 생긴다. 한 해 확률을 하루 확률로 나눈다 */
function expectBaby(v, r) {
  const c = v.config;
  const age = ageOf(v, r);
  const father = spouseOf(v, r);
  if (r.sex !== 'f' || !father || father.home !== r.home || r.expecting !== null || age < c.birthAge[0] || age > c.birthAge[1]) return;
  if (childrenOf(v, r).some((o) => ageOf(v, o) < c.birthGap && o.alive)) return;
  if (housemates(v, r.home).reduce((sum, o) => sum + o.money, 0) < c.babyMoney) return;
  const waiting = alive(v).filter((o) => o.expecting !== null).length;
  const kids = alive(v).filter(isChild).length + waiting;
  if (waiting || alive(v).some((o) => o.parents.length && v.day - o.born < c.villageGap * DAYS_PER_YEAR)) return;
  const room = 1 - kids / c.enoughKids;
  if (room <= 0 || alive(v).length + waiting >= c.fullVillage || !chance(v, (c.birthYearly * room) / DAYS_PER_YEAR)) return;
  r.expecting = v.day + c.pregnancyDays;
  log(v, 'birth', `${josa(r.name, '과/와')} ${father.name} 부부에게 아기가 생겼습니다.`, r.id, father.id);
}

function giveBirth(v, mother) {
  const c = v.config;
  const father = v.residents[mother.spouse];
  mother.expecting = null;
  const baby = makeResident(v, { sex: randomSex(v), born: v.day, home: mother.home, parents: [mother.id, father.id] });
  for (const job of Object.keys(JOBS)) {
    const [lo, hi] = c.talent;
    const middle = Math.round((mother.talent[job] + father.talent[job]) / 2);
    baby.talent[job] = Math.max(lo, Math.min(hi, middle + randInt(v, [-c.talentDrift, c.talentDrift])));
  }
  greet(v, baby);
  const order = childrenOf(v, mother).length;
  log(v, 'birth', `${josa(mother.name, '과/와')} ${father.name}의 ${order === 1 ? '첫아이' : `${['', '', '둘', '셋', '넷', '다섯', '여섯', '일곱'][order] ?? order}째 아이`} ${josa(baby.name, '이/가')} 태어났습니다.`, baby.id, mother.id);
}

/** 어른이 되어 일을 고른다. 벌이가 크게 뒤지지 않으면 부모의 일을 잇는다 */
function growUp(v, r) {
  const c = v.config;
  const income = (job) => expectedIncome(v, r, job);
  const best = Object.keys(JOBS).reduce((a, b) => (income(b) > income(a) ? b : a));
  const teacher = r.parents.map((id) => v.residents[id]).find((p) => p.alive && income(p.job) > 0 && income(p.job) * c.followParent >= income(best));
  r.bedtime = randInt(v, c.bedtime);
  r.wake = r.bedtime + c.sleepHours - HOURS_PER_DAY;
  r.job = teacher?.job ?? best;
  r.jobSince = v.day;
  newDream(v, r);
  log(v, 'grown', `${c.adultAge}살이 된 ${josa(r.name, '이/가')} ${teacher ? `${kinWord(v, r, teacher)} ${josa(teacher.name, '을/를')} 따라 ` : ''}${josa(JOBS[r.job].name, '이/가')} 되었습니다.`, r.id, teacher?.id ?? null);
}

/** 골목에서 함께 노는 아이들은 하루에 한 번씩 정이 쌓인다 */
export function playTogether(v, kids) {
  kids.forEach((a, i) => kids.slice(i + 1).forEach((b) => {
    const bond = bondOf(v, a.id, b.id);
    if (bond.met === v.day) return;
    bond.met = v.day;
    shift(v, a, b, chance(v, 50) ? 1 : 0);
  }));
}

// ---------- 혼인 ----------

const weddingHours = (v) => v.wedding?.day === v.day && v.hour >= v.config.weddingHours[0] - 1 && v.hour < v.config.weddingHours[1];
/** 이 사람이 지금 혼례에 있어야 하는지 */
export const atWedding = (v, r) => weddingHours(v) && !isBaby(v, r) && !isIll(r);

function announce(v, pair, text) {
  const day = v.day + v.config.weddingNotice;
  if (v.feast?.day === day) return false; // 잔치와 겹치지 않게 다음 날 다시 생각한다
  v.wedding = { pair, day };
  log(v, 'wedding', text, pair[0], pair[1] ?? null);
  return true;
}

/** 아기를 가질 수 있는 나이의 부부인지 */
const youngWife = (v, r) => r.sex === 'f' && spouseOf(v, r) && ageOf(v, r) <= v.config.birthAge[1];

/** 마을에 혼인이 정해지지 않았을 때, 가까운 사이는 혼인을 약속하고 짝이 없는 사람은 이웃 마을에서 찾는다 */
function court(v) {
  const c = v.config;
  const singles = alive(v).filter((r) => isSingle(v, r));
  for (const a of singles) {
    for (const b of singles) {
      if (b.id <= a.id || !canMarry(v, a, b) || bondOf(v, a.id, b.id).score < c.courtAt || !chance(v, c.proposeChance)) continue;
      announce(v, [a.id, b.id], `${josa(a.name, '과/와')} ${josa(b.name, '이/가')} 혼인을 약속했습니다. 혼례는 ${c.weddingNotice}일 뒤 장터에서 올립니다.`);
      return;
    }
  }
  const room = alive(v).some((r) => youngWife(v, r)) ? c.outsideRoom : c.outsideRoomChildless;
  for (const a of singles) {
    const age = ageOf(v, a);
    const hopeless = age >= c.outsideAgeAnyway || !alive(v).some((b) => canMarry(v, a, b));
    if (age < c.outsideAge || !hopeless || alive(v).length >= room || !chance(v, c.outsideChance)) continue;
    announce(v, [a.id], `${josa(a.name, '이/가')} 이웃 마을 사람과 혼인하기로 했습니다. ${c.weddingNotice}일 뒤 마을로 옵니다.`);
    return;
  }
}

/** 앓는 동안에는 혼례를 올릴 수 없다 */
function putOff(v, sick) {
  v.wedding.day = Math.max(...sick.map((r) => r.ill.until)) + 1;
  while (v.feast?.day === v.wedding.day) v.wedding.day++;
  log(v, 'wedding', `${josa(sick[0].name, '이/가')} 앓아누워 혼례를 ${v.wedding.day - v.day}일 미뤘습니다.`, sick[0].id, v.wedding.pair.find((id) => id !== sick[0].id) ?? null);
}

function welcomeOutsider(v) {
  const c = v.config;
  const [id] = v.wedding.pair;
  const a = v.residents[id];
  const age = Math.max(c.marryAge[0], Math.min(c.birthAge[1] - 8, ageOf(v, a) + randInt(v, [-4, 4])));
  const b = makeResident(v, { sex: a.sex === 'f' ? 'm' : 'f', born: v.day - age * DAYS_PER_YEAR - randInt(v, [0, DAYS_PER_YEAR - 1]), home: a.home });
  b.job = Object.keys(JOBS).reduce((x, y) => (expectedIncome(v, b, y) > expectedIncome(v, b, x) ? y : x));
  b.jobSince = v.day;
  greet(v, b);
  newDream(v, b);
  bondOf(v, a.id, b.id).score = c.courtAt;
  v.wedding.pair.push(b.id);
  log(v, 'wedding', `${a.name}의 짝 ${josa(b.name, '이/가')} 이웃 마을에서 왔습니다. 오늘 장터에서 혼례를 올립니다.`, b.id, a.id);
}

/** 신혼집: 혼자 살던 집이 있으면 그리로, 아니면 빈집으로, 빈집도 없으면 식구가 적은 집으로 */
function newHome(v, a, b) {
  const own = (r) => housemates(v, r.home).every((o) => o === a || o === b || isChild(o));
  if (own(a)) return a.home;
  if (own(b)) return b.home;
  for (let i = 0; i < v.config.homes; i++) if (!housemates(v, i).length) return i;
  return housemates(v, a.home).length <= housemates(v, b.home).length ? a.home : b.home;
}

function move(v, r, home) {
  if (r.home === home) return;
  r.home = home;
  if (r.place === 'home') r.task = { kind: 'rest', why: '', doing: '' }; // 이사하느라 잠에서 깬다
}

/** 혼례가 끝나는 시각에 부부가 된다 */
export function watchWedding(v) {
  if (v.wedding?.day !== v.day || v.hour !== v.config.weddingHours[1]) return;
  const [a, b] = v.wedding.pair.map((id) => v.residents[id]);
  v.wedding = null;
  const home = newHome(v, a, b);
  const moved = home !== a.home || home !== b.home;
  const left = [a.home, b.home];
  for (const r of [a, b]) {
    for (const o of housemates(v, r.home)) if (isChild(o) && o.parents.includes(r.id)) move(v, o, home);
    move(v, r, home);
  }
  for (const old of left) adopt(v, old); // 거두어 기르던 아이가 빈집에 홀로 남지 않게
  a.spouse = b.id;
  b.spouse = a.id;
  makeKin(v, a, b);
  record(v, 'wedding', a.id, { other: b.id, outsider: b.joined === v.day });
  v.debts = v.debts.filter((d) => !([a.id, b.id].includes(d.from) && [a.id, b.id].includes(d.to)));
  log(v, 'wedding', `${josa(a.name, '과/와')} ${josa(b.name, '이/가')} 혼례를 올리고 부부가 되었습니다.${moved ? ' 이제 한집에 삽니다.' : ''}`, a.id, b.id);
}

// ---------- 늙고 떠난다 ----------

function healthOf(v, r) {
  const c = v.config;
  const past = ageOf(v, r) - c.elderAge;
  if (r.ill) {
    if (v.day < r.ill.until) return;
    const { plague, herb } = r.ill;
    r.ill = null;
    // 돌림병도 예순이 넘은 사람에게만 목숨이 걸린 병이다. 약초를 먹으면 반드시 낫는다
    if (past >= 0 && !herb && chance(v, c.illDeathBase + c.illDeathPerYear * past)) die(v, r, plague ? 'plague' : 'age');
    else log(v, 'ill', `앓던 ${josa(r.name, '이/가')} 자리를 털고 일어났습니다.`, r.id);
    return;
  }
  if (past < 0 || v.wedding?.pair.includes(r.id) || !chance(v, (c.illBase + c.illPerYear * past) / DAYS_PER_YEAR)) return;
  r.ill = { until: v.day + randInt(v, c.illDays) };
  log(v, 'ill', `${ageOf(v, r)}살 ${josa(r.name, '이/가')} 앓아누웠습니다.`, r.id);
}

/** 떠난 사람의 돈과 물건을 잇는 사람들: 배우자와 자식, 없으면 가까운 가족, 그도 없으면 가장 가깝던 이웃 */
function heirsOf(v, r) {
  const spouse = spouseOf(v, r);
  const near = [...(spouse ? [spouse] : []), ...childrenOf(v, r).filter((o) => o.alive)];
  if (near.length) return near;
  const kin = alive(v).filter((o) => o !== r && kinship(v, r, o));
  if (kin.length) return kin;
  const friend = most(alive(v).filter((o) => o !== r), (o) => bondOf(v, r.id, o.id).score);
  return friend ? [friend] : [];
}

export function die(v, r, cause) {
  const age = ageOf(v, r);
  const heirs = heirsOf(v, r);
  const { money } = r;
  const spare = money % Math.max(1, heirs.length);
  heirs.forEach((o, i) => (o.money += Math.floor(money / heirs.length) + (i < spare ? 1 : 0)));
  if (!heirs.length) v.market.money += money; // 아무도 남지 않았을 때만 시장 금고로 간다
  for (const good of Object.keys(r.goods)) {
    if (heirs.length) heirs[0].goods[good] += r.goods[good];
    r.goods[good] = 0;
  }
  if (heirs.length) {
    // 같은 물건이 여럿이면 하나만, 간직할 수 있는 만큼만 물려받는다
    const own = heirs[0].keepsakes;
    for (const k of r.keepsakes) if (own.length < v.config.keepsakeLimit && !own.some((o) => o.name === k.name)) own.push(k);
  }
  const t = trouble(v);
  if (t && (cause === 'plague' || (cause === 'hunger' && t.kind === 'famine'))) t.dead++;
  const how = cause === 'hunger' ? '굶주림 끝에' : cause === 'plague' ? `돌림병을 앓다 ${age}살에` : `${age}살에`;
  const names = heirs.slice(0, 2).map((o) => `${kinWord(v, r, o) ?? '가깝던 이웃'} ${o.name}`).join(', ');
  const left = money === 0 ? '' : ` 남긴 ${money}냥은 ${heirs.length ? `${names}${heirs.length > 2 ? ` 등 ${heirs.length}명이` : josa(heirs.at(-1).name, '이/가').slice(heirs.at(-1).name.length)} 물려받았습니다.` : '시장 금고로 갔습니다.'}`;
  log(v, 'death', `${josa(r.name, '이/가')} ${how} 세상을 떠났습니다.${left}`, r.id, heirs[0]?.id ?? null);
  for (const o of alive(v)) {
    const kin = o !== r && kinWord(v, o, r);
    if (kin) o.grief = { who: `${kin} ${r.name}`, until: v.day + v.config.griefDays };
  }

  Object.assign(r, { alive: false, died: v.day, cause, estate: money, money: 0, ill: null, expecting: null, mulling: null, diary: [], keepsakes: [] });
  r.task = { kind: 'dead', why: cause === 'hunger' ? '사흘 넘게 굶주리다 세상을 떠났습니다' : `${cause === 'plague' ? '돌림병을 앓다 ' : ''}${age}살에 세상을 떠났습니다`, doing: '' };
  v.debts = v.debts.filter((d) => d.from !== r.id && d.to !== r.id);
  if (v.feast?.host === r.id) v.feast = null;
  if (v.wedding?.pair.includes(r.id)) v.wedding = null;
  for (const o of v.residents) dropBond(v, r.id, o.id);
  adopt(v, r.home);
}

/** 어른 없이 남은 아이들을 가장 가까운 어른이 거둔다 */
function adopt(v, home) {
  const kids = housemates(v, home);
  if (!kids.length || kids.some((o) => !isChild(o))) return;
  const adults = alive(v).filter((o) => !isChild(o));
  for (const kid of kids) {
    const kind = (o) => (kinship(v, kid, o) ? 2000 : related(v, kid, o) ? 1000 : 0) + bondOf(v, kid.id, o.id).score - housemates(v, o.home).length * 5;
    const keeper = most(adults, kind);
    if (!keeper) return;
    move(v, kid, keeper.home);
    log(v, 'family', `혼자 남은 ${josa(kid.name, '을/를')} ${kinWord(v, kid, keeper) ?? (related(v, kid, keeper) ? '친척' : '이웃')} ${josa(keeper.name, '이/가')} 데려가 돌보기로 했습니다.`, keeper.id, kid.id);
  }
}

/** 살림이 빠듯한 사람을 넉넉한 가족이 돕는다 */
function support(v) {
  const c = v.config;
  for (const r of alive(v)) {
    if (isChild(r) || r.money >= c.supportBelow) continue;
    const giver = most(alive(v).filter((o) => o !== r && o.money >= c.supportMoney && v.feast?.host !== o.id && kinship(v, r, o)), (o) => o.money);
    if (!giver) continue;
    giver.money -= c.supportGift;
    r.money += c.supportGift;
    // 한집 식구끼리 나누는 것은 늘 있는 일이라 소식이 되지 않는다
    if (giver.home === r.home || v.day - r.helped < c.supportNews) continue;
    r.helped = v.day;
    log(v, 'family', `${josa(giver.name, '이/가')} 살림이 빠듯한 ${kinWord(v, giver, r)} ${r.name}에게 ${c.supportGift}냥을 ${['parent', 'grandparent'].includes(kinship(v, giver, r)) ? '드렸습니다' : '주었습니다'}.`, giver.id, r.id);
  }
}

/** 음식도 돈도 떨어진 집을 넉넉한 이웃이 돕는다. 앙숙은 모른 척한다 */
function aid(v) {
  const c = v.config;
  const seen = new Set();
  for (const r of alive(v)) {
    if (isChild(r) || seen.has(r.home)) continue;
    seen.add(r.home);
    const family = housemates(v, r.home);
    if (homeFood(v, r) > 0 || family.some((o) => !isChild(o) && o.money >= buyPrice(v, 'food') * 2)) continue;
    const gift = c.supportGift + c.aidPerChild * family.filter(isChild).length;
    const giver = most(alive(v).filter((o) => o.home !== r.home && o.money >= c.aidMoney && v.feast?.host !== o.id && bondOf(v, r.id, o.id).stage !== 'foe'), (o) => o.money);
    if (!giver) continue;
    giver.money -= gift;
    r.money += gift;
    shift(v, giver, r, c.aidWarmth);
    log(v, 'friend', `${josa(giver.name, '이/가')} 형편이 어려운 이웃 ${r.name}네에 ${gift}냥을 보탰습니다.`, giver.id, r.id);
  }
}

/** 아침마다 가족에게 생기는 일 */
export function familyMorning(v) {
  const c = v.config;
  for (const r of alive(v)) healthOf(v, r);
  for (const r of alive(v)) {
    if (r.expecting !== null && v.day >= r.expecting) giveBirth(v, r);
    else expectBaby(v, r);
    if (isChild(r) && v.day - r.born >= c.adultAge * DAYS_PER_YEAR) growUp(v, r);
    if (r.grief && v.day >= r.grief.until) r.grief = null;
  }
  support(v);
  aid(v);
  const sickOnes = v.wedding?.day === v.day ? v.wedding.pair.map((id) => v.residents[id]).filter((r) => r.ill) : [];
  if (sickOnes.length) putOff(v, sickOnes);
  else if (!v.wedding) court(v);
  else if (v.wedding.day === v.day && v.wedding.pair.length === 1) welcomeOutsider(v);
}
