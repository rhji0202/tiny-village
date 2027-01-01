// 주민의 결정. 상태를 읽어서 "다음 1시간에 할 일"과 그 이유를 돌려준다.
// 상태를 바꾸지 않으며, 이유(why)가 없는 결정은 만들 수 없다.
import { GOODS, JOBS, josa } from './words.js';
import { HOURS_PER_DAY } from './config.js';
import { buyPrice, canBuy, sellPrice } from './market.js';
import { ageOf, childrenOf, homeFood, homeGrain, housemates, isBaby, isChild, isElder, porridgeAt } from './bonds.js';
import { atFeast, avoidsFeast, canFeast } from './story.js';
import { curious, hardTimes, harvest, inFamine, wary } from './events.js';
import { atWedding } from './family.js';

const PLACE = { home: '집에', market: '시장에', field: '밭에', forest: '숲에', kitchen: '부엌에', yard: '골목에' };

const task = (kind, why, doing) => ({ kind, why, doing });
function at(r, place, why, then) {
  if (r.place === place) return then;
  return { kind: 'walk', to: place, why, doing: `${PLACE[place]} 가는 중` };
}

export const isNight = (r, hour) => hour >= r.bedtime || hour < r.wake;

export const isPoor = (v, r) => r.money < v.config.poorMoney;
/** 집에 두고 싶은 끼니. 함께 사는 식구가 많으면 그만큼 더 둔다 */
export function mealsToKeep(v, r) {
  const c = v.config;
  const poor = isPoor(v, r);
  const more = housemates(v, r.home).reduce((sum, o) => (o === r ? sum : sum + (isChild(o) || poor ? c.childMeals : c.mateMeals)), 0);
  return (poor ? Math.min(r.pantry, c.poorPantry) : r.pantry) + more;
}

/** 요리사가 남겨 둘 재료. 빠듯하면 짝이 맞는 만큼만 남기고 나머지는 팔아 밑천으로 쓴다 */
function inputsToKeep(v, r, good) {
  if (!isPoor(v, r)) return r.goods[good];
  const { recipe } = v.config;
  const pairs = Math.min(Math.floor(r.goods.grain / recipe.grain), Math.floor(r.goods.wood / recipe.wood));
  return recipe[good] * (pairs + 1);
}

/** 지금 팔고 싶은 물건과 개수 */
export function wantsToSell(v, r) {
  const c = v.config;
  const made = JOBS[r.job].makes;
  const out = [];
  // 흉년에 먹을 것이 모자란 집은 죽 쑬 곡식을 남긴다
  const family = housemates(v, r.home).length;
  const porridgeStock = hardTimes(v) && homeFood(v, r) < family ? c.porridgeGrain * family : 0;
  for (const good of Object.keys(GOODS)) {
    const inputs = r.job === 'cook' && good !== 'food';
    const keep = good === 'food' ? Math.max(0, mealsToKeep(v, r) - (homeFood(v, r) - r.goods.food)) : Math.max(inputs ? inputsToKeep(v, r, good) : 0, good === 'grain' ? porridgeStock : 0);
    const spare = r.goods[good] - keep;
    if (spare <= 0 || v.market.stock[good] >= c.goods[good].cap) continue;
    const cheap = sellPrice(v, good) < c.goods[good].base * c.holdBelow;
    const holding = cheap && good === made && r.money >= c.holdMoney;
    if (!holding) out.push([good, spare]);
  }
  return out;
}

/** 음식은 못 사도 죽 쑬 곡식은 살 수 있을 때 */
export function wantsGrain(v, r) {
  const need = v.config.porridgeGrain - homeGrain(v, r.home); // 한 그릇에 모자란 만큼
  return need > 0 && homeFood(v, r) === 0 && !canBuy(v, r, 'food') && v.market.stock.grain >= need && r.money >= need * (buyPrice(v, 'grain') + 1);
}

/** 요리 한 번에 남는 돈. 음식값에서 재료값을 뺀다 */
export function cookingGain(v) {
  const { recipe } = v.config;
  const cost = recipe.grain * buyPrice(v, 'grain') + recipe.wood * buyPrice(v, 'wood');
  return recipe.food * sellPrice(v, 'food') - cost;
}

