// 화면의 시작점. 시간은 여기서 흘려보내고, 마을이 무엇을 할지는 전부 src/sim이 정한다.
import { DAYS_PER_YEAR } from '../sim/config.js';
import { buyPrice, sellPrice } from '../sim/market.js';
import { createVillage, explain, step } from '../sim/village.js';
import { GOODS, JOBS, josa } from '../sim/words.js';
import { ageOf, bondOf, childrenOf, dreamProgress, dreamText, foesOf, friendsOf, isBaby, isChild, kinship, kinWord, NATURES, STAGES, TALKS } from '../sim/bonds.js';
import { trouble } from '../sim/events.js';
import { lifeOf, yearOf } from '../sim/history.js';
import { openQuestions } from '../sim/questions.js';
import { createBook } from './book.js';
import { createCamera } from './camera.js';
import { createCritters } from './critters.js';
import { createEffects } from './effects.js';
import { betOn, createGuesses } from './guesses.js';
import { createScene, darkness, WORLD } from './scene.js';
import { createSights } from './sights.js';
import { FIELD, PLAZA, TILE } from './places.js';

const SECONDS_PER_HOUR = 2; // 1배속에서 마을의 1시간
const MAX_HOURS_PER_FRAME = 13; // 최대 속도. 1년이 11초쯤이라 소식을 눈으로 좇을 수 있다
const SEEK_HOURS_PER_FRAME = 3; // 다음 사건으로 건너가는 속도. 하루가 0.1초쯤이라 세월이 흐르는 것이 보인다
const SEEK_ONE_HOURS_PER_FRAME = 9; // 한 사람의 일은 드물어서 더 빨리 건너간다
const SEEK_DAYS = DAYS_PER_YEAR; // 한 해가 지나도록 아무 일이 없으면 멈춘다
const MAX_BUDGET_MS = 8; // 느린 기기에서 화면이 멎지 않도록 한 번에 계산하는 시간의 한계
const SEED_LIMIT = 999_999_999_999_999;
const $ = (id) => document.getElementById(id);

let village;
let scene;
let selected = null;
let speed = '1';
let progress = 0; // 이번 1시간이 지난 정도 (0~1)
let last = null;
let clock = 0;
let lastPanel = -1;
let textDue = false;

const camera = createCamera(WORLD);
const effects = createEffects();
const critters = createCritters();
const guesses = createGuesses();
const sights = createSights();
let following = false; // 고른 주민을 카메라가 따라가는지
let auto = true; // 사건이 나면 다가가는지

const canvas = $('village');
const ctx = canvas.getContext('2d');

// ---------- 글자로 보여 주는 것 ----------

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

function calendar(day) {
  const year = Math.floor((day - 1) / DAYS_PER_YEAR) + 1;
  const inYear = (day - 1) % DAYS_PER_YEAR;
  return { year, month: Math.floor(inYear / 30) + 1, date: (inYear % 30) + 1 };
}
const clockText = (hour) => `${hour < 12 ? '오전' : '오후'} ${hour % 12 || 12}시`;
const dateText = (day) => {
  const { year, month, date } = calendar(day);
  return `${year}년 ${month}월 ${date}일`;
};

function meter(label, value, warnAt) {
  const bar = el('div', { className: `meter${value >= warnAt ? ' high' : ''}` }, el('i'));
  bar.firstChild.style.width = `${value}%`;
  return el('div', {}, el('dt', { textContent: label }), el('dd', {}, `${value} / 100`, bar));
}
const fact = (label, value) => el('div', {}, el('dt', { textContent: label }), el('dd', { textContent: value }));

/** 지금까지 겪은 큰일. 날이 바뀌거나 다른 사람을 고를 때만 다시 엮는다 */
let life = { key: '', lines: [] };
function lifeList(r) {
  const key = `${village.seed}:${r.id}:${village.day}:${village.chronicle.length}:${village.residents.length}`;
  if (life.key !== key) life = { key, lines: lifeOf(village, r.id) };
  if (!life.lines.length) return [];
  const row = (e) => el('li', {}, el('time', { textContent: `${yearOf(e.day)}년 ${calendar(e.day).month}월` }), e.text);
  return [el('div', { className: 'life' }, el('b', { textContent: `${r.name}의 지난날` }), el('ol', {}, ...life.lines.slice(-5).reverse().map(row)))];
}

const roleOf = (r) => (isBaby(village, r) ? '아기' : isChild(r) ? '아이' : JOBS[r.job].name);

