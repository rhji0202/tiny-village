// 마을의 상태와 1시간의 흐름. 화면도 시계도 모른다.
// 상태는 JSON으로 그대로 저장할 수 있는 값으로만 이루어진다.
import { DAYS_PER_YEAR, DEFAULT_CONFIG, HOURS_PER_DAY } from './config.js';
import { chance, randInt, shuffled } from './rng.js';
import { buyOne, buyPrice, canBuy, sellOne, sellPrice } from './market.js';
import { bestJob, decide, expectedIncome, hoursToWork, isPoor, isResting, mealsToKeep, wantsGrain, wantsToSell } from './decide.js';
import { GOODS, JOBS, josa } from './words.js';
import { eatAtFeast, log, morning, pairUp, shareMeals, startBonds, watchFeast } from './story.js';
import { ageOf, homeFood, housemates, isChild, porridgeAt } from './bonds.js';
import { browse, eventsMorning, foretell, harvest, nurse, openBarn, plagueOver, watchTrader, watchTrouble } from './events.js';
import { die, familyMorning, makeResident, playTogether, randomSex, watchWedding } from './family.js';

export function createVillage(seed = 1, overrides = {}) {
  if (!Number.isSafeInteger(seed)) throw new TypeError(`시드는 정수여야 합니다: ${seed}`);
  const config = structuredClone({ ...DEFAULT_CONFIG, ...overrides, goods: { ...DEFAULT_CONFIG.goods } });
  for (const [good, change] of Object.entries(overrides.goods ?? {})) config.goods[good] = { ...config.goods[good], ...change };
  const v = {
    seed,
    rng: ((seed | 0) + Math.imul(Math.floor(seed / 2 ** 32), 0x9e3779b1)) | 0, // 32비트를 넘는 시드도 서로 다르게
    config,
    hour: config.startHour,
    day: 1, // 1부터 센다
    market: { money: config.marketMoney, stock: {}, usual: {}, yesterday: {}, mood: {} },
    residents: [],
    events: [],
    missed: [], // 하루에 한 번도 못 먹었거나 못 잔 기록
    richest: null,
    bonds: {}, // '작은 번호-큰 번호' → 둘의 사이
    debts: [], // { from: 빌려준 사람, to: 빌린 사람, amount, due, late }
    feast: null, // 다가오는 잔치
    nextFeast: 0,
    wedding: null, // 다가오는 혼례 { pair, day }
    barn: config.barn.start, // 마을 곳간의 곡식
    trials: [], // 마을이 겪은 흉년과 돌림병. 마지막 것의 recovered가 null이면 아직 겪는 중이다
    trader: null, // 마을에 와 있는 떠돌이 상인
    next: null, // 다음 사건이 올 날
    chronicle: [], // 역사책에 남길 혼례, 잔치, 명인. 소식과 달리 지워지지 않는다
  };
  v.next = foretell(v);
  for (const good of Object.keys(GOODS)) {
    v.market.stock[good] = config.goods[good].start;
    v.market.usual[good] = v.market.yesterday[good] = sellPrice(v, good);
    v.market.mood[good] = 'normal';
  }
  const jobs = shuffled(v, config.startJobs);
  const homes = shuffled(v, Array.from({ length: config.homes }, (_, i) => i));
  for (const { age, home, sex, ...kin } of config.startFolk) {
    const r = makeResident(v, { ...kin, home: homes[home], sex: sex ?? randomSex(v), born: -age * DAYS_PER_YEAR - randInt(v, [0, DAYS_PER_YEAR - 1]) + randInt(v, config.startAgeJitter) * DAYS_PER_YEAR });
    if (age < config.adultAge) continue;
    r.job = jobs.pop();
    r.money = randInt(v, config.startMoney);
    r.goods.food = randInt(v, config.startFood);
    if (r.expecting) r.expecting = randInt(v, config.firstBirth);
  }
  startBonds(v);
  for (const r of v.residents) {
    planDay(v, r);
    if (r.dayOff) r.restedOn = v.day;
  }
  v.richest = richestOf(v)?.id ?? null;
  assignAll(v, v.residents);
  return v;
}

export const totalMoney = (v) => v.residents.reduce((sum, r) => sum + r.money, v.market.money + (v.trader?.money ?? 0));
export const explain = (r) => (r.alive ? `${r.task.why} ${r.task.doing}` : r.task.why);

