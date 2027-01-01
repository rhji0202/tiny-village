// 밖에서 닥쳐오는 일: 흉년, 돌림병, 떠돌이 상인. 그리고 마을이 회복하는 과정.
// 상인은 빈 지갑으로 와서, 번 돈을 모두 마을에 쓰고 떠난다. 그래서 마을의 돈은 1냥도 늘거나 줄지 않는다.
import { bondOf, canMarry, childrenOf, friendsOf, homeFood, housemates, isBaby, isChild, kinship, kinWord, porridgeAt, spouseOf } from './bonds.js';
import { buyOne, buyPrice, priceAt, sellOne, sellPrice } from './market.js';
import { chance, randInt, shuffled } from './rng.js';
import { log, shift } from './story.js';
import { GOODS, josa } from './words.js';

const alive = (v) => v.residents.filter((r) => r.alive);
const most = (list, score) => list.reduce((a, b) => (a && score(a) >= score(b) ? a : b), null);

// ---------- 지금 겪는 일 ----------

/** 지금 겪고 있는 어려움. 마을이 회복할 때까지 이어진다 */
export const trouble = (v) => (v.trials.at(-1)?.recovered === null ? v.trials.at(-1) : null);
/** 이삭이 여물지 않는 동안 */
export const inFamine = (v) => {
  const t = trouble(v);
  return t?.kind === 'famine' && v.day >= t.start && v.day < t.until;
};
/** 흉년이 들어 회복할 때까지. 이동안 먹을 것이 모자란 집은 죽 쑬 곡식을 팔지 않는다 */
export const hardTimes = (v) => trouble(v)?.kind === 'famine' && v.day >= trouble(v).start;
export const inPlague = (v) => trouble(v)?.kind === 'plague';
/** 밭에서 거두는 양 (%) */
export const harvest = (v) => (inFamine(v) ? v.config.famineHarvest : 100);

/** 앞날은 마을의 난수와 따로 뽑는다. 첫 사건이 오기 전까지의 역사는 사건이 없을 때와 같다 */
export function foretell(v) {
  const c = v.config;
  const next = { rng: v.rng ^ 0x5bd1e995, keepsake: null, trader: 0, famine: 0, plague: 0 };
  const [first, second] = shuffled(next, ['famine', 'plague']);
  next.trader = randInt(next, c.firstTrader);
  next[first] = randInt(next, c.firstTrouble);
  next[second] = randInt(next, c.secondTrouble);
  return next;
}

/** 아침마다: 새로운 일이 닥치고, 닥친 일이 지나간다 */
export function eventsMorning(v) {
  const t = trouble(v);
  if (t?.kind !== 'famine') fillBarn(v);
  if (t?.kind === 'famine') famineMorning(v, t);
  else if (t) plagueMorning(v, t);
  else if (v.day >= v.next.famine) famineComes(v);
  else if (v.day >= v.next.plague) plagueComes(v);
  // 잔치나 혼례와 겹치면 하루 늦게 온다
  const busy = [v.feast?.day, v.wedding?.day].some((day) => day === v.day || day === v.day + 1);
  if (!v.trader && v.day >= v.next.trader && !busy && alive(v).length) traderComes(v);
}

const newTrial = (v, kind, start, until) => {
  const t = { kind, from: v.day, start, until, recovered: null, folk: alive(v).length, peak: 0, sick: [], helped: [], dead: 0 }; // helped: 곳간의 곡식을 얻은 집, 또는 '도운 사람:앓는 집'
  v.trials.push(t);
  return t;
};

// ---------- 흉년 ----------

function famineComes(v) {
  const c = v.config;
  const start = v.day + c.famineNotice;
  newTrial(v, 'famine', start, start + randInt(v, c.famineDays));
  log(v, 'famine', `밭의 이삭이 누렇게 시들고 있습니다. ${c.famineNotice}일 뒤부터 흉년이 들 것 같습니다.`);
}

