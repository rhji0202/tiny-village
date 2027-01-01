// 주민의 결정. 상태를 읽어서 "다음 1시간에 할 일"과 그 이유를 돌려준다.
// 상태를 바꾸지 않으며, 이유(why)가 없는 결정은 만들 수 없다.
import { GOODS, JOBS, josa } from './words.js';
import { buyPrice, canBuy, sellPrice } from './market.js';

const PLACE = { home: '집에', market: '시장에', field: '밭에', forest: '숲에', kitchen: '부엌에' };

const task = (kind, why, doing) => ({ kind, why, doing });
function at(r, place, why, then) {
  if (r.place === place) return then;
  return { kind: 'walk', to: place, why, doing: `${PLACE[place]} 가는 중` };
}

export const isNight = (r, hour) => hour >= r.bedtime || hour < r.wake;

export const isPoor = (v, r) => r.money < v.config.poorMoney;
export const mealsToKeep = (v, r) => (isPoor(v, r) ? Math.min(r.pantry, v.config.poorPantry) : r.pantry);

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
  for (const good of Object.keys(GOODS)) {
    const inputs = r.job === 'cook' && good !== 'food';
    const keep = good === 'food' ? mealsToKeep(v, r) : inputs ? inputsToKeep(v, r, good) : 0;
    const spare = r.goods[good] - keep;
    if (spare <= 0 || v.market.stock[good] >= c.goods[good].cap) continue;
    const cheap = sellPrice(v, good) < c.goods[good].base * c.holdBelow;
    const holding = cheap && good === made && r.money >= c.holdMoney;
    if (!holding) out.push([good, spare]);
  }
  return out;
}

/** 요리 한 번의 재료값과 음식값을 견준다 */
export function cookingPays(v) {
  const { recipe } = v.config;
  const cost = recipe.grain * buyPrice(v, 'grain') + recipe.wood * buyPrice(v, 'wood');
  return recipe.food * sellPrice(v, 'food') > cost;
}

const hasInputs = (v, r) => r.goods.grain >= v.config.recipe.grain && r.goods.wood >= v.config.recipe.wood;

function shortInput(v, r) {
  return ['grain', 'wood'].find((g) => r.goods[g] < v.config.recipe[g]);
}

/** 재료를 사러 갈 만한지. 안 되면 그 까닭을 돌려준다. */
export function inputPlan(v, r) {
  const { recipe } = v.config;
  let cost = 0;
  for (const g of ['grain', 'wood']) {
    const need = Math.max(0, recipe[g] - r.goods[g]);
    if (v.market.stock[g] < need) return { ok: false, why: `시장에 ${josa(GOODS[g], '이/가')} 동나 요리를 못 해서` };
    cost += need * buyPrice(v, g);
  }
  if (r.money < cost) return { ok: false, why: '재료 살 돈이 모자라서' };
  if (r.goods.food >= 2 && !cookingPays(v)) return { ok: false, why: '재료값이 비싸 요리해도 남는 게 없어서' };
  return { ok: true };
}

function sleepOrGoHome(r, why) {
  return at(r, 'home', why, task('sleep', why, '자는 중'));
}

function goToMarket(v, r, why) {
  return at(r, 'market', why, task('trade', why, '장을 보는 중'));
}

const hoursToWork = (v, r) => r.workHours + (isPoor(v, r) ? v.config.poorExtraHours : 0);