const hasInputs = (v, r) => r.goods.grain >= v.config.recipe.grain && r.goods.wood >= v.config.recipe.wood;

function shortInput(v, r) {
  return ['grain', 'wood'].find((g) => r.goods[g] < v.config.recipe[g]);
}

/** 재료를 사러 갈 만한지. 안 되면 그 까닭을 돌려준다. */
export function inputPlan(v, r) {
  const { recipe } = v.config;
  if (v.feast?.host === r.id && v.feast.day === v.day) return { ok: false, why: '오늘 잔치에 쓸 돈을 아끼려고' };
  let cost = 0;
  for (const g of ['grain', 'wood']) {
    const need = Math.max(0, recipe[g] - r.goods[g]);
    if (v.market.stock[g] < need) return { ok: false, why: `시장에 ${josa(GOODS[g], '이/가')} 동나 요리를 못 해서` };
    cost += need * buyPrice(v, g);
  }
  if (r.money < cost) return { ok: false, why: '재료 살 돈이 모자라서' };
  const gain = cookingGain(v);
  if (homeFood(v, r) >= v.config.mealsPerDay && gain < v.config.cookMinGain) return { ok: false, why: gain > 0 ? '재료값을 빼면 남는 게 너무 적어서' : '재료값이 비싸 요리해도 남는 게 없어서' };
  return { ok: true };
}

const sleepOrGoHome = (r, why) => at(r, 'home', why, task('sleep', why, '자는 중'));
const shop = (r, why) => at(r, 'market', why, task('trade', why, '장을 보는 중'));
const sell = (r, why) => at(r, 'market', why, task('trade', why, '시장에서 흥정하는 중'));

export const hoursToWork = (v, r) => r.workHours + (isPoor(v, r) ? v.config.poorExtraHours : 0) - (isElder(v, r) ? v.config.elderHoursLess : 0) + (r.job === 'farmer' && inFamine(v) ? v.config.famineExtraHours : 0);
/** 쉬기로 한 날이라도 돈이 꽤 줄면 다시 일한다 */
export const isResting = (v, r) => r.dayOff && r.money >= r.comfort * v.config.restUntil;

const sleepWhy = (r, hour) => (hour >= r.bedtime || hour < 4 ? '밤이 깊어서' : isNight(r, hour) ? '아직 이른 새벽이라' : '아직 피곤이 덜 풀려서');

