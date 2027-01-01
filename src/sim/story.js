// 주민 사이에 생기는 일: 이야기, 다툼, 화해, 빌린 돈, 꿈, 잔치.
// 까닭 없는 다툼은 없다. 다툼은 모두 그때의 돈, 직업, 지난 일에서 나온다.
import { buyOne, buyPrice, priceAt } from './market.js';
import { chance, nextRandom, randInt, shuffled } from './rng.js';
import { bondOf, canMarry, childrenOf, dreamProgress, foesOf, homeFood, housemates, isBaby, isChild, isFriend, isIll, kinship, kinWord, NATURES, setBond } from './bonds.js';
import { trouble } from './events.js';
import { record } from './history.js';
import { GOODS, JOBS, josa } from './words.js';

export function log(v, kind, text, who = null, other = null) {
  v.events.push({ day: v.day, hour: v.hour, kind, text, who, other });
  if (v.events.length > v.config.maxEvents) v.events.shift();
}

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const alive = (v) => v.residents.filter((r) => r.alive);

// ---------- 처음 ----------

export function giveNature(v, r) {
  const c = v.config;
  r.nature = Object.keys(NATURES)[randInt(v, [0, Object.keys(NATURES).length - 1])];
  if (r.nature === 'chatty') r.sociable += c.chattySociable;
  if (r.nature === 'diligent') r.workHours += 1;
  if (r.nature === 'easy') r.workHours -= 1;
}

/** 마을에 새로 온 사람과 다른 모두의 사이를 만든다. 가까운 가족의 사이는 돈이나 다툼으로 바뀌지 않는다 */
export function greet(v, r) {
  const c = v.config;
  for (const o of v.residents) {
    if (!o.alive || o === r || bondOf(v, r.id, o.id)) continue;
    setBond(v, r.id, o.id, { score: randInt(v, c.startBond), stage: 'plain', since: v.day, met: 0, madeUp: 0, told: -999 });
    if (kinship(v, r, o)) makeKin(v, r, o);
  }
}

export const makeKin = (v, a, b) => Object.assign(bondOf(v, a.id, b.id), { score: v.config.kinBond, stage: 'family', since: v.day });

/** 마을은 첫날부터 사연이 있다. 오랜 친구 한 쌍과 앙숙 한 쌍을 두고 시작한다 */
export function startBonds(v) {
  for (const r of v.residents) greet(v, r);
  oldStories(v);
  for (const r of v.residents) if (!isChild(r)) newDream(v, r);
}

function oldStories(v) {
  const c = v.config;
  const left = shuffled(v, v.residents.filter((r) => !isChild(r)));
  for (const [score, stage] of [[c.oldFriends, 'friend'], [c.oldFoes, 'foe']]) {
    const a = left.shift();
    const at = left.findIndex((o) => bondOf(v, a.id, o.id).stage === 'plain');
    if (at < 0) continue;
    const [b] = left.splice(at, 1);
    Object.assign(bondOf(v, a.id, b.id), { score, stage });
    const pair = `${josa(a.name, '과/와')} ${josa(b.name, '은/는')}`;
    log(v, stage === 'foe' ? 'quarrel' : 'friend', stage === 'foe' ? `${pair} 오래전부터 앙숙입니다.` : `${pair} 오랜 친구입니다.`, a.id, b.id);
  }
}

// ---------- 사이 ----------

function stageFor(c, { score, stage }) {
  if (stage === 'family') return stage;
  if (score <= c.foeAt) return 'foe';
  if (score >= c.bestAt) return 'best';
  if (stage === 'foe' && score < c.foeUntil) return 'foe';
  if (stage === 'best' && score >= c.bestUntil) return 'best';
  if (score >= c.friendAt || (isFriend({ stage }) && score >= c.friendUntil)) return 'friend';
  return 'plain';
}

