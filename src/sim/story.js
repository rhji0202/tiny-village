// 주민 사이에 생기는 일: 이야기, 다툼, 화해, 빌린 돈, 꿈, 잔치.
// 까닭 없는 다툼은 없다. 다툼은 모두 그때의 돈, 직업, 지난 일에서 나온다.
import { buyOne, buyPrice, priceAt } from './market.js';
import { chance, nextRandom, randInt } from './rng.js';
import { bondOf, dreamProgress, foesOf, isFriend, NATURES, setBond } from './bonds.js';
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

/** 마을은 첫날부터 사연이 있다. 오랜 친구 한 쌍과 앙숙 한 쌍을 두고 시작한다 */
export function startBonds(v) {
  const c = v.config;
  const n = v.residents.length;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) setBond(v, a, b, { score: randInt(v, c.startBond), stage: 'plain', since: 1, met: 0, madeUp: 0 });
  if (n >= 4) oldStories(v);
  for (const r of v.residents) newDream(v, r);
}

function oldStories(v) {
  const c = v.config;
  const n = v.residents.length;
  const first = randInt(v, [0, n - 1]);
  const pick = (i) => v.residents[(first + i) % n];
  for (const [i, j, score, stage] of [[0, 1, c.oldFriends, 'friend'], [2, 3, c.oldFoes, 'foe']]) {
    Object.assign(bondOf(v, pick(i).id, pick(j).id), { score, stage });
    const pair = `${josa(pick(i).name, '과/와')} ${josa(pick(j).name, '은/는')}`;
    log(v, stage === 'foe' ? 'quarrel' : 'friend', stage === 'foe' ? `${pair} 오래전부터 앙숙입니다.` : `${pair} 오랜 친구입니다.`, pick(i).id, pick(j).id);
  }
}

// ---------- 사이 ----------

function stageFor(c, { score, stage }) {
  if (score <= c.foeAt) return 'foe';
  if (score >= c.bestAt) return 'best';
  if (stage === 'foe' && score < c.foeUntil) return 'foe';
  if (stage === 'best' && score >= c.bestUntil) return 'best';
  if (score >= c.friendAt || (isFriend({ stage }) && score >= c.friendUntil)) return 'friend';
  return 'plain';
}

/** 사이가 바뀐다. 친구가 되거나 앙숙이 되는 것처럼 눈에 띄는 변화만 소식이 된다 */
function shift(v, a, b, by) {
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
  if (v.feast && v.feast.day > v.day) lines.push([`${josa(v.residents[v.feast.host].name, '이네/네')} 잔치 들었어?`, '벌써 배고프다!']);
  if (v.feast?.ate.includes(a.id) && v.feast.ate.includes(b.id)) lines.push(['잔치 음식 최고야!', '한 그릇 더!'], ['이런 날이 또 올까?', '자주 모이자!'], ['배가 터질 것 같아', '나도 그래!']);
  for (const [good, name] of Object.entries(GOODS)) {
    if (v.market.mood[good] === 'high') lines.push([`${name}값이 너무 올랐어`, '그러게 말이야']);
    if (v.market.mood[good] === 'low') lines.push([`${name}값이 뚝 떨어졌네`, '큰일이야']);
  }
  if (a.mulling) lines.push([`나 ${josa(JOBS[a.mulling.job].name, '이/가')} 될까?`, '잘 생각해 봐']);
  const { stage } = bondOf(v, a.id, b.id);
  if (stage === 'best') lines.push(['역시 너밖에 없어', '나도 그래!']);
  if (stage === 'friend') lines.push(['네 얼굴 보니 좋다', '자주 보자!']);
  if (!lines.length) lines.push(['오늘 하루 어땠어?', '그럭저럭!'], ['일은 할 만해?', '땀 좀 흘렸지']);
  return lines[randInt(v, [0, lines.length - 1])];
}

function lend(v, a, b) {
  const c = v.config;
  const [rich, poor] = a.money > b.money ? [a, b] : [b, a];
  const trust = bondOf(v, a.id, b.id).score >= (rich.nature === 'warm' ? c.lendTrustWarm : c.lendTrust);
  if (!trust || poor.nature === 'proud' || poor.money >= c.poorMoney || rich.money < c.lendMoney || v.feast?.host === rich.id || v.debts.some((d) => d.to === poor.id)) return null;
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
      // 오랜 앙숙의 말다툼은 늘 있는 일이라 소식이 되지 않는다
      if (bond.stage !== 'foe') log(v, 'quarrel', `${friends ? '친구 사이인 ' : ''}${josa(a.name, '과/와')} ${josa(b.name, '이/가')} 장터에서 말다툼했습니다. ${a.name}: “${cause[2]}”`, a.id, b.id);
      shift(v, a, b, -randInt(v, c.quarrelHurt));
      return;
    }
  }
  const lent = lend(v, a, b);
  const say = lent ?? (bond.stage === 'foe' ? ['…흥', '…왔어?'] : smallTalk(v, a, b));
  talk('chat', `${josa(b.name, '을/를')} 만나서`, `${josa(a.name, '을/를')} 만나서`, '장터에서 이야기하는 중', say);
  // 하루에 여러 번 만나도 정은 한 번만 쌓인다
  if (first) shift(v, a, b, randInt(v, c.chatWarmth) + (has('chatty') ? c.chattyWarmth : 0));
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