/** plates: 이번 시간에 같은 집 식구가 먹기로 한 그릇 수 */
export function decide(v, r, plates = { food: 0, porridge: 0 }) {
  const c = v.config;
  const { hour } = v;
  const night = isNight(r, hour);
  const foodPrice = buyPrice(v, 'food');
  const inStock = v.market.stock.food > 0;
  const canShop = r.money >= foodPrice && inStock;
  const food = homeFood(v, r) - plates.food;
  const porridge = food === 0 && porridgeAt(v, r.home) > plates.porridge;
  const boil = () => at(r, 'home', '집에 음식이 없어서', { ...task('eat', '집에 음식이 없어서', '곡식으로 죽을 쑤어 먹는 중'), porridge: true });
  const child = isChild(r);
  // 오늘 이미 먹은 어른은 아직 못 먹은 아이의 몫을 남겨 둔다
  const spared = child || r.ateToday === 0 ? 0 : housemates(v, r.home).filter((o) => isChild(o) && o.ateToday === 0).length;
  const canEat = food > spared;

  // 자던 사람은 충분히 쉬거나 몹시 배고플 때까지 잔다
  if (r.task.kind === 'sleep') {
    const hungryWake = r.hunger >= c.hungerCritical && (canEat || porridge || (canShop && !child)) && r.fatigue < c.fatigueHungryWake;
    const rested = !night && r.fatigue <= c.fatigueRested;
    if (!rested && !hungryWake) return task('sleep', sleepWhy(r, hour), '자는 중');
  }

  // 몹시 배고프면 무엇보다 먼저 먹을 길을 찾는다
  if (r.hunger >= c.hungerCritical) {
    if (canEat) return at(r, 'home', '배가 너무 고파서', task('eat', '배가 너무 고파서', '밥을 먹는 중'));
    if (canShop && !child) return shop(r, food > 0 ? '배가 몹시 고픈데 집에는 아이 몫만 남아서' : '배가 몹시 고픈데 집에 음식이 없어서');
    if (porridge) return boil();
  }

  if (atWedding(v, r)) {
    const [a, b] = v.wedding.pair.map((id) => v.residents[id]);
    const [own, other] = b === r ? [b, a] : [a, b];
    const why = own === r ? `${josa(other.name, '과/와')} 혼인하는 날이라서` : `${josa(a.name, '과/와')} ${b.name}의 혼례를 축하하려고`;
    return at(r, 'market', why, own === r ? task('wed', why, '장터에서 혼례를 올리는 중') : task('stroll', why, '장터를 거니는 중'));
  }

  // 잔칫날 저녁에는 일손을 놓고 장터에 모인다
  if (atFeast(v, r) && r.fatigue < c.fatigueExhausted) {
    const host = v.residents[v.feast.host];
    const why = host === r ? '잔치를 여는 날이라서' : `${host.name}의 잔치에 초대받아서`;
    return at(r, 'market', why, canFeast(v, r) ? task('feast', why, '잔치 음식을 먹는 중') : task('stroll', why, '장터를 거니는 중'));
  }

  // 밤늦게는 웬만큼 배고프지 않으면 상을 차리지 않고 잔다
  const late = hour >= c.lateHour && r.ateToday > 0 && (r.hunger < c.hungerLate || (hour === HOURS_PER_DAY - 1 && r.sleptToday === 0));
  if (r.place === 'home' && r.hunger >= c.hungerEat && canEat && !late) {
    const meal = hour < 4 ? '자다 깨니 배가 고파서' : hour < 11 ? '아침이라 배가 고파서' : hour < 16 ? '한낮이 되니 배가 고파서' : '하루를 보내고 배가 고파서';
    return task('eat', meal, '밥을 먹는 중');
  }
  if (r.fatigue >= c.fatigueExhausted) return sleepOrGoHome(r, '너무 지쳐서');
  if (night && r.fatigue >= c.fatigueToSleep) return sleepOrGoHome(r, sleepWhy(r, hour));

  if (child) return childDay(v, r, food, plates);

  if (avoidsFeast(v, r)) {
    const why = `앙숙 ${v.residents[v.feast.host].name}의 잔치에 가기 싫어서`;
    return at(r, 'home', why, task('rest', why, '집에서 쉬는 중'));
  }

  const selling = wantsToSell(v, r);
  const sellWhy = () => {
    const [good, n] = selling[0];
    const high = sellPrice(v, good) > c.goods[good].base * c.goodPrice;
    return `${GOODS[good]} ${n}개를 ${high ? '값이 좋을 때 팔려고' : '팔려고'}`;
  };

  const hungryKid = food === 0 && housemates(v, r.home).find((o) => isChild(o) && o.hunger >= c.hungerEat);
  if (food === 0 && (r.hunger >= c.hungerShop || hungryKid)) {
    if (canShop) return shop(r, r.hunger >= c.hungerShop ? '배가 고픈데 집에 음식이 없어서' : `배고픈 ${hungryKid.name}에게 먹일 음식이 없어서`);
    // 가진 것을 팔면 한 끼를 살 수 있을 때
    const worth = selling.reduce((sum, [good, n]) => sum + n * sellPrice(v, good), r.money);
    if (inStock && selling.length && worth * c.sellMargin >= foodPrice) return sell(r, '음식 살 돈을 마련하려고');
    if (porridge && r.hunger >= c.hungerShop) return boil();
    if (wantsGrain(v, r)) return shop(r, '음식은 못 사도 죽 쑬 곡식은 사려고');
  }

  // 시장에 온 김에 볼일을 마친다
  const keep = mealsToKeep(v, r);
  const few = c.fewMeals + housemates(v, r.home).length - 1; // 식구가 많으면 더 일찍 장을 본다
  const buyWhy = food === 0 ? '집에 음식이 다 떨어져서' : food < few ? `집에 음식이 ${food}개뿐이라서` : '음식을 넉넉히 사 두려고';
  if (r.place === 'market' && r.task.kind !== 'trade') {
    if (selling.length) return sell(r, sellWhy());
    if (food < keep && canBuy(v, r, 'food')) return shop(r, buyWhy);
    if (curious(v, r)) return look(r);
  }

  // 일
  const workTime = hour >= r.wake + c.workAfterWake && hour < r.bedtime - c.workBeforeBed;
  let idleWhy = null;
  if (workTime && r.workedToday < hoursToWork(v, r)) {
    const made = JOBS[r.job].makes;
    if (r.ill) idleWhy = sickWhy(r);
    else if (r.grief && v.day < r.grief.until && !isPoor(v, r)) idleWhy = `${josa(r.grief.who, '을/를')} 떠나보낸 슬픔에`;
    else if (r.retired) idleWhy = '나이가 들어 일손을 놓아서';
    else if (isResting(v, r)) idleWhy = r.money >= r.comfort ? '돈이 넉넉해서' : '하루 쉬기로 마음먹어서';
    else if (r.goods[made] >= c.storeLimit) idleWhy = `창고에 ${GOODS[made]} ${r.goods[made]}개가 쌓여서`;
    else if (r.job === 'cook' && !hasInputs(v, r)) {
      const plan = inputPlan(v, r);
      if (!plan.ok) idleWhy = plan.why;
      else return shop(r, `요리할 ${josa(GOODS[shortInput(v, r)], '이/가')} 떨어져서`);
    } else {
      const why = workReason(v, r, made);
      return at(r, JOBS[r.job].place, why, task('work', why, JOBS[r.job].doing));
    }
  }

  // 일을 마치면 팔고 산다
  if (hour >= r.wake && hour < r.bedtime - c.shopBeforeBed && r.place !== 'market') {
    if (food < Math.min(keep, few) && canShop && !(r.ill && food > 0)) return shop(r, buyWhy);
    if (selling.length && !r.ill && (selling[0][1] >= c.sellTrip || r.money < c.holdMoney)) return sell(r, sellWhy());
  }

  // 남는 시간. 장터에 나온 사람끼리 만나면 village.js가 짝을 지어 준다
  const starved = r.hunger >= c.hungerShop && food === 0;
  if (!starved && curious(v, r)) return look(r);
  const goingOut = r.outing && !r.ill && !starved && hour >= c.outingHour && hour < r.bedtime - c.shopBeforeBed && r.hunger < c.hungerNoOuting;
  const afraid = goingOut && wary(v, r);
  if (goingOut && !afraid) {
    const why = '사람들 얼굴이 보고 싶어서';
    return at(r, 'market', why, task('stroll', why, '장터를 거니는 중'));
  }
  const why = starved ? hungryWhy(v, r) : (idleWhy ?? (afraid ? '돌림병이 옮을까 봐' : restReason(v, r)));
  if (r.ill && !starved) return lieDown(r);
  const baby = !starved && !idleWhy && childrenOf(v, r).find((o) => o.alive && o.home === r.home && isBaby(v, o));
  if (baby) {
    const care = `${josa(baby.name, '이/가')} 아직 어려서`;
    return at(r, 'home', care, task('rest', care, '집에서 아기를 돌보는 중'));
  }
  return at(r, 'home', why, task('rest', why, '집에서 쉬는 중'));
}