/** 사이가 바뀐다. 친구가 되거나 앙숙이 되는 것처럼 눈에 띄는 변화만 소식이 된다 */
export function shift(v, a, b, by) {
  const bond = bondOf(v, a.id, b.id);
  const was = bond.stage;
  bond.score = clamp(bond.score + by, -100, 100);
  bond.stage = stageFor(v.config, bond);
  if (bond.stage === was) return;
  bond.since = v.day;
  const pair = `${josa(a.name, '과/와')} ${josa(b.name, '이/가')}`;
  if (bond.stage === 'foe') log(v, 'quarrel', `${pair} 앙숙이 되었습니다.`, a.id, b.id);
  else if (bond.stage === 'best') log(v, 'friend', `${pair} 둘도 없는 단짝이 되었습니다.`, a.id, b.id);
  else if (bond.stage === 'friend' && was !== 'best') log(v, 'friend', `${pair} 친구가 되었습니다.`, a.id, b.id);
  else if (was === 'foe') log(v, 'friend', `앙숙이던 ${josa(a.name, '과/와')} ${b.name}의 미움이 옅어졌습니다.`, a.id, b.id);
  else if (bond.stage === 'friend') log(v, 'quarrel', `단짝이던 ${josa(a.name, '과/와')} ${b.name}의 사이가 예전 같지 않습니다.`, a.id, b.id);
  else if (isFriend({ stage: was })) log(v, 'quarrel', `친구였던 ${pair} 서먹해졌습니다.`, a.id, b.id);
}

const debtBetween = (v, a, b) => v.debts.find((d) => (d.from === a.id && d.to === b.id) || (d.from === b.id && d.to === a.id));

/** a와 b가 다툴 만한 까닭. 각자의 이유와 a가 내뱉는 말. 까닭이 없으면 null */
function grievance(v, a, b) {
  if (isChild(a) || isChild(b) || bondOf(v, a.id, b.id).stage === 'family') return null;
  const debt = debtBetween(v, a, b);
  if (debt?.late) {
    const lent = debt.from === a.id;
    const [angry, sorry] = ['빌려준 돈을 아직 못 받아서', '빌린 돈을 재촉받아서'];
    return lent ? [angry, sorry, '내 돈은 언제 갚아?', '조금만 기다려 줘!'] : [sorry, angry, '조금만 기다려 줘!', '내 돈은 언제 갚아?'];
  }
  if (bondOf(v, a.id, b.id).stage === 'foe') return ['지난 일이 아직 풀리지 않아서', '지난 일이 아직 풀리지 않아서', '아직도 그 소리야?', '네가 먼저 그랬잖아!'];
  const [rich, poor] = a.money > b.money ? [a, b] : [b, a];
  if (rich.money >= v.config.envyMoney && rich.money > poor.money * v.config.envyTimes) {
    const envy = [`${josa(rich.name, '이/가')} 훨씬 부유한 게 샘나서`, '너만 잘살면 다야?'];
    const hurt = [`${josa(poor.name, '이/가')} 샘내는 말에 발끈해서`, '나도 땀 흘려 번 거야!'];
    return poor === a ? [envy[0], hurt[0], envy[1], hurt[1]] : [hurt[0], envy[0], hurt[1], envy[1]];
  }
  if (a.job === b.job) {
    const why = `둘 다 ${josa(GOODS[JOBS[a.job].makes], '을/를')} 파는 경쟁자라서`;
    return [why, why, '내 손님을 뺏지 마!', '누가 할 소리!'];
  }
  return null;
}