function famineMorning(v, t) {
  const c = v.config;
  if (v.day === t.start) log(v, 'famine', `흉년이 들었습니다. 밭에서 거두는 곡식이 평소의 ${c.famineHarvest}%로 줄었습니다.`);
  else if (v.day === t.until) log(v, 'famine', `${t.until - t.start}일 만에 밭의 이삭이 다시 여물기 시작했습니다.`);
  if (v.day < t.until || ['grain', 'food'].some((good) => sellPrice(v, good) > c.goods[good].base * c.recoveredPrice)) return;
  t.recovered = v.day;
  v.next.famine = v.day + randInt(v, c.troubleGap);
  log(v, 'famine', `곡식값이 ${sellPrice(v, 'grain')}냥으로 내려왔습니다. ${t.dead ? `${t.dead}명이 굶어 죽었지만 마을은` : '마을은 굶어 죽은 사람 없이'} 흉년을 이겨 냈습니다.`);
}

/** 평소에 농부들이 한 줌씩 보태 흉년에 대비한다 */
function fillBarn(v) {
  const c = v.config;
  for (const r of alive(v)) {
    if (r.job !== 'farmer' || r.goods.grain < c.barnFrom || v.barn >= c.barn.cap) continue;
    r.goods.grain--;
    v.barn++;
  }
}

/** 흉년에 먹을 것도 돈도 떨어진 집은 곳간에서 죽 쑬 곡식을 얻는다 */
export function openBarn(v) {
  const c = v.config;
  const t = trouble(v);
  if (!hardTimes(v)) return;
  const seen = new Set();
  for (const r of alive(v)) {
    if (isChild(r) || seen.has(r.home) || v.barn < c.porridgeGrain) continue;
    seen.add(r.home);
    const family = housemates(v, r.home);
    const canPay = v.market.stock.food > 0 && family.some((o) => !isChild(o) && o.money >= buyPrice(v, 'food') * c.barnMoney);
    if (canPay || homeFood(v, r) + porridgeAt(v, r.home) >= family.length) continue;
    const grain = Math.min(family.length, Math.floor(v.barn / c.porridgeGrain)) * c.porridgeGrain;
    v.barn -= grain;
    r.goods.grain += grain;
    if (!t.helped.length) log(v, 'famine', `마을 곳간을 열었습니다. ${r.name}네가 죽 쑬 곡식 ${grain}개를 얻었습니다.`, r.id);
    if (!t.helped.includes(r.home)) t.helped.push(r.home);
    if (v.barn < c.porridgeGrain) log(v, 'famine', '마을 곳간이 바닥났습니다.');
  }
}

// ---------- 돌림병 ----------

function fallIll(v, r, t) {
  r.ill = { from: v.day, until: v.day + randInt(v, v.config.plagueIllDays), plague: true, herb: false };
  t.sick.push(r.id);
}

function plagueComes(v) {
  const t = newTrial(v, 'plague', v.day, null);
  const first = [];
  for (const r of shuffled(v, alive(v).filter((o) => !isChild(o) && !o.ill))) {
    if (first.length < v.config.plagueFirst && first.every((o) => o.home !== r.home)) first.push(r);
  }
  for (const r of first) fallIll(v, r, t);
  const [a, b] = first;
  if (a) log(v, 'plague', `마을에 돌림병이 돌기 시작했습니다. ${b ? `${josa(a.name, '과/와')} ${josa(b.name, '이/가')}` : josa(a.name, '이/가')} 앓아누웠습니다.`, a.id, b?.id ?? null);
}

/** 앓아눕기 전날부터 만난 사람에게 옮았는지. 드러나기까지 이틀이 걸리기도 한다 */
const caughtFrom = (v, r, o) => bondOf(v, r.id, o.id).met >= o.ill.from - 1 && v.day - o.ill.from <= 2;