/** 모두의 다음 1시간을 정한 뒤, 장터를 거니는 사람끼리 짝을 지어 이야기하게 한다 */
function assignAll(v, people) {
  const before = people.map((r) => r.task.doing);
  const plates = {}; // 집마다 이번 시간에 상에 오른 밥. 한 그릇을 둘이 먹겠다고 하지 않게 한다
  for (const r of people) {
    const next = decide(v, r, plates[r.home]);
    if (next.kind === 'eat') {
      plates[r.home] ??= { food: 0, porridge: 0 };
      plates[r.home][next.porridge ? 'porridge' : 'food']++;
    }
    r.from = r.place;
    r.task = next;
  }
  pairUp(v, people.filter((r) => r.task.kind === 'stroll'));
  playTogether(v, people.filter((r) => r.task.kind === 'play'));
  people.forEach((r, i) => {
    if (r.task.doing === before[i]) return;
    r.diary.push({ day: v.day, hour: v.hour, text: explain(r) });
    if (r.diary.length > 6) r.diary.shift();
  });
}

/** 1시간이 흐른다: 하던 일의 결과 → 욕구 → 새 결정 */
export function step(v) {
  // 시장에 먼저 닿는 사람이 늘 같지 않도록 순서를 돌린다
  const living = v.residents.filter((r) => r.alive);
  const order = living.map((_, i) => living[(i + v.day + v.hour) % living.length]);
  // 상에 앉은 사람이 먼저다. 그 사이 식구가 장터에서 남은 곡식을 팔아 빈 그릇이 되지 않게
  for (const eating of [true, false]) for (const r of order) if ((r.task.kind === 'eat') === eating) finish(v, r);
  for (const r of order) feel(v, r);
  v.hour++;
  if (v.hour === HOURS_PER_DAY) {
    v.hour = 0;
    endDay(v);
  }
  for (const r of order) if (r.alive && v.hour === r.wake) wakeUp(v, r);
  if (v.hour === v.config.newsHour) {
    eventsMorning(v);
    morning(v);
    familyMorning(v);
    plagueOver(v);
  }
  if (v.config.shareHours.includes(v.hour)) {
    shareMeals(v);
    nurse(v);
    openBarn(v);
  }
  watchMarket(v);
  watchFeast(v);
  watchWedding(v);
  watchTrader(v);
  watchTrouble(v);
  assignAll(v, [...order, ...v.residents.filter((r) => !order.includes(r))].filter((r) => r.alive));
}

export function run(v, hours) {
  for (let i = 0; i < hours; i++) step(v);
  return v;
}

function finish(v, r) {
  const { kind } = r.task;
  if (kind === 'walk') r.place = r.task.to;
  else if (kind === 'eat' && r.task.porridge) {
    // 식구마다 조금씩 가진 곡식도 모아서 쑨다
    if (porridgeAt(v, r.home) > 0) {
      let need = v.config.porridgeGrain;
      for (const o of housemates(v, r.home)) {
        const scoop = Math.min(need, o.goods.grain);
        o.goods.grain -= scoop;
        need -= scoop;
      }
      fill(v, r);
    }
  } else if (kind === 'eat') {
    // 제가 사 온 것부터, 없으면 가장 넉넉한 식구의 것을 먹는다
    const cook = r.goods.food > 0 ? r : housemates(v, r.home).reduce((a, b) => (b.goods.food > a.goods.food ? b : a), r);
    if (cook.goods.food > 0) {
      cook.goods.food--;
      fill(v, r);
    }
  } else if (kind === 'feast') {
    if (eatAtFeast(v, r)) fill(v, r);
  } else if (kind === 'sleep') r.sleptToday++;
  else if (kind === 'work') work(v, r);
  else if (kind === 'trade') trade(v, r);
  else if (kind === 'browse') browse(v, r);
}

function fill(v, r) {
  r.hunger = Math.max(0, r.hunger - (isChild(r) ? v.config.childMealRelief : v.config.mealRelief));
  r.ateToday++;
}