/** 이야깃거리. 그때 마을에서 정말 일어나는 일만 말한다 */
function smallTalk(v, a, b) {
  const lines = [];
  if (isChild(a) || isChild(b)) {
    const [kid, other] = isChild(a) ? [a, b] : [b, a];
    const kin = kinWord(v, kid, other);
    lines.push(...(isChild(other) ? [['나 잡아 봐라!', '거기 서!'], ['이따 또 놀자', '좋아!']] : [[`${kin ?? other.name}, 안아 줘!`, '아이고, 무거워졌네'], ['나도 얼른 크고 싶어', '천천히 크렴']]));
    const said = lines[randInt(v, [0, lines.length - 1])];
    return kid === a || isChild(other) ? said : [said[1], said[0]];
  }
  if (v.wedding?.day === v.day && v.hour >= v.config.weddingHours[0]) lines.push(['둘이 참 잘 어울려', '오래오래 행복하길!']);
  for (const [one, other] of [[a, b], [b, a]]) {
    if (one.expecting !== null) lines.push(one === a ? ['곧 아기가 태어나', '몸조심해!'] : ['몸은 좀 어때?', '아기가 발로 차!']);
    const baby = childrenOf(v, one).find((o) => o.alive && isBaby(v, o));
    if (baby) lines.push(one === a ? [`${josa(baby.name, '이/가')} 벌써 웃어!`, '정말 귀엽겠다'] : [`${josa(baby.name, '은/는')} 잘 커?`, '하루가 다르게 커']);
  }
  if (v.feast && v.feast.day > v.day) lines.push([`${josa(v.residents[v.feast.host].name, '이네/네')} 잔치 들었어?`, '벌써 배고프다!']);
  if (v.feast?.ate.includes(a.id) && v.feast.ate.includes(b.id)) lines.push(['잔치 음식 최고야!', '한 그릇 더!'], ['이런 날이 또 올까?', '자주 모이자!'], ['배가 터질 것 같아', '나도 그래!']);
  for (const [good, name] of Object.entries(GOODS)) {
    if (v.market.mood[good] === 'high') lines.push([`${name}값이 너무 올랐어`, '그러게 말이야']);
    if (v.market.mood[good] === 'low') lines.push([`${name}값이 뚝 떨어졌네`, '큰일이야']);
  }
  if (a.mulling) lines.push([`나 ${josa(JOBS[a.mulling.job].name, '이/가')} 될까?`, '잘 생각해 봐']);
  const { stage } = bondOf(v, a.id, b.id);
  if (canMarry(v, a, b) && bondOf(v, a.id, b.id).score >= v.config.courtHint) lines.push(['오늘따라 멋져 보여', '너, 너도…'], ['같이 걸을래?', '좋아!']);
  if (stage === 'family') lines.push(['밥은 잘 챙겨 먹어?', '걱정 마'], ['저녁에 집에서 봐', '그래!']);
  if (stage === 'best') lines.push(['역시 너밖에 없어', '나도 그래!']);
  if (stage === 'friend') lines.push(['네 얼굴 보니 좋다', '자주 보자!']);
  if (!lines.length) lines.push(['오늘 하루 어땠어?', '그럭저럭!'], ['일은 할 만해?', '땀 좀 흘렸지']);
  return lines[randInt(v, [0, lines.length - 1])];
}

function lend(v, a, b) {
  const c = v.config;
  if (isChild(a) || isChild(b) || bondOf(v, a.id, b.id).stage === 'family') return null; // 가족끼리는 빌리지 않고 그냥 준다
  const [rich, poor] = a.money > b.money ? [a, b] : [b, a];
  const trust = bondOf(v, a.id, b.id).score >= (rich.nature === 'warm' ? c.lendTrustWarm : c.lendTrust);
  if (!trust || (poor.nature === 'proud' && bondOf(v, a.id, b.id).score < c.proudTrust) || poor.money >= c.poorMoney || rich.money < c.lendMoney || v.feast?.host === rich.id || v.debts.some((d) => d.to === poor.id)) return null;
  const amount = randInt(v, c.lendTens) * 10;
  rich.money -= amount;
  poor.money += amount;
  v.debts.push({ from: rich.id, to: poor.id, amount, due: v.day + c.lendDays, late: 0 });
  shift(v, a, b, c.lendWarmth);
  log(v, 'debt', `살림이 빠듯한 ${josa(poor.name, '이/가')} ${rich.name}에게 ${amount}냥을 빌렸습니다. ${c.lendDays}일 뒤에 갚기로 했습니다.`, poor.id, rich.id);
  return rich === a ? [`${amount}냥이면 되겠어?`, '꼭 갚을게!'] : ['돈 좀 빌려줄래?', `${amount}냥이면 되겠어?`];
}