function showResident() {
  const box = $('person');
  const details = $('details');
  details.hidden = !village.residents[selected]?.alive;
  const r = village.residents[selected];
  $('follow').hidden = !r?.alive;
  $('follow').setAttribute('aria-pressed', String(following));
  if (!r) {
    box.replaceChildren(el('p', { className: 'now', textContent: '주민을 눌러 보세요.' }), el('p', { textContent: openQuestions(village)[0]?.text ?? '지금 무엇을, 왜 하고 있는지 알려 줍니다.' }));
    return;
  }
  const title = el('p', { className: 'name' }, el('b', { textContent: r.name }), `${NATURES[r.nature]} ${roleOf(r)}${r.job && r.master === r.job ? ' 명인' : ''}, ${ageOf(village, r)}살`);
  const now = el('p', { className: 'now', textContent: explain(r) });
  now.dataset.testid = 'now';
  box.replaceChildren(el('div', { className: 'who' }, el('img', { src: portraits[r.id].src, alt: '' }), el('div', {}, title, now)));
  if (r.alive) {
    const parts = [];
    const store = Object.entries(GOODS).filter(([g]) => r.goods[g] > 0).map(([g, name]) => `${name} ${r.goods[g]}`).join(', ');
    parts.push(el('dl', {}, meter('배고픔', r.hunger, village.config.hungerCritical), meter('피로', r.fatigue, village.config.fatigueExhausted - 10),
      ...(isChild(r) ? [] : [fact('가진 돈', `${r.money}냥 (목표 ${r.comfort}냥)`), fact('가진 물건', store || '없음')])));
    parts.push(...familyOf(r));
    if (r.keepsakes.length) parts.push(el('p', { className: 'debt', textContent: `간직한 물건: ${r.keepsakes.map(keepsakeText(r)).join(', ')}` }));
    if (isChild(r)) {
      const years = village.config.adultAge - ageOf(village, r);
      parts.push(el('p', { className: 'dream', textContent: `${village.config.adultAge}살이 되면 일을 시작합니다. ${years}년 남았습니다.` }));
      const pals = friendsOf(village, r).map((o) => o.name).join(', ');
      if (pals) parts.push(el('p', { className: 'debt', textContent: `친한 사이: ${pals}` }));
      parts.push(...lifeList(r));
      details.replaceChildren(...parts);
      return;
    }
    const [now, goal] = dreamProgress(village, r);
    const dream = el('div', { className: 'dream' }, el('p', {}, el('b', { textContent: '꿈 ' }), dreamText(r)), el('div', { className: 'meter' }, el('i')), el('small', { textContent: `${now} / ${goal}${r.dreamsDone ? ` · 지금까지 이룬 꿈 ${r.dreamsDone}개` : ''}` }));
    dream.querySelector('i').style.width = `${(now / goal) * 100}%`;
    parts.push(dream);
    const known = [...friendsOf(village, r), ...foesOf(village, r)].sort((a, b) => bondOf(village, r.id, b.id).score - bondOf(village, r.id, a.id).score);
    parts.push(known.length
      ? el('ul', { className: 'bonds' }, ...known.map((o) => {
          const { stage } = bondOf(village, r.id, o.id);
          return el('li', { className: stage }, el('img', { src: portraits[o.id].src, alt: '' }), `${STAGES[stage]} ${o.name}`);
        }))
      : el('p', { className: 'alone', textContent: '아직 친구도 앙숙도 없습니다.' }));
    for (const d of village.debts.filter((one) => one.from === r.id || one.to === r.id)) {
      const mine = d.to === r.id;
      const other = village.residents[mine ? d.from : d.to].name;
      parts.push(el('p', { className: 'debt', textContent: `${other}에게 ${mine ? '빌린' : '빌려준'} 돈 ${d.amount}냥${d.late ? ' (약속한 날이 지남)' : ''}` }));
    }
    if (r.mulling) {
      const days = r.mulling.until - village.day;
      parts.push(el('p', { className: 'mull', textContent: `${josa(JOBS[r.mulling.job].name, '이/가')} 될까 고민하고 있습니다. ${days > 0 ? `${days}일 뒤에` : '곧'} 마음을 정합니다.` }));
    }
    parts.push(...lifeList(r));
    const past = r.diary.slice(0, -1).slice(-3).reverse();
    if (past.length) parts.push(el('ol', { className: 'diary' }, ...past.map((d) => el('li', { textContent: `${clockText(d.hour)}, ${d.text}` }))));
    details.replaceChildren(...parts);
  }
}

/** 누가 준 물건인지까지. 부모에게 물려받은 것은 처음 준 사람의 이름이 남는다 */
const keepsakeText = (r) => ({ name, from }) => (from === r.id ? name : `${name}(${kinWord(village, r, village.residents[from]) ?? ''} ${josa(village.residents[from].name, '이/가')} 산 것)`.replace('( ', '('));

const KIN_ORDER = ['spouse', 'parent', 'child', 'sibling', 'grandparent', 'grandchild'];
/** 가족: 살아 있는 사람은 눌러서 고를 수 있고, 떠난 사람도 흐리게 남는다 */
function familyOf(r) {
  const kin = village.residents
    .filter((o) => o !== r && kinship(village, r, o))
    .sort((a, b) => b.alive - a.alive || KIN_ORDER.indexOf(kinship(village, r, a)) - KIN_ORDER.indexOf(kinship(village, r, b)) || a.born - b.born);
  const out = [];
  if (kin.length) {
    out.push(el('ul', { className: 'bonds family' }, ...kin.map((o) => {
      const inside = [el('img', { src: portraits[o.id].src, alt: '' }), `${kinWord(village, r, o)} ${o.name}`];
      return o.alive
        ? el('li', {}, el('button', { type: 'button', onclick: () => select(o.id) }, ...inside))
        : el('li', { className: 'gone' }, ...inside, ' (떠남)');
    })));
  }
  if (r.expecting !== null) {
    const days = r.expecting - village.day;
    out.push(el('p', { className: 'debt', textContent: days > 0 ? `${days}일 뒤 ${childrenOf(village, r).length ? '' : '첫 '}아기가 태어납니다.` : '곧 아기가 태어납니다.' }));
  }
  return out;
}

$('follow').addEventListener('click', () => {
  following = !following;
  shot = null;
  // 빨리 감으면 사람이 순식간에 건너다녀 따라가며 볼 수 없다
  if (following && speed !== '0') setSpeed('1');
  dirty = true;
  showResident();
});