function work(v, r) {
  const c = v.config;
  r.workedToday++;
  const rate = { farmer: (c.grainPerHour * harvest(v)) / 100, woodcutter: c.woodPerHour, cook: c.cookPerHour }[r.job];
  r.progress += Math.floor((rate * r.talent[r.job]) / 100);
  while (r.progress >= 1000) {
    if (r.job === 'cook') {
      if (r.goods.grain < c.recipe.grain || r.goods.wood < c.recipe.wood) {
        r.progress = 999; // 재료가 떨어지면 다음 재료를 기다린다
        break;
      }
      r.goods.grain -= c.recipe.grain;
      r.goods.wood -= c.recipe.wood;
      r.goods.food += c.recipe.food;
    } else r.goods[JOBS[r.job].makes]++;
    r.progress -= 1000;
  }
}

function trade(v, r) {
  const forPorridge = wantsGrain(v, r); // 죽 쑬 곡식을 사러 온 사람은 가진 곡식을 팔지 않는다
  for (const [good, count] of wantsToSell(v, r)) {
    if (good === 'grain' && forPorridge) continue;
    for (let i = 0; i < count; i++) if (!sellOne(v, r, good)) break;
  }
  while (homeFood(v, r) < mealsToKeep(v, r) && canBuy(v, r, 'food')) buyOne(v, r, 'food');
  if (wantsGrain(v, r)) for (let i = 0; i < v.config.porridgeGrain * 2; i++) if (!buyOne(v, r, 'grain')) break;
  // 잔치를 여는 날에는 음식값을 재료에 쓰지 않는다
  const saving = v.feast?.host === r.id && v.feast.day === v.day;
  if (r.job === 'cook' && !isResting(v, r) && !saving) buyInputs(v, r);
}

/** 며칠 치 재료를, 남는 장사일 때만, 밥값은 남겨 두고 산다 */
function buyInputs(v, r) {
  const { recipe, cookPerHour, cookSupplyDays } = v.config;
  const batches = Math.ceil((cookSupplyDays * hoursToWork(v, r) * cookPerHour) / 1000);
  for (let b = 1; b <= batches; b++) {
    const need = { grain: recipe.grain * b - r.goods.grain, wood: recipe.wood * b - r.goods.wood };
    if (need.grain <= 0 && need.wood <= 0) continue;
    if (v.market.stock.grain < need.grain || v.market.stock.wood < need.wood) break;
    const cost = Math.max(0, need.grain) * buyPrice(v, 'grain') + Math.max(0, need.wood) * buyPrice(v, 'wood');
    const mealMoney = homeFood(v, r) > 0 ? 0 : buyPrice(v, 'food');
    const worth = recipe.food * sellPrice(v, 'food');
    const needForSelf = homeFood(v, r) < v.config.mealsPerDay && b === 1;
    if (!needForSelf && (worth - cost < v.config.cookMinGain || r.money - cost < mealMoney)) break;
    for (const good of ['grain', 'wood']) for (let i = 0; i < need[good]; i++) buyOne(v, r, good);
  }
}

/** 배고픈 채로 못 먹고 있는 까닭. 그때 하던 일보다 음식과 돈이 없었다는 사실을 먼저 적는다 */
function hungerWhy(v, r) {
  const doing = r.task.why && explain(r);
  if (homeFood(v, r) > 0) return doing && (/배가|음식/.test(doing) ? doing : `집에 음식이 있지만 ${doing}`);
  if (v.market.stock.food === 0) return '집에도 시장에도 음식이 없어서';
  const purse = Math.max(...housemates(v, r.home).filter((o) => o === r || !isChild(o)).map((o) => o.money));
  return purse < buyPrice(v, 'food') ? '집에 음식이 없고 음식 살 돈도 모자라서' : /음식이 없/.test(doing) ? doing : doing && `집에 음식이 없는데 ${doing}`;
}

function feel(v, r) {
  const c = v.config;
  const asleep = r.task.kind === 'sleep';
  if (r.task.kind !== 'eat' && r.task.kind !== 'feast') r.hunger = Math.min(100, r.hunger + (asleep ? c.hungerAsleep : isChild(r) ? c.childHungerAwake : c.hungerAwake));
  const tired = asleep ? c.fatigueSleep : c.fatigueAwake + (r.task.kind === 'work' ? c.fatigueWork : 0);
  r.fatigue = Math.max(0, Math.min(100, r.fatigue + tired));
  if (r.hunger >= 60 && !asleep) r.hungerNote = hungerWhy(v, r) || r.hungerNote;
  r.starving = r.hunger >= 100 ? r.starving + 1 : 0;
  if (r.starving > c.starveHours) die(v, r, 'hunger');
}