/** 장터에서 둘이 마주친다 */
export function meet(v, a, b) {
  const c = v.config;
  const bond = bondOf(v, a.id, b.id);
  const feast = v.feast?.day === v.day && v.hour >= c.feastStart;
  const talk = (kind, whyA, whyB, doing, [sayA, sayB]) => {
    a.task = { kind, with: b.id, why: whyA, doing, say: sayA };
    b.task = { kind, with: a.id, why: whyB, doing, say: sayB };
  };
  const has = (nature) => a.nature === nature || b.nature === nature;
  const first = bond.met !== v.day;
  bond.met = v.day;

  if (bond.stage === 'foe') {
    const percent = (c.makeupChance + (feast ? c.makeupFeast : 0)) * (has('warm') ? 2 : 1) * (has('proud') ? 0.5 : 1);
    if (!debtBetween(v, a, b)?.late && chance(v, percent)) {
      Object.assign(bond, { score: c.makeupScore, stage: 'plain', since: v.day, madeUp: v.day });
      const why = (o) => `${josa(o.name, '과/와')} 다툰 일을 풀고 싶어서`;
      talk('makeup', why(b), why(a), '장터에서 화해하는 중', ['그때는 미안했어', '나도 미안해']);
      log(v, 'friend', `앙숙이던 ${josa(a.name, '과/와')} ${josa(b.name, '이/가')} ${feast ? '잔치에서 ' : ''}화해했습니다.`, a.id, b.id);
      return;
    }
  }
  const cause = first && bond.madeUp !== v.day ? grievance(v, a, b) : null;
  if (cause) {
    const sore = bond.stage === 'foe' || debtBetween(v, a, b)?.late;
    const percent = (sore ? c.quarrelSore : isFriend(bond) ? c.quarrelFriend : c.quarrelChance) * (has('hot') ? 2 : 1) * (has('warm') ? 0.5 : 1);
    if (chance(v, percent)) {
      talk('quarrel', cause[0], cause[1], '장터에서 말다툼하는 중', [cause[2], cause[3]]);
      const friends = isFriend(bond);
      // 오랜 앙숙의 말다툼과 얼마 전에 다툰 사이의 말다툼은 소식이 되지 않는다. 큰일이 묻히지 않게 한다
      if (bond.stage !== 'foe' && v.day - bond.told >= c.quarrelNews) {
        bond.told = v.day;
        log(v, 'quarrel', `${friends ? '친구 사이인 ' : ''}${josa(a.name, '과/와')} ${josa(b.name, '이/가')} 장터에서 말다툼했습니다. ${a.name}: “${cause[2]}”`, a.id, b.id);
      }
      shift(v, a, b, -randInt(v, c.quarrelHurt));
      return;
    }
  }
  const lent = lend(v, a, b);
  const say = lent ?? (bond.stage === 'foe' ? ['…흥', '…왔어?'] : smallTalk(v, a, b));
  talk('chat', `${josa(b.name, '을/를')} 만나서`, `${josa(a.name, '을/를')} 만나서`, '장터에서 이야기하는 중', say);
  // 하루에 여러 번 만나도 정은 한 번만 쌓인다
  if (first) shift(v, a, b, randInt(v, c.chatWarmth) + (has('chatty') ? c.chattyWarmth : 0) + (canMarry(v, a, b) ? c.courtWarmth : 0));
}

/** 거니는 사람끼리 짝을 짓는다. 친할수록 서로를 찾고, 앙숙은 피하지만 피할 수 없을 때도 있다 */
export function pairUp(v, people) {
  const left = [...people];
  while (left.length > 1) {
    const a = left.shift();
    const weights = left.map((b) => Math.max(v.config.pairMin, v.config.pairBase + bondOf(v, a.id, b.id).score));
    let at = nextRandom(v) * weights.reduce((x, y) => x + y, 0);
    let i = 0;
    while (i < left.length - 1 && (at -= weights[i]) >= 0) i++;
    meet(v, a, left.splice(i, 1)[0]);
  }
}

