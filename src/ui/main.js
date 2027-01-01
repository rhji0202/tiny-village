// 화면의 시작점. 시간은 여기서 흘려보내고, 마을이 무엇을 할지는 전부 src/sim이 정한다.
import { DAYS_PER_YEAR } from '../sim/config.js';
import { buyPrice, sellPrice } from '../sim/market.js';
import { createVillage, explain, step } from '../sim/village.js';
import { GOODS, JOBS, josa } from '../sim/words.js';
import { bondOf, dreamProgress, dreamText, foesOf, friendsOf, NATURES, STAGES, TALKS } from '../sim/bonds.js';
import { openQuestions } from '../sim/story.js';
import { createScene, WORLD } from './scene.js';

const SECONDS_PER_HOUR = 2; // 1배속에서 마을의 1시간
const MAX_HOURS_PER_FRAME = 13; // 최대 속도. 1년이 11초쯤이라 소식을 눈으로 좇을 수 있다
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

function showResident() {
  const box = $('resident');
  const details = $('details');
  details.hidden = !village.residents[selected]?.alive;
  const r = village.residents[selected];
  if (!r) {
    box.replaceChildren(el('p', { className: 'now', textContent: '주민을 눌러 보세요.' }), el('p', { textContent: openQuestions(village)[0]?.text ?? '지금 무엇을, 왜 하고 있는지 알려 줍니다.' }));
    return;
  }
  const title = el('p', { className: 'name' }, el('b', { textContent: r.name }), `${NATURES[r.nature]} ${JOBS[r.job].name}${r.master === r.job ? ' 명인' : ''}`);
  const now = el('p', { className: 'now', textContent: explain(r) });
  now.dataset.testid = 'now';
  box.replaceChildren(el('div', { className: 'who' }, el('img', { src: portraits[r.id].src, alt: '' }), el('div', {}, title, now)));
  if (r.alive) {
    const parts = [];
    const store = Object.entries(GOODS).filter(([g]) => r.goods[g] > 0).map(([g, name]) => `${name} ${r.goods[g]}`).join(', ');
    parts.push(el('dl', {}, meter('배고픔', r.hunger, village.config.hungerCritical), meter('피로', r.fatigue, village.config.fatigueExhausted - 10),
      fact('가진 돈', `${r.money}냥 (목표 ${r.comfort}냥)`), fact('가진 물건', store || '없음')));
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
    const past = r.diary.slice(0, -1).slice(-3).reverse();
    if (past.length) parts.push(el('ol', { className: 'diary' }, ...past.map((d) => el('li', { textContent: `${clockText(d.hour)}, ${d.text}` }))));
    details.replaceChildren(...parts);
  }
}

let portraits = [];
let buttons = [];
function buildPeople() {
  portraits = village.residents.map((r) => ({ job: r.job, src: scene.portrait(r) }));
  buttons = village.residents.map((r) => {
    const button = el('button', { type: 'button', onclick: () => select(r.id) }, el('img', { src: portraits[r.id].src, alt: '' }), el('span', { textContent: r.name }), el('small'));
    return button;
  });
  $('people').replaceChildren(...buttons);
}
function showPeople() {
  for (const r of village.residents) {
    const button = buttons[r.id];
    if (portraits[r.id].job !== r.job) {
      portraits[r.id] = { job: r.job, src: scene.portrait(r) };
      button.firstChild.src = portraits[r.id].src;
    }
    button.setAttribute('aria-pressed', String(r.id === selected));
    button.lastChild.textContent = r.alive ? JOBS[r.job].name : '떠남';
  }
}