/** 한집에 살거나 앓아눕기 직전에 만난 사람에게서 옮는다. 한 번 앓은 사람은 이번 돌림병에는 다시 걸리지 않는다 */
function plagueMorning(v, t) {
  const c = v.config;
  const carriers = alive(v).filter((r) => r.ill?.plague);
  for (const r of alive(v)) {
    if (r.ill || t.sick.includes(r.id)) continue;
    const near = carriers.filter((o) => o.home === r.home).length;
    const met = carriers.filter((o) => o.home !== r.home && caughtFrom(v, r, o)).length;
    const safe = (1 - c.plagueAtHome / 100) ** near * (1 - c.plagueByTalk / 100) ** met * (1 - c.plagueByAir / 100) ** carriers.length;
    if (!carriers.length || !chance(v, (1 - safe) * 100)) continue;
    const source = carriers.find((o) => o.home === r.home) ?? carriers.find((o) => caughtFrom(v, r, o));
    fallIll(v, r, t);
    const who = source && kinWord(v, r, source);
    log(v, 'plague', `${josa(r.name, '이/가')} ${source ? `${who ? `${who} ` : ''}${source.name}에게서 ` : ''}돌림병이 옮아 앓아누웠습니다.`, r.id, source?.id ?? null);
  }
}

/** 앓던 사람이 모두 일어나면 돌림병이 물러간다 */
export function plagueOver(v) {
  const t = trouble(v);
  if (t?.kind !== 'plague' || alive(v).some((r) => r.ill?.plague)) return;
  t.until = t.recovered = v.day;
  v.next.plague = v.day + randInt(v, v.config.troubleGap);
  const spread = t.sick.length > v.config.plagueFirst;
  log(v, 'plague', `돌림병이 물러갔습니다. ${spread ? `${t.sick.length}명이 앓았고, ` : t.dead ? '더 번지지는 않았지만 ' : '다행히 더 번지지 않았고, '}${t.dead ? `${t.dead}명이 세상을 떠났습니다.` : '모두 자리를 털고 일어났습니다.'}`);
}

/** 어른이 모두 앓아누운 집에는 이웃이 음식을 가져다준다. 이때 앙숙이 찾아와 화해하기도 한다 */
export function nurse(v) {
  const c = v.config;
  const seen = new Set();
  for (const r of alive(v)) {
    if (isChild(r) || !r.ill?.plague || seen.has(r.home)) continue;
    seen.add(r.home);
    const family = housemates(v, r.home);
    if (family.some((o) => !isChild(o) && !o.ill) || homeFood(v, r) >= family.length) continue;
    const able = alive(v).filter((o) => o.home !== r.home && !isChild(o) && !o.ill && o.goods.food >= c.shareFrom);
    const foe = able.find((o) => bondOf(v, o.id, r.id).stage === 'foe');
    const sorry = foe && chance(v, c.nurseFoe);
    const giver = sorry ? foe : most(able.filter((o) => bondOf(v, o.id, r.id).stage !== 'foe'), (o) => bondOf(v, o.id, r.id).score);
    if (!giver) continue;
    const meals = Math.min(family.length, giver.goods.food - c.shareFrom + 1);
    giver.goods.food -= meals;
    r.goods.food += meals;
    if (sorry) {
      Object.assign(bondOf(v, giver.id, r.id), { score: c.makeupScore, stage: 'plain', since: v.day, madeUp: v.day });
      log(v, 'friend', `앙숙이던 ${josa(giver.name, '이/가')} 앓아누운 ${r.name}의 집에 음식 ${meals}개를 들고 찾아왔습니다. 둘은 화해했습니다.`, giver.id, r.id);
    } else {
      const key = `${giver.id}:${r.home}`; // 날마다 가져다주어도 소식은 한 번만 전한다
      const { helped } = trouble(v);
      if (!helped.includes(key)) {
        helped.push(key);
        log(v, 'friend', `${josa(giver.name, '이/가')} 앓아누운 ${r.name}의 집에 음식 ${meals}개를 가져다주었습니다.`, giver.id, r.id);
      }
      shift(v, giver, r, c.shareWarmth);
    }
  }
}

// ---------- 떠돌이 상인 ----------