let portraits = [];
let buttons = new Map();
let listed = '';
/** 생김새가 바뀐 사람과 새로 온 사람의 얼굴을 다시 그린다 */
function refreshPortraits() {
  for (const r of village.residents) {
    const key = scene.lookKey(r);
    if (portraits[r.id]?.key !== key) portraits[r.id] = { key, src: scene.portrait(r) };
  }
}
/** 한집 식구끼리 모아 보여 준다. 누가 오거나 떠나거나 이사했을 때만 목록을 다시 짠다 */
function buildPeople() {
  const living = village.residents.filter((r) => r.alive).sort((a, b) => a.home - b.home || a.born - b.born);
  const now = living.map((r) => `${r.id}@${r.home}`).join();
  if (now === listed) return;
  listed = now;
  buttons = new Map(living.map((r) => [r.id, el('button', { type: 'button', onclick: () => select(r.id) }, el('img', { alt: '' }), el('span', { textContent: r.name }), el('small'))]));
  $('people').replaceChildren(...buttons.values());
  $('people-title').textContent = `주민 ${living.length}명`;
}
function showPeople() {
  buildPeople();
  for (const [id, button] of buttons) {
    const r = village.residents[id];
    if (button.dataset.look !== portraits[id].key) {
      button.dataset.look = portraits[id].key;
      button.firstChild.src = portraits[id].src;
    }
    button.setAttribute('aria-pressed', String(id === selected));
    button.lastChild.textContent = `${roleOf(r)}\n${ageOf(village, r)}살`;
  }
}

function showNews() {
  // 최근 소식 사이에서 큰일이 밀려나지 않게, 지난 두 달의 큰일을 네 개까지 남겨 둔다
  const major = village.events.filter((e) => weight(e) > 1 && village.day - e.day < 60).slice(-4);
  const rest = village.events.filter((e) => !major.includes(e)).slice(major.length - 8);
  const recent = village.events.filter((e) => major.includes(e) || rest.includes(e)).reverse();
  $('news').replaceChildren(...(recent.length
    ? recent.map((e) => {
        const { year, month, date } = calendar(e.day);
        const old = year !== calendar(village.day).year;
        const who = [e.who, e.other].filter((id) => id !== null).map((id) => el('img', { src: portraits[id].src, alt: '' }));
        return el('li', { className: `${e.kind}${weight(e) > 1 ? ' major' : ''}` }, el('time', { textContent: `${old ? `${year}년 ` : ''}${month}월 ${date}일` }), el('span', {}, ...who, e.text));
      })
    : [el('li', { className: 'quiet', textContent: '아직 조용합니다.' })]));
}

function showMarket() {
  $('market').replaceChildren(...Object.entries(GOODS).map(([good, name]) => {
    const price = buyPrice(village, good);
    const change = sellPrice(village, good) - village.market.yesterday[good];
    const trend = village.day === 1 ? '' : change > 0 ? `어제보다 ${change}냥 올랐어요` : change < 0 ? `어제보다 ${-change}냥 내렸어요` : '어제와 같아요';
    const stock = village.market.stock[good];
    return el('div', {}, name, el('b', { textContent: stock ? `${price}냥` : '동남' }), el('small', { textContent: `${stock}개 남음` }), el('small', { textContent: trend }));
  }));
  $('barn').textContent = `마을 곳간에 흉년을 대비한 곡식이 ${village.barn}개 있습니다.`;
}

/** 결말을 맞혀 보는 칸 */
function betRow({ bet, text }) {
  if (!bet) return [];
  const mine = guesses.chosen(bet.key);
  if (mine !== undefined) return [el('p', { className: 'bet', textContent: `내 예상: ${bet.options[mine ? 0 : 1]}` })];
  const choose = (yes) => () => {
    // 결과는 며칠 뒤에 알리므로 '내일' 같은 말은 뺀다
    guesses.choose(bet, yes, text.replace(/(오늘|내일|\d+일 뒤)(까지| 저녁) /, ''));
    showQuestions();
  };
  return [el('div', { className: 'bet' }, '내 예상은', ...[true, false].map((yes) => el('button', { type: 'button', textContent: bet.options[yes ? 0 : 1], onclick: choose(yes) })))];
}
const results = []; // 아직 알리지 않은 결과
function checkGuesses() {
  for (const done of guesses.settle(village)) {
    results.push({ kind: done.right ? 'right' : 'quarrel', who: null, other: null, text: `${done.right ? '맞혔어요!' : '빗나갔어요.'} ${done.text} → ${done.answer}` });
    $('score').textContent = `지금까지 ${guesses.score.total}번 가운데 ${guesses.score.right}번 맞혔습니다.`;
  }
}

/** 결말이 궁금한 일. 누르면 그 사람을 고른다 */
function showQuestions() {
  const list = openQuestions(village).slice(0, 3).map((q) => ({ ...q, bet: betOn(village, q) }));
  const box = $('questions');
  const shown = list.map((q) => `${q.text}${q.bet?.key}${guesses.chosen(q.bet?.key)}`).join('|');
  if (box.dataset.shown === shown) return; // 누르는 도중에 단추가 바뀌지 않게
  box.dataset.shown = shown;
  box.replaceChildren(...(list.length
    ? list.flatMap((q) => [el('button', { type: 'button', onclick: () => select(q.who) }, el('img', { src: portraits[q.who].src, alt: '' }), el('span', { textContent: q.text })), ...betRow(q)])
    : [el('p', { textContent: '지금은 모두 평온합니다.' })]));
}