/** 아이의 하루: 낮에는 골목에서 놀고, 배가 고프면 집에 온다 */
function childDay(v, r, food, plates) {
  const c = v.config;
  if (food === 0 && r.hunger >= c.hungerShop) {
    if (porridgeAt(v, r.home) > plates.porridge) return at(r, 'home', '집에 음식이 없어서', { ...task('eat', '집에 음식이 없어서', '곡식으로 죽을 쑤어 먹는 중'), porridge: true });
    const why = '배가 고픈데 집에 음식이 없어서';
    return at(r, 'home', why, task('rest', why, '어른을 기다리는 중'));
  }
  if (r.ill) return lieDown(r);
  if (isBaby(v, r)) return at(r, 'home', '아직 어려서', task('rest', '아직 어려서', ageOf(v, r) < 1 ? '아기 이불에 누워 있는 중' : '집에서 아장아장 걷는 중'));
  const [from, to] = c.playHours;
  if (r.hunger < c.hungerShop && curious(v, r)) return look(r);
  if (v.hour >= from && v.hour < to && r.hunger < c.hungerShop) {
    const why = v.hour < 12 ? '아침부터 심심해서' : '더 놀고 싶어서';
    return at(r, 'yard', why, task('play', why, '골목에서 뛰노는 중'));
  }
  const why = v.hour >= to ? '날이 저물어서' : v.hour < from ? '아직 이른 아침이라' : '놀다 보니 출출해서';
  return at(r, 'home', why, task('rest', why, '집에서 노는 중'));
}

