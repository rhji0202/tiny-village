// 화면의 시작점. 시간은 여기서 흘려보내고, 마을이 무엇을 할지는 전부 src/sim이 정한다.
import { DAYS_PER_YEAR } from '../sim/config.js';
import { buyPrice, sellPrice } from '../sim/market.js';
import { createVillage, explain, step } from '../sim/village.js';
import { GOODS, JOBS, josa } from '../sim/words.js';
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
    box.replaceChildren(el('p', { className: 'now', textContent: '주민을 눌러 보세요.' }), el('p', { textContent: '지금 무엇을, 왜 하고 있는지 알려 줍니다.' }));
    return;
  }
  const title = el('p', { className: 'name' }, el('b', { textContent: r.name }), JOBS[r.job].name);
  const now = el('p', { className: 'now', textContent: explain(r) });
  now.dataset.testid = 'now';
  box.replaceChildren(el('div', { className: 'who' }, el('img', { src: portraits[r.id].src, alt: '' }), el('div', {}, title, now)));
  if (r.alive) {
    const parts = [];
    const store = Object.entries(GOODS).filter(([g]) => r.goods[g] > 0).map(([g, name]) => `${name} ${r.goods[g]}`).join(', ');
    parts.push(el('dl', {}, meter('배고픔', r.hunger, village.config.hungerCritical), meter('피로', r.fatigue, village.config.fatigueExhausted - 10),
      fact('가진 돈', `${r.money}냥 (목표 ${r.comfort}냥)`), fact('가진 물건', store || '없음')));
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
        return el('li', {}, el('time', { textContent: `${old ? `${year}년 ` : ''}${month}월 ${date}일` }), el('span', { textContent: e.text }));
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

function showText() {
  $('when').textContent = `${dateText(village.day)} ${clockText(village.hour)}`;
  showResident();
  showPeople();
  showNews();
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
  const low = scene.draw(progress, clock, selected, speed !== 'max');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(low, 0, 0, width, height);

  // 이름표는 또렷하게 보이도록 큰 화면 해상도로 쓴다
  const scale = width / WORLD.w;
  const size = Math.round((canvas.clientWidth < 500 ? 11 : 13) * dpr);
  ctx.font = `600 ${size}px ${getComputedStyle(document.body).fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const r of village.residents) {
    const c = scene.center(r, progress);
    const chosen = r.id === selected;
    // 지도가 아주 작을 때는 이름표가 이웃을 가리므로 고른 사람만 보여 준다
    if (!r.alive || (!chosen && (speed === 'max' || c.inside || canvas.clientWidth < 260))) continue;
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
