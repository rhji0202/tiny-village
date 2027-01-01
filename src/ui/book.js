// 역사책 화면. 글과 숫자는 모두 src/sim/history.js가 엮고, 여기서는 펼쳐 보여 주기만 한다.
import { DAYS_PER_YEAR } from '../sim/config.js';
import { historyBook, yearOf } from '../sim/history.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const svg = (tag, attrs = {}, ...children) => {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  node.append(...children);
  return node;
};
const monthOf = (day) => Math.floor(((day - 1) % DAYS_PER_YEAR) / 30) + 1;

const SPAN_MIN = 10; // 첫 10년 동안은 그래프의 폭을 10년으로 둔다
const [W, H, LEFT, RIGHT, TOP, BASE] = [340, 150, 24, 30, 12, 104];
const ROWS = { famine: 120, plague: 136 }; // 그래프 밑에 어려움이 있던 해를 찍는 두 줄
const mark = (kind, x) => (kind === 'famine'
  ? svg('path', { class: 'famine', d: `M${x - 4} ${ROWS.famine + 4}h8l-4 -8z` })
  : svg('circle', { class: 'plague', cx: x, cy: ROWS.plague, r: 4 }));

/** 해마다의 주민 수와, 흉년과 돌림병이 있던 해 */
function chart(book) {
  const { folk } = book;
  const top = Math.max(10, Math.ceil(Math.max(...folk.map((one) => one.count)) / 10) * 10);
  const span = Math.max(SPAN_MIN, folk.at(-1).year);
  const x = (year) => LEFT + (year / span) * (W - LEFT - RIGHT);
  const y = (n) => BASE - (n / top) * (BASE - TOP);
  const points = folk.map((one) => `${x(one.year).toFixed(1)} ${y(one.count).toFixed(1)}`);
  const end = folk.length - 1;
  const now = folk[end];
  const troubles = book.lines.filter((e) => e.kind === 'famine' || e.kind === 'plague');
  const text = (at, down, content, anchor = 'middle') => svg('text', { x: at, y: down, 'text-anchor': anchor }, content);
  const step = [5, 10, 20, 50, 100].find((n) => span / n <= 5) ?? Math.ceil(span / 500) * 100;
  const years = Array.from({ length: Math.floor(span / step) + 1 }, (_, i) => i * step);
  const hair = svg('line', { class: 'hair', y1: TOP, y2: ROWS.plague + 4, visibility: 'hidden' });
  const image = svg('svg', { viewBox: `0 0 ${W} ${H + 8}`, role: 'img', 'aria-label': `해마다의 주민 수. ${folk[0].count}명에서 시작해 지금 ${now.count}명. 흉년과 돌림병이 있던 해를 아래에 표시했습니다.` },
    ...[0, top / 2, top].flatMap((n) => [svg('line', { class: 'grid', x1: LEFT, x2: W - RIGHT, y1: y(n), y2: y(n) }), text(LEFT - 5, y(n) + 4, String(n), 'end')]),
    svg('path', { class: 'wash', d: `M${points.join('L')}L${x(now.year)} ${BASE}L${LEFT} ${BASE}z` }),
    svg('path', { class: 'folk', d: `M${points.join('L')}` }),
    svg('circle', { class: 'dot', cx: x(now.year), cy: y(now.count), r: 4 }),
    text(x(now.year) + 7, y(now.count) + 4, `${now.count}명`, 'start'),
    hair,
    ...troubles.map((e) => mark(e.kind, x((e.day - 1) / DAYS_PER_YEAR))),
    ...years.map((n) => text(x(n), H + 5, n ? `${n}년` : '처음')));
  const note = $('book-point');
  const rest = '그래프를 누르면 그해의 일을 볼 수 있습니다.';
  note.textContent = rest;
  const show = (i) => {
    hair.setAttribute('visibility', 'visible');
    hair.setAttribute('x1', x(folk[i].year));
    hair.setAttribute('x2', x(folk[i].year));
    const inYear = troubles.filter((e) => i < end && yearOf(e.day) === i + 1).map((e) => (e.kind === 'famine' ? '흉년' : '돌림병'));
    note.replaceChildren(el('b', { textContent: `${folk[i].count}명` }), i === end ? ' 지금' : ` ${i + 1}년 첫날${inYear.length ? `, 이해에 ${[...new Set(inYear)].join('과 ')}` : ''}`);
    chosen = i;
  };
  let chosen = end;
  const seek = (event) => {
    const box = image.getBoundingClientRect();
    const at = ((event.clientX - box.left) / box.width) * W;
    const year = ((at - LEFT) / (W - LEFT - RIGHT)) * span;
    show(folk.reduce((best, one, i) => (Math.abs(one.year - year) < Math.abs(folk[best].year - year) ? i : best), 0));
  };
  image.setAttribute('tabindex', '0');
  image.addEventListener('pointermove', seek);
  image.addEventListener('pointerdown', seek);
  image.addEventListener('keydown', (event) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!by) return;
    event.preventDefault();
    show(Math.max(0, Math.min(end, chosen + by)));
  });
  return image;
}