/** 상인이 떠나기 전에 시장에서 사 갈 물건값. 그만큼만 팔아야 번 돈을 마을에 다 쓸 수 있다 */
function budget(v, except) {
  const c = v.config;
  let sum = 0;
  for (const good of Object.keys(GOODS)) {
    if (good === except) continue;
    for (let s = v.market.stock[good] - 1; s >= c.goods[good].target * c.traderLeaves; s--) sum += priceAt(c, good, s);
  }
  return sum;
}

function traderComes(v) {
  const c = v.config;
  const fill = (good) => v.market.stock[good] / c.goods[good].target;
  const scarce = Object.keys(GOODS).reduce((a, b) => (fill(b) < fill(a) ? b : a));
  const wares = c.keepsakes.filter((name) => name !== v.next.keepsake); // 지난번과 다른 것을 가져온다
  const keepsake = wares[randInt(v, [0, wares.length - 1])];
  v.next.keepsake = keepsake;
  const t = {
    from: v.day,
    until: v.day + c.traderStays,
    money: 0,
    goods: { grain: 0, wood: 0, food: 0 },
    keepsake,
    price: randInt(v, c.keepsakePrice),
    left: c.keepsakeCount, // 남은 물건
    seen: [], // 구경한 사람
  };
  v.trader = t;
  // 모자란 물건을 시장에 풀고, 그 값으로 살 물건이 있을 만큼만 판다
  let sold = 0;
  const limit = budget(v, scarce);
  if (fill(scarce) < c.traderSells) {
    t.goods[scarce] = c.traderCart;
    while (t.goods[scarce] && fill(scarce) < 1 && t.money + sellPrice(v, scarce) <= limit && sellOne(v, t, scarce)) sold++;
    t.goods[scarce] = 0;
  }
  const brought = [sold && `${GOODS[scarce]} ${sold}개를 시장에 풀고`, `${josa(t.keepsake, '을/를')} 펼쳐 놓았습니다.`].filter(Boolean).join(' ');
  log(v, 'trader', `떠돌이 상인이 왔습니다. ${brought}${inPlague(v) ? ' 돌림병에 듣는 약초도 있습니다.' : ''}`);
}

const openHours = (v) => v.hour > v.config.newsHour && v.hour < v.config.traderCloses;
/** 돌림병이 돌면 수다스러운 사람만 장터에 놀러 나온다 */
export const wary = (v, r) => inPlague(v) && r.nature !== 'chatty';
/** 약초를 구해다 줄 만큼 가까운, 앓는 사람. 한집 식구가 먼저다 */
function patientOf(v, r) {
  if (!inPlague(v)) return null;
  return alive(v).filter((o) => o !== r && o.ill?.plague && !o.ill.herb && o.ill.until > v.day + 1)
    .filter((o) => o.home === r.home || kinship(v, r, o) || friendsOf(v, r).includes(o))
    .sort((a, b) => (b.home === r.home) - (a.home === r.home) || b.born - a.born).at(0);
}
/** 아직 상인을 구경하지 못한 사람인지 */
export const curious = (v, r) => v.trader !== null && openHours(v) && !r.ill && !(wary(v, r) && !patientOf(v, r)) && !isBaby(v, r) && !v.trader.seen.includes(r.id) && r.hunger < v.config.hungerNoOuting;

/** 선물할 사람: 마음에 둔 사람, 배우자, 아이, 단짝 차례로 가운데 하나. 없으면 제가 갖는다 */
function giftFor(v, r) {
  const loves = alive(v).filter((o) => canMarry(v, r, o) && bondOf(v, r.id, o.id).score >= v.config.courtHint);
  const spouse = spouseOf(v, r);
  const near = [most(loves, (o) => bondOf(v, r.id, o.id).score), spouse, ...childrenOf(v, r).filter((o) => o.alive && !isBaby(v, o)), most(friendsOf(v, r), (o) => bondOf(v, r.id, o.id).score)];
  const free = near.filter((o) => o && o.keepsakes.length < v.config.keepsakeLimit && !o.keepsakes.some((k) => k.name === v.trader.keepsake));
  return free.length ? free[randInt(v, [0, Math.min(free.length, 3) - 1])] : r;
}