// ---------- 밥 나누기 ----------

/** 음식도 음식 살 돈도 없이 배고픈 사람에게, 가장 가까운 이웃이 제 몫에서 밥을 나눈다. 앙숙은 모른 척한다 */
export function shareMeals(v) {
  const c = v.config;
  for (const r of alive(v)) {
    if (homeFood(v, r) > 0 || r.hunger < c.hungerShop || housemates(v, r.home).some((o) => !isChild(o) && o.money >= buyPrice(v, 'food'))) continue;
    const giver = alive(v)
      .filter((o) => o.home !== r.home && o.goods.food >= c.shareFrom && bondOf(v, r.id, o.id).stage !== 'foe')
      .reduce((a, b) => (a && bondOf(v, r.id, a.id).score >= bondOf(v, r.id, b.id).score ? a : b), null);
    if (!giver) continue;
    // 식구가 많은 집에는 제 몫 두 끼만 남기고 머릿수만큼 나눈다
    const meals = Math.min(housemates(v, r.home).length, giver.goods.food - c.shareFrom + 1);
    giver.goods.food -= meals;
    r.goods.food += meals;
    log(v, 'friend', `${josa(giver.name, '이/가')} 배고픈 ${meals > 1 ? `${r.name}네에 밥 ${meals}` : `${r.name}에게 밥 한 `}끼를 나눠 주었습니다.`, giver.id, r.id);
    shift(v, giver, r, c.shareWarmth);
  }
}

// ---------- 꿈 ----------

/** 아직 이루지 못한 꿈 가운데 하나를 고른다. 이미 이룬 것이나 다름없는 꿈은 꾸지 않는다 */
export function newDream(v, r) {
  const { dreams, dreamSteps } = v.config;
  const base = { ...dreams, feast: Math.max(dreams.feast, v.config.feastPerGuest * alive(v).length) };
  const goalOf = (dream) => base[dream] + (dreamSteps[dream] ?? 0) * (r.dreamed[dream] ?? 0);
  const options = Object.keys(dreams).filter((dream) => {
    if (dream === 'feast') return r.dream !== 'feast'; // 잔치는 돈이 있어도 치러야 이룬다
    if (dream === 'master' && r.master === r.job) return false;
    if (dream === 'friends' && goalOf(dream) >= alive(v).filter((o) => !isChild(o)).length) return false;
    const [now, goal] = dreamProgress(v, { ...r, dream, dreamGoal: goalOf(dream) });
    return now < goal;
  });
  r.dream = options.length ? options[randInt(v, [0, options.length - 1])] : 'feast';
  r.dreamGoal = goalOf(r.dream);
  // 돈이 드는 꿈을 꾸면 그만큼 모을 때까지 일한다
  r.comfort = Math.max(r.thrift, r.dream === 'rich' || r.dream === 'feast' ? r.dreamGoal : 0);
}

function fulfil(v, r) {
  r.dreamsDone++;
  r.dreamed[r.dream] = (r.dreamed[r.dream] ?? 0) + 1;
  newDream(v, r);
}