function showNews() {
  const recent = village.events.slice(-8).reverse();
  $('news').replaceChildren(...(recent.length
    ? recent.map((e) => {
        const { year, month, date } = calendar(e.day);
        const old = year !== calendar(village.day).year;
        const who = [e.who, e.other].filter((id) => id !== null).map((id) => el('img', { src: portraits[id].src, alt: '' }));
        return el('li', { className: e.kind }, el('time', { textContent: `${old ? `${year}년 ` : ''}${month}월 ${date}일` }), el('span', {}, ...who, e.text));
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
}

/** 결말이 궁금한 일. 누르면 그 사람을 고른다 */
function showQuestions() {
  const list = openQuestions(village).slice(0, 3);
  const box = $('questions');
  const shown = list.map((q) => q.text).join('|');
  if (box.dataset.shown === shown) return; // 누르는 도중에 단추가 바뀌지 않게
  box.dataset.shown = shown;
  box.replaceChildren(...(list.length
    ? list.map((q) => el('button', { type: 'button', onclick: () => select(q.who) }, el('img', { src: portraits[q.who].src, alt: '' }), el('span', { textContent: q.text })))
    : [el('p', { textContent: '지금은 모두 평온합니다.' })]));
}

// 큰 소식은 지도 위에 잠깐 띄운다. 빠르게 흐를 때도 읽을 수 있게 한 번 띄우면 잠시 둔다
const BIG = new Set(['friend', 'quarrel', 'feast', 'dream', 'debt', 'death', 'job']);
const TOAST_SECONDS = 3.5;
let toastSeen = null;
let toastUntil = 0;
function showToast(now) {
  const box = $('toast');
  if (now < toastUntil) return;
  const at = village.events.indexOf(toastSeen);
  const fresh = village.events.slice(at + 1).filter((e) => BIG.has(e.kind));
  // 밀린 소식이 많으면 가장 최근 것만 보여 준다
  const next = speed === '1' ? fresh[0] : fresh.at(-1);
  if (!next) {
    box.hidden = true;
    return;
  }
  toastSeen = next;
  toastUntil = now + TOAST_SECONDS * 1000;
  box.className = next.kind;
  box.replaceChildren(...[next.who, next.other].filter((id) => id !== null).map((id) => el('img', { src: portraits[id].src, alt: '' })), el('span', { textContent: next.text }));
  box.hidden = false;
}

function showText() {
  $('when').textContent = `${dateText(village.day)} ${clockText(village.hour)}`;
  showResident();
  showPeople();
  showNews();
  showQuestions();
  showMarket();
}

// ---------- 시간과 그림 ----------

function advance(seconds) {
  if (speed === '0') return 0;
  if (speed === 'max') {
    const until = performance.now() + MAX_BUDGET_MS;
    let hours = 0;
    do {
      step(village);
      hours++;
    } while (hours < MAX_HOURS_PER_FRAME && performance.now() < until);
    progress = 0;
    scene.settle();
    return hours;
  }
  progress += (seconds * Number(speed)) / SECONDS_PER_HOUR;
  let hours = 0;
  while (progress >= 1) {
    step(village);
    scene.plan();
    progress -= 1;
    hours++;
  }
  return hours;
}

function paint() {
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const width = Math.round(canvas.clientWidth * dpr);
  const height = Math.round((width * WORLD.h) / WORLD.w);
  if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
  const low = scene.draw(progress, clock, selected, speed !== 'max', speed === '0' || speed === '1');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(low, 0, 0, width, height);

  // 이름표는 또렷하게 보이도록 큰 화면 해상도로 쓴다
  const scale = width / WORLD.w;
  const size = Math.round((canvas.clientWidth < 500 ? 11 : 13) * dpr);
  ctx.font = `600 ${size}px ${getComputedStyle(document.body).fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const crowded = scene.partyTime(); // 잔칫상에 모이면 이름표가 상과 얼굴을 가린다
  for (const r of village.residents) {
    const c = scene.center(r, progress);
    const chosen = r.id === selected;
    // 지도가 아주 작을 때는 이름표가 이웃을 가리므로 고른 사람만 보여 준다
    if (!r.alive || (!chosen && (speed === 'max' || c.inside || crowded || canvas.clientWidth < 260))) continue;
    const y = (c.inside ? c.y + 27 : c.y + 17) * scale;
    const w = ctx.measureText(r.name).width + size * 0.7;
    const x = Math.min(width - w / 2, Math.max(w / 2, c.x * scale));
    ctx.fillStyle = chosen ? '#eeb33b' : 'rgba(35,30,24,0.62)';
    ctx.beginPath();
    const box = [x - w / 2, y - size * 0.65, w, size * 1.3];
    if (ctx.roundRect) ctx.roundRect(...box, size * 0.35);
    else ctx.rect(...box); // 사파리 15 이하
    ctx.fill();
    ctx.fillStyle = chosen ? '#2b2620' : '#fffdf6';
    ctx.fillText(r.name, x, y + size * 0.05);
  }
  paintSpeech(scale, dpr);
}

/** 이야기하는 사람의 말을 말풍선으로. 1배속이나 멈췄을 때만 읽을 수 있다 */
function paintSpeech(scale, dpr) {
  if (speed !== '0' && speed !== '1') return;
  const size = Math.round((canvas.clientWidth < 500 ? 11 : 13) * dpr);
  ctx.font = `600 ${size}px ${getComputedStyle(document.body).fontFamily}`;
  const turn = progress < 0.6 ? 0 : 1; // 한 시간 동안 번갈아 말한다
  const boxes = [];
  for (const r of village.residents) {
    if (!r.alive || !TALKS.has(r.task.kind) || !r.task.say || (turn === 0) !== (r.id < r.task.with)) continue;
    const c = scene.center(r, progress);
    const w = ctx.measureText(r.task.say).width + size;
    const h = size * 1.7;
    const x = Math.min(canvas.width - w / 2 - 2, Math.max(w / 2 + 2, c.x * scale));
    let y = (c.y - 15) * scale - h / 2;
    const hidden = () => boxes.some((b) => Math.abs(b.x - x) < (b.w + w) / 2 && Math.abs(b.y - y) < h);
    for (let i = 0; i < 2 && hidden(); i++) y -= h * 1.05;
    if (hidden()) continue; // 말이 너무 몰리면 몇 마디만 보여 준다
    boxes.push({ x, y, w });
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

const calm = matchMedia('(prefers-reduced-motion: reduce)');
let dirty = true; // 멈춰 있을 때는 바뀐 것이 있을 때만 다시 그린다
let paintCost = 0;
let skipped = false;

function frame(now) {
  requestAnimationFrame(frame);
  const seconds = last === null ? 0 : Math.min(0.1, (now - last) / 1000);
  last = now;
  if (speed !== '0' && !calm.matches) clock += seconds;
  const hours = advance(seconds);
  // 글자는 1초에 열 번까지만 바꾼다
  if (hours) textDue = true;
  if (textDue && now - lastPanel > 100) {
    showText();
    lastPanel = now;
    textDue = false;
  }
  if (speed !== '0') showToast(now);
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
  selected = id;
  dirty = true;
  const r = village.residents[id];
  $('spoken').textContent = r ? `${r.name}, ${explain(r)}` : '';
  showText();
}

canvas.addEventListener('click', (event) => {
  const box = canvas.getBoundingClientRect();
  const perPixel = WORLD.w / box.width;
  const hit = scene.pick((event.clientX - box.left) * perPixel, (event.clientY - box.top) * perPixel, progress, 26 * perPixel);
  select(hit ? hit.id : null);
});

function setSpeed(value) {
  if (Number(speed) !== 1 && speed !== '0') toastSeen = village.events.at(-1) ?? null; // 빨리 감은 동안의 소식은 다시 띄우지 않는다
  speed = value;
  dirty = true;
  showText();
  for (const b of document.querySelectorAll('[data-speed]')) b.setAttribute('aria-pressed', String(b.dataset.speed === value));
}
for (const b of document.querySelectorAll('[data-speed]')) b.addEventListener('click', () => setSpeed(b.dataset.speed));

function begin(seed) {
  village = createVillage(seed);
  scene = createScene(village);
  selected = null;
  progress = 0;
  dirty = true;
  $('seed').value = String(seed);
  $('seed-error').textContent = '';
  buildPeople();
  toastSeen = null;
  toastUntil = 0;
  $('toast').hidden = true;
  delete $('questions').dataset.shown;
  showText();
  const url = new URL(location.href);
  url.searchParams.set('seed', String(seed));
  history.replaceState(null, '', url);
}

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
  whereIs(id) {
    const c = scene.center(village.residents[id], progress);
    const box = canvas.getBoundingClientRect();
    return { x: box.left + (c.x / WORLD.w) * box.width, y: box.top + (c.y / WORLD.h) * box.height };
  },
};