const COUNTS = [['birth', '태어남'], ['death', '떠남'], ['wedding', '혼례'], ['feast', '잔치'], ['famine', '흉년'], ['plague', '돌림병']];

/**
 * 역사책을 만든다.
 * faces(id): 얼굴 그림의 주소. skip(days): 그날까지 빨리 넘기기. stop(): 넘기기를 그만두기
 */
export function createBook({ faces, skip, stop }) {
  const box = $('book');
  let all = false;
  let book = null;

  const face = (id) => (id === null ? [] : [el('img', { src: faces(id), alt: '' })]);
  const line = (e) => el('li', { className: `${e.kind}${e.big ? ' big' : ''}` }, el('time', { textContent: `${yearOf(e.day)}년 ${monthOf(e.day)}월` }), el('span', {}, ...face(e.who), e.text));
  function chapter(c) {
    const lines = c.lines.filter((e) => all || e.big);
    const counts = COUNTS.filter(([kind]) => c.counts[kind]).map(([kind, label]) => `${label} ${c.counts[kind]}`).join(' · ');
    return el('section', {},
      el('h3', {}, el('small', { textContent: c.done ? `${c.from}~${c.to}년` : `${c.from}년부터 지금까지` }), c.name ?? '쓰는 중인 이야기'),
      el('p', { className: 'sum', textContent: `주민 ${c.folk[0]}명에서 ${c.folk[1]}명으로${counts ? ` · ${counts}` : ''}` }),
      el('ol', {}, ...lines.map(line)));
  }
  function showLines() {
    $('book-lines').replaceChildren(...book.chapters.map(chapter));
    for (const b of box.querySelectorAll('[data-lines]')) b.setAttribute('aria-pressed', String((b.dataset.lines === 'all') === all));
  }
  function render(village) {
    book = historyBook(village);
    $('book-title').textContent = book.passed ? `마을 ${book.passed}년의 역사` : '마을의 첫해';
    $('book-seed').textContent = `${village.seed}번 마을`;
    $('book-summary').textContent = book.summary;
    $('book-chart').replaceChildren(chart(book));
    $('legends').replaceChildren(...book.legends.map((one) => el('li', {}, ...face(one.who), el('div', {}, el('small', { textContent: one.title }), el('b', { textContent: one.name }), ` ${one.text}`))));
    $('legends-part').hidden = !book.legends.length;
    $('skip-century').hidden = book.passed >= 100;
    showLines();
  }
  /** 넘기는 동안에는 지금 몇 년째인지만 보여 준다 */
  function progress(now) {
    const turned = $('skipping').hidden === !!now;
    const held = box.contains(document.activeElement);
    $('skipping').hidden = !now;
    $('skips').hidden = !!now;
    // 누른 단추가 사라져도 자판으로 이어서 쓸 수 있게 한다
    if (turned && held) $(now ? 'skip-stop' : 'skip-decade').focus({ preventScroll: true });
    if (!now) return;
    const text = `${now.year}년째 이야기를 쓰는 중입니다`;
    if ($('skip-year').textContent !== text) $('skip-year').textContent = text;
    $('skip-bar').value = now.part;
  }

  const firstDay = (years) => years * DAYS_PER_YEAR + 1;
  $('skip-decade').addEventListener('click', () => skip(firstDay((Math.floor(book.passed / 10) + 1) * 10)));
  $('skip-century').addEventListener('click', () => skip(firstDay(100)));
  $('skip-stop').addEventListener('click', stop);
  for (const b of box.querySelectorAll('[data-lines]')) b.addEventListener('click', () => {
    all = b.dataset.lines === 'all';
    showLines();
  });
  $('book-close').addEventListener('click', () => box.close());
  box.addEventListener('close', stop);
  progress(null);
  return {
    get isOpen() { return box.open; },
    open(village) {
      render(village);
      box.showModal();
      box.scrollTop = 0;
    },
    render,
    progress,
  };
}