function checkDream(v, r) {
  const c = v.config;
  const [now, goal] = dreamProgress(v, r);
  if (now < goal) return;
  if (r.dream === 'feast') {
    if (v.feast || r.ill || trouble(v) || v.day < v.nextFeast || v.wedding?.day === v.day + c.feastNotice) return; // 혼례와 겹치면 다음 날 다시 생각한다
    v.feast = { host: r.id, day: v.day + c.feastNotice, skip: [], guests: [], ate: [] };
    log(v, 'feast', `${josa(r.name, '이/가')} ${c.feastNotice}일 뒤 저녁, 장터에서 잔치를 열겠다고 알렸습니다.`, r.id);
    return; // 잔치를 치러야 꿈을 이룬 것이다
  }
  const made = {
    rich: `${josa(r.name, '이/가')} ${now}냥을 모아 큰 부자의 꿈을 이뤘습니다.`,
    friends: `${josa(r.name, '이/가')} 친구 ${goal}명을 사귀는 꿈을 이뤘습니다.`,
    master: `${josa(r.name, '이/가')} ${goal}일 동안 한길을 걸어 ${JOBS[r.job].name} 명인이 되었습니다.`,
  }[r.dream];
  log(v, 'dream', made, r.id);
  if (r.dream === 'master') {
    r.master = r.job;
    record(v, 'master', r.id, { job: r.job });
  }
  fulfil(v, r);
}

// ---------- 잔치 ----------

/** 지금 시장에서 음식 n개를 사는 값. 살수록 값이 오른다 */
function foodBill(v, n) {
  const { food } = v.market.stock;
  if (food < n) return Infinity;
  let sum = 0;
  for (let i = 1; i <= n; i++) sum += priceAt(v.config, 'food', food - i);
  return sum;
}

const feastHours = (v) => v.feast?.day === v.day && v.hour >= v.config.feastStart - 1 && v.hour < v.config.feastEnd;

/** 이 사람이 지금 잔치에 있어야 하는지 */
export const atFeast = (v, r) => feastHours(v) && !v.feast.skip.includes(r.id) && canCome(v, r);
/** 갓난아이와 앓아누운 사람은 잔치에 가지 않는다 */
const canCome = (v, r) => !isBaby(v, r) && !isIll(r);
/** 앙숙의 잔치라 일부러 피하는지 */
export const avoidsFeast = (v, r) => feastHours(v) && v.feast.skip.includes(r.id);

/** 아직 못 먹은 손님 모두의 몫을 살 수 있을 때만 상을 낸다. 그래야 먹는다고 말한 사람은 정말 먹는다 */
export function canFeast(v, r) {
  const { ate, skip, host } = v.feast;
  if (v.hour < v.config.feastStart || ate.includes(r.id)) return false;
  const left = alive(v).filter((o) => !ate.includes(o.id) && !skip.includes(o.id) && canCome(v, o)).length;
  return v.residents[host].money >= foodBill(v, left);
}

/** 한 그릇을 먹는다. 값은 잔치를 연 사람이 시장에 낸다 */
export function eatAtFeast(v, r) {
  const host = v.residents[v.feast.host];
  if (!buyOne(v, host, 'food')) return false;
  host.goods.food--;
  v.feast.ate.push(r.id);
  return true;
}

function feastMorning(v) {
  const host = v.residents[v.feast.host];
  if (v.feast.day !== v.day) return;
  if (host.ill?.plague) {
    log(v, 'feast', `${josa(host.name, '이/가')} 돌림병으로 앓아누워 오늘 잔치를 취소했습니다.`, host.id);
    v.nextFeast = v.day + v.config.feastRetry;
    v.feast = null;
    return;
  }
  if (host.money < foodBill(v, alive(v).filter((r) => canCome(v, r)).length) * v.config.feastSpare) {
    log(v, 'feast', `${josa(host.name, '은/는')} 음식을 넉넉히 마련하지 못해 오늘 잔치를 취소했습니다.`, host.id);
    v.nextFeast = v.day + v.config.feastRetry;
    v.feast = null;
    return;
  }
  v.feast.skip = foesOf(v, host).filter(() => !chance(v, v.config.foeComes)).map((r) => r.id);
}