function planDay(v, r) {
  const c = v.config;
  r.outing = chance(v, r.sociable);
  if (isChild(r)) return;
  const made = JOBS[r.job].makes;
  const busy = sellPrice(v, made) > c.goods[made].base * Math.min(c.richStillWorksMax, (c.richStillWorksAbove * r.money) / r.comfort);
  // 일흔이 넘으면 살림이 빠듯할 때만 일한다
  r.retired = ageOf(v, r) >= c.retireAge && !isPoor(v, r);
  r.dayOff = r.money >= r.comfort && !busy;
}

/** 잠에서 깰 무렵, 오늘 일할지와 이 일을 계속할지를 정한다 */
function wakeUp(v, r) {
  planDay(v, r);
  if (isChild(r)) return;
  if (r.dayOff) {
    // 쉬는 날은 흔하니, 오랜만에 쉴 때만 소식이 된다
    if (!r.ill && (r.restedOn === 0 || v.day - r.restedOn > v.config.news.restAfterDays)) log(v, 'rest', `${josa(r.name, '이/가')} ${r.money}냥을 모아 ${r.restedOn ? '오랜만에' : '처음으로'} 일을 쉽니다.`, r.id);
    r.restedOn = v.day;
  }
  if (!r.retired && !r.ill) considerJob(v, r);
  else if (r.mulling) {
    log(v, 'job', `${josa(r.name, '은/는')} ${r.ill ? '몸이 아파' : '나이가 들어'} ${josa(JOBS[r.mulling.job].name, '이/가')} 되려던 마음을 접었습니다.`, r.id);
    r.mulling = null;
  }
}

const richestOf = (v) => v.residents.filter((r) => r.alive).reduce((a, b) => (a && a.money >= b.money ? a : b), null);

function endDay(v) {
  for (const r of v.residents) {
    if (!r.alive) continue;
    if (!r.ateToday) {
      v.missed.push({ day: v.day, who: r.id, what: 'eat', why: r.hungerNote });
      log(v, 'hunger', `${josa(r.name, '이/가')} 하루 종일 한 끼도 먹지 못했습니다.`, r.id);
    }
    if (!r.sleptToday) v.missed.push({ day: v.day, who: r.id, what: 'sleep', why: explain(r) });
  }
  v.day++;
  for (const good of Object.keys(GOODS)) {
    const price = sellPrice(v, good);
    v.market.yesterday[good] = price;
    v.market.usual[good] += (price - v.market.usual[good]) * v.config.priceMemory;
  }
  for (const r of v.residents) {
    if (!r.alive) continue;
    r.workedToday = r.ateToday = r.sleptToday = 0;
    const broke = !isChild(r) && homeFood(v, r) === 0 && housemates(v, r.home).every((o) => o.money < buyPrice(v, 'food'));
    if (broke && !r.broke) log(v, 'hunger', `${josa(r.name, '은/는')} 음식도, 음식 살 돈도 떨어졌습니다.`, r.id);
    r.broke = broke;
  }
  const top = richestOf(v);
  if (top && top.id !== v.richest) {
    const before = v.residents[v.richest];
    // 몇 냥 차이로 엎치락뒤치락하는 것은 소식이 아니다
    if (!before?.alive || top.money > before.money * v.config.news.richerBy) {
      v.richest = top.id;
      log(v, 'money', `${josa(top.name, '이/가')} ${top.money}냥으로 마을에서 가장 부유해졌습니다.`, top.id);
    }
  }
}

function changeJob(v, r, job) {
  r.job = job;
  r.progress = 0;
  r.jobSince = v.day;
  r.jobDays = 0;
  r.mulling = null;
}