// 큰 소식은 지도 위에 잠깐 띄운다. 빠르게 흐를 때도 읽을 수 있게 한 번 띄우면 잠시 둔다
// 마을 전체나 한 사람의 일생이 걸린 일은 말다툼이나 빚보다 먼저 보여 준다
const WEIGHT = { famine: 3, plague: 3, death: 3, birth: 2, wedding: 2, trader: 2, grown: 2, friend: 1, quarrel: 1, feast: 1, dream: 1, debt: 1, job: 1, ill: 1, family: 1 };
const weight = (e) => (e.kind === 'trader' && e.who !== null ? 1 : WEIGHT[e.kind] ?? 0); // 누가 무엇을 샀는지는 작은 소식이다
const TOAST_SECONDS = 3.5;
let toastSeen = null;
const toasted = new WeakSet();
let toastUntil = 0;
function showToast(now) {
  const box = $('toast');
  if (now < toastUntil) return;
  const at = village.events.indexOf(toastSeen);
  const fresh = village.events.slice(at + 1).filter((e) => weight(e) > 0 && !toasted.has(e));
  // 밀린 소식이 많으면 가장 큰 소식 가운데 최근 것만 보여 준다
  const result = results.shift();
  const top = Math.max(...fresh.map(weight));
  const next = result ?? (speed === '1' ? fresh.find((e) => weight(e) === 3) ?? fresh[0] : fresh.findLast((e) => weight(e) === top));
  if (!next) {
    box.hidden = true;
    return;
  }
  if (!result) {
    toasted.add(next);
    // 1배속에서는 큰 소식을 먼저 띄우고, 건너뛴 소식도 이어서 보여 준다
    if (speed !== '1' || next === fresh[0]) toastSeen = next;
  }
  refreshPortraits(); // 방금 태어난 아기의 소식이 얼굴보다 먼저 올 수 있다
  toastUntil = now + TOAST_SECONDS * 1000;
  box.className = next.kind;
  box.replaceChildren(...[next.who, next.other].filter((id) => id !== null).map((id) => el('img', { src: portraits[id].src, alt: '' })), el('span', { textContent: next.text }));
  box.hidden = false;
}

/** 마을이 겪는 어려움을 날짜 옆에 늘 보여 준다 */
function troubleText() {
  const t = trouble(village);
  if (!t) return '';
  if (t.kind === 'plague') return `돌림병, ${village.residents.filter((r) => r.alive && r.ill?.plague).length}명 앓는 중`;
  if (village.day < t.start) return '흉년이 다가옴';
  return village.day < t.until ? `흉년 ${village.day - t.start + 1}일째` : '흉년에서 회복 중';
}
function showTrouble() {
  const text = troubleText();
  const box = $('trouble');
  if (box.textContent === text) return;
  box.textContent = text;
  box.hidden = !text;
}

function showText() {
  $('when').textContent = `${dateText(village.day)} ${clockText(village.hour)}`;
  showTrouble();
  refreshPortraits();
  showResident();
  showPeople();
  showNews();
  showQuestions();
  showMarket();
}

// ---------- 사건의 장면 ----------

const SCENE_SECONDS = 3.4;
const SCENE_ZOOM = 2.3;
const SCENE_PACE = 0.45; // 장면을 보는 동안은 시간이 천천히 흐른다
const SLEEP_PACE = 5; // 모두 잠든 밤은 볼 것이 없으니 빨리 흐른다
let shot = null; // { ids, until, zoom } 지금 보여 주는 장면
let eventSeen = null;

const centerOf = (id) => scene.center(village.residents[id], progress);
const everyoneAsleep = () => village.residents.every((r) => !r.alive || r.task.kind === 'sleep');
const isFeasting = () => village.feast?.day === village.day && village.residents.some((r) => r.alive && r.task.kind === 'feast');

/** 새 소식마다 그 사람 곁에 연출을 띄운다 */
function celebrate(e) {
  if (e.who === null || !village.residents[e.who]) return;
  if (e.kind === 'trader' && e.other !== null) effects.hearts(centerOf(e.other).x, centerOf(e.other).y - 12);
  const a = centerOf(e.who);
  const b = e.other === null ? null : centerOf(e.other);
  if (e.kind === 'dream') effects.confetti(a.x, a.y - 8);
  else if (e.kind === 'birth') effects.hearts(a.x, a.y - 12);
  else if (e.kind === 'wedding') effects.confetti(a.x, a.y - 8);
  else if (e.kind === 'friend') for (const at of [a, b]) at && effects.hearts(at.x, at.y - 12);
  else if (e.kind === 'debt' && b) {
    // 빌릴 때는 빌려준 사람에게서, 갚을 때는 빌린 사람에게서 돈이 건너간다
    const lending = village.debts.some((d) => d.to === e.who && d.from === e.other && !d.late);
    const paid = !village.debts.some((d) => d.to === e.who && d.from === e.other);
    const returned = paid && e.text.includes('갚았');
    if (lending) effects.pass(b, a, '#eeb33b');
    else if (returned) effects.pass(a, b, '#eeb33b');
  }
}