export function decide(v, r) {
  const c = v.config;
  const { hour } = v;
  const night = isNight(r, hour);
  const canShop = r.money >= buyPrice(v, 'food') && v.market.stock.food > 0;
  const food = r.goods.food;

  // 자던 사람은 충분히 쉬거나 몹시 배고플 때까지 잔다
  if (r.task.kind === 'sleep') {
    const starvingAwake = r.hunger >= c.hungerCritical && (food > 0 || canShop) && r.fatigue < 60;
    const rested = !night && r.fatigue <= 20;
    if (!rested && !starvingAwake) return task('sleep', night ? '밤이 깊어서' : '아직 피곤이 덜 풀려서', '자는 중');
  }

  // 몹시 배고프면 무엇보다 먼저 먹을 길을 찾는다
  if (r.hunger >= c.hungerCritical) {
    if (food > 0) return at(r, 'home', '배가 너무 고파서', task('eat', '배가 너무 고파서', '밥을 먹는 중'));
    if (canShop) return goToMarket(v, r, '배가 몹시 고픈데 집에 음식이 없어서');
  }
  // 밤늦게는 웬만큼 배고프지 않으면 상을 차리지 않고 잔다
  const late = hour >= 22 && r.ateToday > 0 && (r.hunger < c.hungerLate || (hour === 23 && r.sleptToday === 0));
  if (r.place === 'home' && r.hunger >= c.hungerEat && food > 0 && !late) {
    const meal = hour < 4 ? '자다 깨니 배가 고파서' : hour < 11 ? '아침이라 배가 고파서' : hour < 16 ? '한낮이 되니 배가 고파서' : '하루를 보내고 배가 고파서';
    return task('eat', meal, '밥을 먹는 중');
  }
  if (r.fatigue >= c.fatigueExhausted) return sleepOrGoHome(r, '너무 지쳐서');
  if (night && r.fatigue >= 25) {
    return sleepOrGoHome(r, hour >= r.bedtime || hour < 4 ? '밤이 깊어 졸려서' : '아직 해가 덜 떠서');
  }

  const selling = wantsToSell(v, r);
  const sellWhy = () => {
    const [good, n] = selling[0];
    const high = sellPrice(v, good) > c.goods[good].base * 1.25;
    return `${GOODS[good]} ${n}개를 ${high ? '값이 좋을 때 팔려고' : '팔려고'}`;
  };

  if (food === 0 && r.hunger >= 50 && canShop) return goToMarket(v, r, '배가 고픈데 집에 음식이 없어서');

  // 시장에 온 김에 볼일을 마친다
  if (r.place === 'market' && r.task.kind !== 'trade') {
    if (selling.length) return goToMarket(v, r, sellWhy());
    if (food < mealsToKeep(v, r) && canBuy(v, r, 'food')) return goToMarket(v, r, '집에 음식이 얼마 없어서');
  }

  // 일
  const workTime = hour >= r.wake + 1 && hour < r.bedtime - 3;
  let idleWhy = null;
  if (workTime && r.workedToday < hoursToWork(v, r)) {
    const made = JOBS[r.job].makes;
    if (r.dayOff) idleWhy = '돈이 넉넉해서';
    else if (r.goods[made] >= c.storeLimit) idleWhy = `${GOODS[made]}값이 떨어져 창고에 쌓아 둔 채로`;
    else if (r.job === 'cook' && !hasInputs(v, r)) {
      const plan = inputPlan(v, r);
      const short = shortInput(v, r);
      if (!plan.ok) idleWhy = plan.why;
      else return goToMarket(v, r, `요리할 ${josa(GOODS[short], '이/가')} 떨어져서`);
    } else {
      const why = workReason(v, r, made);
      return at(r, JOBS[r.job].place, why, task('work', why, JOBS[r.job].doing));
    }
  }

  // 일을 마치면 팔고 산다
  const shopping = hour >= r.wake && hour < r.bedtime - 1;
  if (shopping && r.place !== 'market') {
    if (food < Math.min(mealsToKeep(v, r), 3) && canShop) {
      return goToMarket(v, r, food === 0 ? '집에 음식이 다 떨어져서' : `집에 음식이 ${food}개뿐이라서`);
    }
    if (selling.length && (selling[0][1] >= 3 || r.money < c.holdMoney)) return goToMarket(v, r, sellWhy());
  }

  // 남는 시간
  if (r.outing && hour >= 15 && hour < r.bedtime - 1 && r.hunger < 65) {
    const friend = v.residents.find((o) => o.alive && o.id !== r.id && o.place === 'market' && o.task.kind !== 'walk');
    const why = r.place === 'market' && friend ? `${josa(friend.name, '을/를')} 만나서` : '사람들 얼굴이 보고 싶어서';
    return at(r, 'market', why, friend ? task('chat', why, '장터에서 이야기하는 중') : task('chat', why, '장터를 거니는 중'));
  }
  const why = idleWhy ?? restReason(v, r);
  return at(r, 'home', why, task('rest', why, '집에서 쉬는 중'));
}

function workReason(v, r, made) {
  const c = v.config;
  if (r.money < buyPrice(v, 'food') * 3) return '남은 돈이 얼마 없어서';
  if (sellPrice(v, made) > c.goods[made].base * 1.3) return `${GOODS[made]}값이 올라 벌이가 좋아서`;
  if (v.market.stock[made] < 5) return `시장에 ${josa(GOODS[made], '이/가')} 거의 없어서`;
  if (r.money >= r.comfort) return `모두에게 ${josa(GOODS[made], '이/가')} 필요해서`;
  return `${r.comfort}냥을 모으고 싶어서`;
}

function restReason(v, r) {
  if (r.hunger >= 60 && r.goods.food === 0) {
    return v.market.stock.food === 0 ? '배가 고프지만 시장에 음식이 없어서' : '배가 고프지만 음식 살 돈이 없어서';
  }
  if (r.workedToday > 0) return '오늘 할 일을 마쳐서';
  return v.hour < 12 ? '아침을 느긋하게 시작하고 싶어서' : '딱히 급한 일이 없어서';
}

/** 전직을 저울질할 때 쓰는 시간당 벌이. 재능과 평소 가격으로 셈한다. */
export function expectedIncome(v, r, job) {
  const c = v.config;
  const p = v.market.usual;
  const { makes } = JOBS[job];
  if (v.market.stock[makes] >= c.goods[makes].cap * 0.95) return 0; // 만들어도 팔 데가 없다
  if (job === 'cook') {
    // 밑천(돈이나 이미 가진 재료)이 없으면 요리로는 벌 수 없다
    const batch = c.recipe.grain * p.grain + c.recipe.wood * p.wood;
    const capital = r.money + r.goods.grain * p.grain + r.goods.wood * p.wood;
    if (capital < batch * c.cookCapitalBatches) return 0;
  }
  const rate = { farmer: c.grainPerHour, woodcutter: c.woodPerHour, cook: c.cookPerHour }[job];
  const worth = {
    farmer: p.grain,
    woodcutter: p.wood,
    cook: c.recipe.food * p.food - c.recipe.grain * p.grain - c.recipe.wood * p.wood,
  }[job];
  // 사람이 몰린 일은 곧 값이 떨어진다고 내다본다. 모두가 같은 일로 몰려가는 것을 막는다
  const others = v.residents.filter((o) => o.alive && o.id !== r.id && o.job === job).length;
  const crowd = 1 + c.crowdAversion * (others + 1 - 3);
  return (Math.max(0, worth) * rate * r.talent[job]) / 100000 / crowd;
}

export function bestJob(v, r) {
  return Object.keys(JOBS).reduce((a, b) => (expectedIncome(v, r, b) > expectedIncome(v, r, a) ? b : a), r.job);
}