function considerJob(v, r) {
  const c = v.config;
  const poor = isPoor(v, r);
  const short = homeFood(v, r) < c.mealsPerDay * housemates(v, r.home).length; // 집에 하루치 끼니도 없는지
  const lastOne = !v.residents.some((o) => o.alive && o.id !== r.id && o.job === r.job);
  const was = JOBS[r.job].name;

  // 음식이 동나면 재료를 구할 수 있는 사람이 스스로 솥을 건다
  if (r.job !== 'cook' && short && v.market.stock.food < c.shelfEmpty && expectedIncome(v, r, 'cook') > 0) {
    changeJob(v, r, 'cook');
    log(v, 'job', `시장에 음식이 없자 ${josa(r.name, '이/가')} ${was} 일을 놓고 직접 요리하기로 했습니다.`, r.id);
    return;
  }
  // 지금 일로는 한 푼도 벌 수 없다
  if (expectedIncome(v, r, r.job) === 0 && short) {
    const job = bestJob(v, r);
    if (job === r.job) return;
    changeJob(v, r, job);
    log(v, 'job', `${josa(r.name, '은/는')} ${was} 일로는 먹고살 길이 없어 당장 ${josa(JOBS[job].name, '이/가')} 되었습니다.`, r.id);
    return;
  }
  // 하루 두 끼 값도 못 버는 처지면 눈치 볼 새가 없다
  const urgent = poor && expectedIncome(v, r, r.job) * r.workHours < c.mealsPerDay * v.market.usual.food;
  const attached = Math.min(c.attachMax, r.jobDays * c.attachPerDay) + (r.dream === 'master' || r.master === r.job ? c.attachMaster : 0);
  const enough = urgent ? c.reconsiderGainUrgent : c.reconsiderGain + attached;

  const gain = (job) => expectedIncome(v, r, job) / Math.max(0.1, expectedIncome(v, r, r.job));

  if (r.mulling) {
    if (v.day < r.mulling.until) return;
    const { job } = r.mulling;
    r.mulling = null;
    const { name } = JOBS[job];
    if (lastOne) log(v, 'job', `${josa(r.name, '은/는')} 마을에 하나뿐인 ${josa(was, '이라/라')} 그 일을 계속하기로 했습니다.`, r.id);
    else if (gain(job) >= enough) {
      changeJob(v, r, job);
      log(v, 'job', `${josa(r.name, '이/가')} ${was} 일을 접고 ${josa(name, '이/가')} 되었습니다.`, r.id);
    } else log(v, 'job', `${josa(r.name, '은/는')} ${josa(name, '이/가')} 되려던 마음을 접었습니다.`, r.id);
    return;
  }

  if (lastOne || v.day < r.jobSince + (urgent ? c.settleDaysUrgent : c.settleDays)) return;
  // 작은 마을이라 누가 일을 바꾸려 하는지 다 안다. 한 사람이 정할 때까지 다른 사람은 기다린다
  if (!urgent && v.residents.some((o) => o.alive && o.mulling)) return;
  const job = bestJob(v, r);
  if (job === r.job || gain(job) < enough) return;
  if (!chance(v, poor || gain(job) >= c.bigGain ? c.reconsiderChancePoor : c.reconsiderChance)) return;
  r.mulling = { job, until: v.day + (poor ? c.mullDaysPoor : c.mullDays) };
  log(v, 'think', `${josa(r.name, '은/는')} 벌이가 나아 보여 ${josa(JOBS[job].name, '이/가')} 될까 고민합니다.`, r.id);
}

// 값이 오르내릴 때가 아니라, 분위기가 바뀔 때만 소식으로 남긴다
function watchMarket(v) {
  const { news } = v.config;
  for (const good of Object.keys(GOODS)) {
    const { stock, mood } = v.market;
    const { base, target } = v.config.goods[good];
    const name = GOODS[good];
    const ratio = sellPrice(v, good) / base;
    if (stock[good] === 0 && mood[good] !== 'out') {
      mood[good] = 'out';
      log(v, 'price', `시장에 ${josa(name, '이/가')} 동났습니다.`);
    } else if (mood[good] === 'out' ? stock[good] >= target * news.restock : mood[good] !== 'high' && ratio >= news.high) {
      const back = mood[good] === 'out';
      mood[good] = 'high';
      log(v, 'price', back ? `동났던 ${josa(name, '이/가')} 다시 들어왔습니다.` : `${josa(name, '이/가')} 귀해져 값이 ${sellPrice(v, good)}냥까지 올랐습니다.`);
    } else if (mood[good] !== 'low' && ratio <= news.low) {
      mood[good] = 'low';
      log(v, 'price', `${josa(name, '이/가')} 쌓여 값이 ${sellPrice(v, good)}냥까지 떨어졌습니다.`);
    } else if ((mood[good] === 'high' || mood[good] === 'low') && ratio > news.calm[0] && ratio < news.calm[1]) {
      mood[good] = 'normal';
    }
  }
}