/** 한 시간이 새로 시작될 때: 연출을 띄우고, 다가가 볼 장면을 고른다 */
function direct(now) {
  const events = village.events.slice(village.events.indexOf(eventSeen) + 1);
  eventSeen = village.events.at(-1) ?? null;
  if (calm.matches) return;
  events.forEach(celebrate);
  if (!auto || following || speed !== '1' || (shot && now < shot.until)) return;
  const acting = (kind) => village.residents.find((r) => r.alive && r.task.kind === kind);
  const talk = acting('quarrel') ?? acting('makeup');
  const news = events.find((e) => ['dream', 'debt', 'friend', 'job', 'birth', 'grown', 'plague', 'trader'].includes(e.kind) && e.who !== null);
  if (talk) shot = { ids: [talk.id, talk.task.with], until: now + SCENE_SECONDS * 1000 };
  else if (scene.weddingTime()) shot = { ids: [...village.wedding.pair], until: now + SCENE_SECONDS * 1000 };
  else if (events.some((e) => e.kind === 'trader' && e.who === null) && scene.wagonCenter(0)) shot = { ids: [], wagon: true, until: now + SCENE_SECONDS * 1000 };
  else if (events.some((e) => e.kind === 'famine')) shot = { ids: [], at: { x: (FIELD.x + FIELD.w / 2) * TILE, y: (FIELD.y + 1.6) * TILE, zoom: 1.6 }, until: now + SCENE_SECONDS * 1000 };
  else if (isFeasting()) shot = { ids: [], until: now + SCENE_SECONDS * 1000 };
  // 멀리 떨어진 두 사람을 한 화면에 담으면 아무도 보이지 않으니, 그때는 소식의 주인공만 본다
  else if (news) {
    const near = news.other !== null && Math.hypot(centerOf(news.who).x - centerOf(news.other).x, centerOf(news.who).y - centerOf(news.other).y) < 60;
    shot = { ids: near ? [news.who, news.other] : [news.who], until: now + SCENE_SECONDS * 1000 };
  }
}

/** 카메라가 볼 곳. 없으면 마을 전체 */
function aim(now) {
  if (following && !village.residents[selected]?.alive) following = false;
  if (speed === 'seek') return null; // 세월이 빨리 흐르는 동안은 마을 전체를 본다
  if (following) return { ...pointOf([selected]), zoom: SCENE_ZOOM };
  // 멈춘 동안에는 보던 장면을 붙들어 두고, 끝난 장면은 바로 잊는다. 나중에 멈췄을 때 되돌아가지 않게
  if (shot && speed !== '0' && (speed !== '1' || now >= shot.until)) shot = null;
  if (!auto || !shot) return null;
  if (shot.at) return shot.at;
  if (shot.wagon) {
    const at = scene.wagonCenter(progress);
    return at && { ...at, zoom: SCENE_ZOOM };
  }
  if (!shot.ids.length) return { x: (PLAZA.x + PLAZA.w / 2) * TILE, y: (PLAZA.y + 2.4) * TILE, zoom: 1.75 };
  return { ...pointOf(shot.ids), zoom: SCENE_ZOOM };
}
function pointOf(ids) {
  const all = ids.map(centerOf);
  return { x: all.reduce((sum, c) => sum + c.x, 0) / all.length, y: all.reduce((sum, c) => sum + c.y, 0) / all.length - 8 };
}

/** 이어지는 연출: 다툼의 먼지, 화해의 하트, 잔치의 불꽃 */
let sparkDue = 0;
function animate(seconds) {
  effects.update(seconds);
  critters.update(seconds, darkness(village.hour + progress) > 0.6);
  sparkDue -= seconds;
  if (sparkDue > 0 || speed === 'max' || speed === 'seek') return;
  sparkDue = 0.12;
  for (const r of village.residents) {
    if (!r.alive || !TALKS.has(r.task.kind) || r.id > r.task.with) continue;
    const at = pointOf([r.id, r.task.with]);
    if (r.task.kind === 'quarrel') effects.dust(at.x, at.y + 12);
    if (r.task.kind === 'makeup' && Math.random() < 0.4) effects.hearts(at.x, at.y, 1);
  }
  const party = village.feast?.day === village.day && village.feast.ate.length > 0;
  if (party && Math.random() < 0.3) effects.firework((PLAZA.x + Math.random() * PLAZA.w) * TILE, PLAZA.y * TILE);
}

// ---------- 시간과 그림 ----------

/** 역사책을 펼친 동안 마을은 멈춰 있다가, 넘기기를 누르면 그날까지 쉬지 않고 흐른다 */
const SKIP_BUDGET_MS = 40;
let skip = null; // { from, to } 지금 넘기는 날들
const book = createBook({
  faces: (id) => portraits[id].src,
  skip(to) {
    skip = { from: village.day, to, decade: Math.floor((village.day - 1) / (DAYS_PER_YEAR * 10)) };
    book.progress({ year: yearOf(village.day), part: 0 });
  },
  stop: endSkip,
});
function endSkip() {
  if (!skip) return;
  skip = null;
  book.progress(null);
  // 건너뛴 세월의 소식이 한꺼번에 지도에 뜨지 않게 한다
  progress = 0;
  shot = null;
  following = false;
  eventSeen = toastSeen = village.events.at(-1) ?? null;
  toastUntil = 0;
  $('toast').hidden = true;
  if (selected !== null && !village.residents[selected].alive) selected = null;
  scene.settle();
  effects.clear();
  if (speed === 'seek') setSpeed('1');
  showText();
  dirty = true;
  if (book.isOpen) book.render(village);
}
function turnPages() {
  const until = performance.now() + SKIP_BUDGET_MS;
  while (village.day < skip.to && performance.now() < until) {
    step(village);
    checkGuesses();
  }
  if (village.day >= skip.to) return endSkip();
  // 10년이 지날 때마다 그때까지 쓴 만큼 펼쳐 보여 준다
  const decade = Math.floor((village.day - 1) / (DAYS_PER_YEAR * 10));
  if (decade !== skip.decade) {
    skip.decade = decade;
    refreshPortraits();
    book.render(village);
  }
  book.progress({ year: yearOf(village.day), part: (village.day - skip.from) / (skip.to - skip.from) });
}
$('open-book').addEventListener('click', () => {
  refreshPortraits();
  book.open(village);
});