/** 상인 앞에 선 사람이 물건을 산다. 앓는 사람이 가까이 있으면 약초가 먼저다 */
export function browse(v, r) {
  const c = v.config;
  const t = v.trader;
  if (!t || t.seen.includes(r.id)) return;
  t.seen.push(r.id);
  if (isChild(r)) return;
  const pay = (price) => {
    r.money -= price;
    t.money += price;
  };
  const patient = patientOf(v, r);
  if (patient && r.money >= c.herbPrice + buyPrice(v, 'food')) {
    pay(c.herbPrice);
    Object.assign(patient.ill, { until: v.day + 1, herb: true });
    log(v, 'trader', `${josa(r.name, '이/가')} 상인의 약초를 ${c.herbPrice}냥에 사서 앓는 ${kinWord(v, r, patient) ?? '친구'} ${patient.name}에게 달여 주었습니다.`, r.id, patient.id);
    shift(v, r, patient, c.giftWarmth);
    return;
  }
  const spoiled = r.keepsakes.length >= c.keepsakeLimit || r.keepsakes.some((k) => k.name === t.keepsake);
  const saving = ['rich', 'feast'].includes(r.dream) && r.money < r.dreamGoal; // 꿈을 이루려 돈을 모으는 사람은 아낀다
  if (trouble(v) || spoiled || saving || !t.left || r.money < t.price + c.keepsakeSpare || !chance(v, c.keepsakeChance)) return;
  pay(t.price);
  t.left--;
  const to = giftFor(v, r);
  to.keepsakes.push({ name: t.keepsake, from: r.id, day: v.day });
  log(v, 'trader', to === r
    ? `${josa(r.name, '이/가')} 상인에게서 ${josa(t.keepsake, '을/를')} ${t.price}냥에 샀습니다.`
    : `${josa(r.name, '이/가')} 상인에게서 산 ${josa(t.keepsake, '을/를')} ${kinWord(v, r, to) ? `${kinWord(v, r, to)} ` : ''}${to.name}에게 선물했습니다.`, r.id, to === r ? null : to.id);
  if (to !== r) shift(v, r, to, c.giftWarmth);
}

/** 떠나는 시각에 번 돈을 모두 쓴다. 남은 잔돈은 짐을 날라 준 가장 가난한 어른의 품삯이 된다 */
export function watchTrader(v) {
  const c = v.config;
  const t = v.trader;
  if (!t || v.day < t.until || v.hour < c.traderCloses) return;
  const fill = (good) => v.market.stock[good] / c.goods[good].target;
  const bought = {};
  for (;;) {
    const good = Object.keys(GOODS).filter((g) => fill(g) > c.traderLeaves && t.money >= buyPrice(v, g)).reduce((a, b) => (a && fill(a) >= fill(b) ? a : b), null);
    if (!good || !buyOne(v, t, good)) break;
    bought[good] = (bought[good] ?? 0) + 1;
  }
  const porter = most(alive(v).filter((r) => !isChild(r) && !r.ill), (r) => -r.money);
  const tip = t.money;
  if (porter) porter.money += tip;
  else v.market.money += tip;
  const load = Object.entries(bought).map(([good, n]) => `${GOODS[good]} ${n}개`).join(', ');
  log(v, 'trader', `떠돌이 상인이 ${load ? `번 돈으로 ${josa(load, '을/를')} 사 싣고 ` : ''}떠났습니다.${porter && tip ? ` 짐을 나른 ${josa(porter.name, '은/는')} 품삯 ${tip}냥을 받았습니다.` : ''}`, porter && tip ? porter.id : null);
  v.trader = null;
  v.next.trader = v.day + randInt(v, c.traderGap);
}

/** 매시간: 가장 비쌌던 곡식값을 적어 둔다 */
export function watchTrouble(v) {
  const t = trouble(v);
  if (t) t.peak = Math.max(t.peak, sellPrice(v, 'grain'));
}