/** 잔치가 끝나는 시각에 부른다 */
function feastOver(v) {
  const c = v.config;
  const { host: id, guests, skip, ate } = v.feast;
  const host = v.residents[id];
  const came = guests.filter((g) => g !== id).map((g) => v.residents[g]).filter((r) => r.alive);
  const absent = skip.map((g) => v.residents[g]).filter((r) => r.alive);
  const brave = came.filter((r) => bondOf(v, id, r.id).stage === 'foe');
  const tail = absent.length ? ` 앙숙인 ${josa(absent[0].name, '은/는')} 끝내 오지 않았습니다.` : brave.length ? ` 앙숙인 ${brave[0].name}도 왔습니다.` : '';
  v.feast = null;
  v.nextFeast = v.day + c.feastGap;
  if (!ate.length) {
    log(v, 'feast', `${host.name}의 잔치는 음식을 차리지 못하고 끝났습니다.`, id);
    return;
  }
  log(v, 'feast', came.length ? `${host.name}의 잔치에 손님 ${came.length}명이 모였습니다.${tail}` : `${host.name}의 잔치에 아무도 오지 않았습니다.${tail}`, id);
  if (came.length) record(v, 'feast', id, { guests: came.length });
  for (const r of came) shift(v, host, r, c.feastWarmth);
  if (!came.length || host.dream !== 'feast') return;
  log(v, 'dream', `${josa(host.name, '이/가')} 잔치를 여는 꿈을 이뤘습니다.`, id);
  fulfil(v, host);
}

export function watchFeast(v) {
  if (!v.feast || v.feast.day !== v.day) return;
  if (v.hour >= v.config.feastStart && v.hour < v.config.feastEnd) {
    // 피하려다 장터에서 마주친 앙숙은 그대로 눌러앉는다
    v.feast.skip = v.feast.skip.filter((id) => v.residents[id].place !== 'market');
    for (const r of alive(v)) if (r.place === 'market' && atFeast(v, r) && !v.feast.guests.includes(r.id)) v.feast.guests.push(r.id);
  }
  if (v.hour === v.config.feastEnd) feastOver(v);
}

// ---------- 아침마다 ----------

function settleDebts(v) {
  const c = v.config;
  for (const d of [...v.debts]) {
    const [from, to] = [v.residents[d.from], v.residents[d.to]];
    const drop = () => v.debts.splice(v.debts.indexOf(d), 1);
    if (!from.alive || !to.alive) drop();
    else if (v.day < d.due) continue;
    else if (to.money >= d.amount + c.repayKeep) {
      to.money -= d.amount;
      from.money += d.amount;
      drop();
      log(v, 'debt', `${josa(to.name, '이/가')} ${from.name}에게 빌린 ${d.amount}냥을 ${d.late ? '뒤늦게' : '약속한 날에'} 갚았습니다.`, to.id, from.id);
      shift(v, to, from, d.late ? c.repayLate : c.repayWarmth);
    } else if (d.late && from.nature === 'warm') {
      drop();
      log(v, 'debt', `정 많은 ${josa(from.name, '은/는')} ${to.name}에게 빌려준 ${d.amount}냥을 받지 않기로 했습니다.`, from.id, to.id);
      shift(v, to, from, c.repayWarmth);
    } else {
      if (!d.late) log(v, 'debt', `${josa(to.name, '이/가')} ${from.name}에게 빌린 ${d.amount}냥을 약속한 날에 갚지 못했습니다.`, to.id, from.id);
      d.late++;
      d.due = v.day + c.lendExtend;
      shift(v, to, from, -c.brokenPromise);
    }
  }
}

export function morning(v) {
  for (const r of alive(v)) if (!isChild(r)) r.jobDays++;
  settleDebts(v);
  if (v.feast) feastMorning(v);
  // 오래 못 만나면 정도 미움도 조금씩 옅어진다
  for (const bond of Object.values(v.bonds)) {
    if (bond.stage !== 'family' && v.day - bond.met > v.config.fadeAfter && v.day % v.config.fadeEvery === 0 && bond.score) bond.score -= Math.sign(bond.score);
  }
  for (const [pair, bond] of Object.entries(v.bonds)) {
    const [a, b] = pair.split('-').map((id) => v.residents[id]);
    if (a.alive && b.alive) shift(v, a, b, 0);
  }
  for (const r of alive(v)) if (!isChild(r)) checkDream(v, r);
}