let seekUntil = 0; // 이날까지 볼거리가 없으면 그만 찾는다
/** 다음 사건이 벌어지는 시각까지 건너가, 1배속으로 바꾸고 그 장면을 보여 준다 */
function seek(now) {
  const who = following ? selected : null;
  const most = who === null ? SEEK_HOURS_PER_FRAME : SEEK_ONE_HOURS_PER_FRAME;
  for (let hours = 1; hours <= most; hours++) {
    const before = village.events.at(-1) ?? null;
    step(village);
    scene.plan();
    checkGuesses();
    const fresh = village.events.slice(village.events.indexOf(before) + 1);
    const sight = sights.find(village, fresh, who);
    const gone = !village.residents.some((r) => r.alive) || (who !== null && !village.residents[who].alive);
    if (!sight && !gone && village.day < seekUntil) continue;
    setSpeed('1');
    progress = 0;
    eventSeen = before;
    // 소식을 찾아왔으면 같은 시각의 다른 일보다 그 소식의 주인공을 먼저 보여 준다
    const star = sight && !sight.acting ? sight.ids.find((id) => village.residents[id].alive) : undefined;
    if (star !== undefined && auto && !following && !calm.matches) shot = { ids: [star], until: now + SCENE_SECONDS * 1000 };
    direct(now);
    toastSeen = sight?.event ? village.events[village.events.indexOf(sight.event) - 1] ?? null : before;
    toastUntil = 0;
    if (!sight) results.push({ kind: 'quiet', who: null, other: null, text: gone ? '더 찾아볼 일이 없습니다.' : `${who === null ? '마을에' : `${village.residents[who].name}에게`}는 한 해 동안 별일이 없었습니다.` });
    else if (sight.event && !weight(sight.event)) results.push(sight.event); // 평소에는 띄우지 않는 작은 소식도 멈춘 까닭이면 보여 준다
    return hours;
  }
  eventSeen = village.events.at(-1) ?? null; // 도중에 그만두어도 지나온 소식의 연출이 뒤늦게 나오지 않게
  progress = 1; // 건너가는 동안은 모두 할 일을 하는 자리에 서 있다
  return most;
}

function advance(seconds, now) {
  if (speed === '0') return 0;
  if (speed === 'seek') return seek(now);
  if (speed === 'max') {
    const until = performance.now() + MAX_BUDGET_MS;
    let hours = 0;
    do {
      step(village);
      checkGuesses();
      hours++;
    } while (hours < MAX_HOURS_PER_FRAME && performance.now() < until);
    progress = 0;
    scene.settle();
    eventSeen = village.events.at(-1) ?? null;
    return hours;
  }
  const pace = speed !== '1' ? 1 : everyoneAsleep() ? SLEEP_PACE : auto && shot && now < shot.until && !calm.matches ? SCENE_PACE : 1;
  progress += (seconds * Number(speed) * pace) / SECONDS_PER_HOUR;
  let hours = 0;
  while (progress >= 1) {
    step(village);
    scene.plan();
    checkGuesses();
    progress -= 1;
    direct(now);
    hours++;
  }
  return hours;
}