/** 음식도 음식 살 돈도 없이 배고픈 사람에게, 가장 가까운 이웃이 제 몫에서 한 끼를 준다. 앙숙은 모른 척한다 */
export function shareMeals(v) {
  const c = v.config;
  for (const r of alive(v)) {
    if (r.goods.food > 0 || r.hunger < c.hungerShop || r.money >= buyPrice(v, 'food')) continue;
    const giver = alive(v)
      .filter((o) => o.id !== r.id && o.goods.food >= c.shareFrom && bondOf(v, r.id, o.id).stage !== 'foe')
      .reduce((a, b) => (a && bondOf(v, r.id, a.id).score >= bondOf(v, r.id, b.id).score ? a : b), null);
    if (!giver) continue;
    giver.goods.food--;
    r.goods.food++;
    log(v, 'friend', `${josa(giver.name, '이/가')} 배고픈 ${r.name}에게 밥 한 끼를 나눠 주었습니다.`, giver.id, r.id);
    shift(v, giver, r, c.shareWarmth);
  }
}

// ---------- 꿈 ----------

/** 아직 이루지 못한 꿈 가운데 하나를 고른다. 이미 이룬 것이나 다름없는 꿈은 꾸지 않는다 */
function newDream(v, r) {
  const { dreams, dreamSteps } = v.config;
  const goalOf = (dream) => dreams[dream] + (dreamSteps[dream] ?? 0) * (r.dreamed[dream] ?? 0);
  const options = Object.keys(dreams).filter((dream) => {
    if (dream === 'feast') return r.dream !== 'feast'; // 잔치는 돈이 있어도 치러야 이룬다
    if (dream === 'master' && r.master === r.job) return false;
    if (dream === 'friends' && goalOf(dream) >= v.config.population) return false;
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
    if (v.feast || v.day < v.nextFeast) return;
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
  if (r.dream === 'master') r.master = r.job;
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
export const atFeast = (v, r) =>
  feastHours(v) && !v.feast.skip.includes(r.id);
/** 앙숙의 잔치라 일부러 피하는지 */
export const avoidsFeast = (v, r) => feastHours(v) && v.feast.skip.includes(r.id);

/** 아직 못 먹은 손님 모두의 몫을 살 수 있을 때만 상을 낸다. 그래야 먹는다고 말한 사람은 정말 먹는다 */
export function canFeast(v, r) {
  const { ate, skip, host } = v.feast;
  if (v.hour < v.config.feastStart || ate.includes(r.id)) return false;
  const left = alive(v).filter((o) => !ate.includes(o.id) && !skip.includes(o.id)).length;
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
  if (host.money < foodBill(v, alive(v).length) * v.config.feastSpare) {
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
  const came = guests.filter((g) => g !== id).map((g) => v.residents[g]);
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
  for (const r of came) if (r.alive) shift(v, host, r, c.feastWarmth);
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
  for (const r of alive(v)) r.jobDays++;
  settleDebts(v);
  if (v.feast) feastMorning(v);
  // 오래 못 만나면 정도 미움도 조금씩 옅어진다
  for (const bond of Object.values(v.bonds)) {
    if (v.day - bond.met > v.config.fadeAfter && v.day % v.config.fadeEvery === 0 && bond.score) bond.score -= Math.sign(bond.score);
  }
  for (const [pair, bond] of Object.entries(v.bonds)) {
    const [a, b] = pair.split('-').map((id) => v.residents[id]);
    if (a.alive && b.alive) shift(v, a, b, 0);
  }
  for (const r of alive(v)) checkDream(v, r);
}

// ---------- 지금 궁금한 일 ----------

const inDays = (n) => (n <= 0 ? '오늘' : n === 1 ? '내일' : `${n}일 뒤`);

/** 아직 결말이 나지 않은 일들. 가까운 일부터 질문으로 돌려준다. 상태를 바꾸지 않는다 */
export function openQuestions(v) {
  const out = [];
  const name = (id) => v.residents[id].name;
  if (v.feast) {
    const host = v.residents[v.feast.host];
    const foe = foesOf(v, host)[0];
    const when = v.feast.day === v.day && v.hour >= v.config.feastStart ? '지금' : `${inDays(v.feast.day - v.day)} 저녁`;
    out.push({ rank: 0, kind: 'feast', who: host.id, text: `${when} ${host.name}의 잔치, ${foe ? `앙숙 ${foe.name}도 올까요?` : '몇 명이나 모일까요?'}` });
  }
  for (const r of alive(v)) {
    if (r.mulling) out.push({ rank: 1, kind: 'job', who: r.id, text: `${josa(r.name, '은/는')} ${josa(JOBS[r.job].name, '을/를')} 그만두고 ${josa(JOBS[r.mulling.job].name, '이/가')} 될까요?` });
  }
  for (const d of v.debts) {
    const days = d.due - v.day;
    out.push({ rank: d.late ? 1.5 : 2 + days / 10, kind: 'debt', who: d.to, text: `${josa(name(d.to), '은/는')} ${name(d.from)}에게 빌린 ${d.amount}냥을 ${d.late ? '이번에는' : `${inDays(days)}까지`} 갚을까요?` });
  }
  const near = alive(v).map((r) => ({ r, k: dreamProgress(v, r)[0] / dreamProgress(v, r)[1] })).filter(({ k }) => k < 1).sort((a, b) => b.k - a.k);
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