function workReason(v, r, made) {
  const c = v.config;
  const ratio = sellPrice(v, made) / c.goods[made].base;
  if (r.money < buyPrice(v, 'food') * c.fewMeals) return '남은 돈이 얼마 없어서';
  if (made === 'grain' && inFamine(v)) return '흉년이라 한 줌이라도 더 거두려고';
  if (ratio > c.goodPrice) return `${GOODS[made]}값이 올라 벌이가 좋아서`;
  if (v.market.stock[made] < c.shelfEmpty) return `시장에 ${josa(GOODS[made], '이/가')} 거의 없어서`;
  if (r.money < r.comfort) return `${r.comfort}냥을 모으고 싶어서`;
  return ratio > 1 ? `시장에 ${josa(GOODS[made], '이/가')} 넉넉하지 않아서` : '조금 더 모아 두고 싶어서';
}

const sickWhy = (r) => (r.ill.plague ? '돌림병에 걸려서' : '몸이 아파서');
const lieDown = (r) => at(r, 'home', sickWhy(r), task('rest', sickWhy(r), '집에 누워 있는 중'));
const look = (r) => at(r, 'market', '떠돌이 상인이 왔다기에', task('browse', '떠돌이 상인이 왔다기에', '상인의 물건을 구경하는 중'));

const hungryWhy = (v, r) =>
  v.market.stock.food === 0 ? '배가 고프지만 시장에 음식이 없어서' : '배가 고프지만 음식 살 돈이 없어서';

function restReason(v, r) {
  if (r.workedToday >= hoursToWork(v, r)) return '오늘 할 일을 마쳐서';
  if (v.hour >= r.bedtime - v.config.workBeforeBed) return r.workedToday > 0 ? '일할 시간이 지나서' : '하루가 저물어서';
  return v.hour < 12 ? '아침을 느긋하게 시작하고 싶어서' : '딱히 급한 일이 없어서';
}

/** 전직을 저울질할 때 쓰는 시간당 벌이. 재능과 평소 가격으로 셈한다. */
export function expectedIncome(v, r, job) {
  const c = v.config;
  const p = v.market.usual;
  const { makes } = JOBS[job];
  if (v.market.stock[makes] >= c.goods[makes].cap * c.shelfFull) return 0; // 만들어도 팔 데가 없다
  if (job === 'cook') {
    // 밑천(돈이나 이미 가진 재료)이 없으면 요리로는 벌 수 없다
    const batch = c.recipe.grain * p.grain + c.recipe.wood * p.wood;
    const capital = r.money + r.goods.grain * p.grain + r.goods.wood * p.wood;
    if (capital < batch * c.cookCapitalBatches) return 0;
  }
  const rate = { farmer: (c.grainPerHour * harvest(v)) / 100, woodcutter: c.woodPerHour, cook: c.cookPerHour }[job];
  const worth = {
    farmer: p.grain,
    woodcutter: p.wood,
    cook: c.recipe.food * p.food - c.recipe.grain * p.grain - c.recipe.wood * p.wood,
  }[job];
  // 사람이 몰린 일은 곧 값이 떨어진다고 내다본다. 모두가 같은 일로 몰려가는 것을 막는다
  const others = v.residents.filter((o) => o.alive && o.id !== r.id && o.job === job).length;
  const crowd = (1 + c.crowdAversion) ** (others + 1 - c.crowdNormal);
  return (Math.max(0, worth) * rate * r.talent[job]) / 100000 / crowd;
}

export function bestJob(v, r) {
  return Object.keys(JOBS).reduce((a, b) => (expectedIncome(v, r, b) > expectedIncome(v, r, a) ? b : a), r.job);
}