function paint() {
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const width = Math.round(canvas.clientWidth * dpr);
  const height = Math.round((width * WORLD.h) / WORLD.w);
  if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
  const low = scene.draw(progress, clock, selected, speed !== 'max' && speed !== 'seek', speed === '0' || speed === '1', { critters, effects });
  const view = camera.view();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(low, view.x, view.y, view.w, view.h, 0, 0, width, height);

  // 이름표는 또렷하게 보이도록 큰 화면 해상도로 쓴다
  const scale = width / view.w;
  const sx = (x) => (x - view.x) * scale;
  const sy = (y) => (y - view.y) * scale;
  const size = Math.round((canvas.clientWidth < 500 ? 11 : 13) * dpr);
  ctx.font = `600 ${size}px ${getComputedStyle(document.body).fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const crowded = scene.partyTime() || scene.weddingTime(); // 잔칫상에 모이면 이름표가 상과 얼굴을 가린다
  for (const r of village.residents) {
    if (!r.alive) continue;
    const c = scene.center(r, progress);
    const chosen = r.id === selected;
    // 지도가 아주 작을 때는 이름표가 이웃을 가리므로 고른 사람만 보여 준다
    if (!chosen && (speed === 'max' || speed === 'seek' || c.inside || crowded || canvas.clientWidth < 260)) continue;
    const y = sy(c.inside ? c.y + 27 : c.y + c.tall + 1) + (c.inside ? 0 : size * 0.65); // 발밑에 붙인다. 작은 지도에서 키 작은 아이를 가리지 않게
    const w = ctx.measureText(r.name).width + size * 0.7;
    const x = Math.min(width - w / 2, Math.max(w / 2, sx(c.x)));
    if (sx(c.x) < -w || sx(c.x) > width + w) continue; // 화면 밖
    ctx.fillStyle = chosen ? '#eeb33b' : 'rgba(35,30,24,0.62)';
    ctx.beginPath();
    const box = [x - w / 2, y - size * 0.65, w, size * 1.3];
    if (ctx.roundRect) ctx.roundRect(...box, size * 0.35);
    else ctx.rect(...box); // 사파리 15 이하
    ctx.fill();
    ctx.fillStyle = chosen ? '#2b2620' : '#fffdf6';
    ctx.fillText(r.name, x, y + size * 0.05);
  }
  paintSpeech(sx, sy, dpr);
  paintHints(sx, sy, size, dpr);
}

/** 이야기하는 사람의 말을 말풍선으로. 1배속이나 멈췄을 때만 읽을 수 있다 */
function paintSpeech(sx, sy, dpr) {
  if (speed !== '0' && speed !== '1') return;
  const size = Math.round((canvas.clientWidth < 500 ? 11 : 13) * dpr);
  ctx.font = `600 ${size}px ${getComputedStyle(document.body).fontFamily}`;
  const turn = progress < 0.6 ? 0 : 1; // 한 시간 동안 번갈아 말한다
  const boxes = [];
  if (scene.weddingTime()) {
    // 혼례를 올리는 두 사람과 꽃 문은 말풍선으로 가리지 않는다
    const at = village.wedding.pair.map((id) => scene.center(village.residents[id], progress));
    const scale = sx(1) - sx(0);
    boxes.push({ x: sx((at[0].x + at.at(-1).x) / 2), y: sy(at[0].y - 10), w: 52 * scale, h: 46 * scale });
  }
  for (const r of village.residents) {
    if (!r.alive || !TALKS.has(r.task.kind) || !r.task.say || (turn === 0) !== (r.id < r.task.with)) continue;
    const c = scene.center(r, progress);
    const w = ctx.measureText(r.task.say).width + size;
    const h = size * 1.7;
    const x = Math.min(canvas.width - w / 2 - 2, Math.max(w / 2 + 2, sx(c.x)));
    if (sx(c.x) < 0 || sx(c.x) > canvas.width) continue;
    let y = sy(c.y - 15) - h / 2;
    const hidden = () => boxes.some((b) => Math.abs(b.x - x) < (b.w + w) / 2 && Math.abs(b.y - y) < (b.h + h) / 2);
    for (let i = 0; i < 2 && !scene.weddingTime() && hidden(); i++) y -= h * 1.05;
    if (hidden()) continue; // 말이 너무 몰리면 몇 마디만 보여 준다
    boxes.push({ x, y, w, h });
    const angry = r.task.kind === 'quarrel';
    ctx.fillStyle = angry ? '#b8432f' : '#fffdf6';
    ctx.strokeStyle = '#3a302a';
    ctx.lineWidth = dpr;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x - w / 2, y - h / 2, w, h, size * 0.5);
    else ctx.rect(x - w / 2, y - h / 2, w, h);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = angry ? '#fffdf6' : '#2b2620';
    ctx.fillText(r.task.say, x, y + size * 0.05);
  }
}

let answer = null; // 누른 동물의 대답 { x, y, say, until }
function paintHints(sx, sy, size, dpr) {
  const label = (text, x, y) => {
    const w = ctx.measureText(text).width + size;
    ctx.fillStyle = 'rgba(255,253,246,0.94)';
    ctx.fillRect(x - w / 2, y - size * 0.85, w, size * 1.7);
    ctx.fillStyle = '#2b2620';
    ctx.fillText(text, x, y + size * 0.05);
  };
  ctx.font = `600 ${size}px ${getComputedStyle(document.body).fontFamily}`;
  if (answer) label(answer.say, sx(answer.x), sy(answer.y) - 20 * dpr);
  if (speed === 'seek') label(following ? `${village.residents[selected].name}의 다음 일을 찾는 중` : '다음 사건을 찾는 중', canvas.width / 2, canvas.height - size * 1.4);
  if (speed === '1' && everyoneAsleep()) label('모두 잠든 밤은 빨리 흘러갑니다', canvas.width / 2, canvas.height - size * 1.4);
}

const calm = matchMedia('(prefers-reduced-motion: reduce)');
let dirty = true; // 멈춰 있을 때는 바뀐 것이 있을 때만 다시 그린다
let paintCost = 0;
let skipped = false;

function frame(now) {
  requestAnimationFrame(frame);
  const seconds = last === null ? 0 : Math.min(0.1, (now - last) / 1000);
  last = now;
  if (book.isOpen) {
    if (skip) turnPages();
    return;
  }
  if (speed !== '0' && !calm.matches) clock += seconds;
  const hours = advance(seconds, now);
  if (calm.matches) effects.clear();
  else if (speed !== '0') animate(seconds);
  else if (effects.count) {
    effects.update(seconds); // 멈춘 채로 동물을 눌러도 하트는 사라진다
    dirty = true;
  }
  if (answer && now >= answer.until) {
    answer = null;
    dirty = true;
  }
  // 움직임을 줄여 달라고 한 사람에게는 미끄러지지 않고 바로 옮겨 보여 준다
  const target = aim(now);
  if (calm.matches) camera.jump(target);
  else if (camera.update(target, seconds)) dirty = true;
  // 글자는 1초에 열 번까지만 바꾼다
  if (hours) textDue = true;
  if (textDue && now - lastPanel > 100) {
    showText();
    lastPanel = now;
    textDue = false;
  }
  if (speed === 'seek') $('toast').hidden = true;
  else if (speed !== '0') showToast(now);
  else if (now >= toastUntil) $('toast').hidden = true; // 멈춰 두고 볼 때 지도를 계속 가리지 않는다
  if (speed === '0' && !dirty) return;
  // 그리기가 벅찬 기기에서는 두 번에 한 번만 그린다
  skipped = paintCost > 12 && !skipped;
  if (skipped) return;
  const before = performance.now();
  paint();
  paintCost = paintCost * 0.9 + (performance.now() - before) * 0.1;
  dirty = false;
}
addEventListener('resize', () => (dirty = true));

// ---------- 누르기 ----------

function select(id) {
  if (id === null || !village.residents[id]?.alive) following = false;
  selected = id;
  dirty = true;
  const r = village.residents[id];
  $('spoken').textContent = r ? `${r.name}, ${explain(r)}` : '';
  showText();
}

canvas.addEventListener('click', (event) => {
  const box = canvas.getBoundingClientRect();
  const view = camera.view();
  const perPixel = view.w / box.width;
  const [x, y] = [view.x + (event.clientX - box.left) * perPixel, view.y + (event.clientY - box.top) * perPixel];
  const hit = scene.pick(x, y, progress, 26 * perPixel, selected);
  const wagon = hit ? null : scene.wagonCenter(progress);
  if (wagon && Math.hypot(wagon.x - x, wagon.y - y) <= Math.max(24, 20 * perPixel)) {
    const { trader } = village;
    answer = { x: wagon.x, y: wagon.y - 8, say: !trader ? '다음에 또 올게요!' : trader.left ? `${trader.keepsake} 보고 가세요!` : '오늘 것은 다 팔렸어요!', until: performance.now() + 1800 };
    dirty = true;
    return;
  }
  const animal = hit ? null : critters.pick(x, y, clock, 20 * perPixel, darkness(village.hour + progress) > 0.6);
  if (animal) {
    answer = { ...animal, until: performance.now() + 1500 };
    effects.hearts(animal.x, animal.y - 10, 3);
    dirty = true;
    return;
  }
  select(hit ? hit.id : null);
});

function setSpeed(value) {
  if (Number(speed) !== 1 && speed !== '0') toastSeen = village.events.at(-1) ?? null; // 빨리 감은 동안의 소식은 다시 띄우지 않는다
  speed = value;
  if (speed === '10' || speed === 'max') following = false;
  if (speed === 'seek') {
    seekUntil = village.day + SEEK_DAYS;
    sights.skip(village);
    shot = null;
    effects.clear();
  } else if (progress >= 1) progress = 0; // 건너가다 멈췄을 때
  dirty = true;
  showText();
  for (const b of document.querySelectorAll('[data-speed]')) b.setAttribute('aria-pressed', String(b.dataset.speed === value));
}
for (const b of document.querySelectorAll('[data-speed]')) b.addEventListener('click', () => setSpeed(b.dataset.speed));

function begin(seed) {
  village = createVillage(seed);
  scene = createScene(village);
  selected = null;
  following = false;
  shot = null;
  answer = null;
  eventSeen = village.events.at(-1) ?? null;
  effects.clear();
  guesses.reset();
  sights.reset();
  results.length = 0;
  camera.jump();
  progress = 0;
  dirty = true;
  $('seed').value = String(seed);
  $('seed-error').textContent = '';
  portraits = [];
  listed = '';
  toastSeen = null;
  toastUntil = 0;
  $('toast').hidden = true;
  delete $('questions').dataset.shown;
  showText();
  if (speed === 'seek') setSpeed('1');
  const url = new URL(location.href);
  url.searchParams.set('seed', String(seed));
  history.replaceState(null, '', url);
}

$('auto').addEventListener('click', () => {
  auto = !auto;
  if (!auto) shot = null;
  dirty = true;
  $('auto').setAttribute('aria-pressed', String(auto));
});

const readSeed = (text) => (/^\s*-?\d{1,15}\s*$/.test(text ?? '') ? Number(text) : null);

$('seed-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const seed = readSeed($('seed').value);
  if (seed === null) $('seed-error').textContent = '15자리 이하의 숫자를 넣어 주세요.';
  else begin(seed);
});
$('next-seed').addEventListener('click', () => begin(village.seed >= SEED_LIMIT ? 1 : village.seed + 1));

const asked = new URLSearchParams(location.search).get('seed');
begin(readSeed(asked) ?? 1);
if (asked !== null && readSeed(asked) === null) $('seed-error').textContent = '주소의 시드 번호를 읽을 수 없어 1번 마을을 엽니다.';
setSpeed('1');
requestAnimationFrame(frame);

// 테스트가 화면 속 주민을 찾아 누를 수 있도록 읽기 전용으로 내보인다
window.tinyVillage = {
  get state() {
    return structuredClone(village);
  },
  get view() {
    return { zoom: WORLD.w / camera.view().w };
  },
  whereIs(id) {
    const c = scene.center(village.residents[id], progress);
    const box = canvas.getBoundingClientRect();
    const view = camera.view();
    return { x: box.left + ((c.x - view.x) / view.w) * box.width, y: box.top + ((c.y - view.y) / view.h) * box.height };
  },
};
