// 화면 기준: 휴대폰 크기에서 주민을 누르면 지금 하는 일과 이유가 보인다.
// PAGE_URL을 주면 배포된 페이지를 확인하고, 없으면 이 저장소의 파일을 띄워 확인한다.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { serve } from '../scripts/serve.mjs';
import { historyBook, lifeOf } from '../src/sim/history.js';
import { createVillage, explain, run } from '../src/sim/village.js';
import { SHIRTS } from '../src/ui/people.js';
import { HOMES, route, TILE } from '../src/ui/places.js';

const phone = (width, height) => ({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const PHONE = phone(390, 844);
// 브라우저 막대가 차지하는 높이를 뺀 실제 크기들도 본다
const PHONES = [PHONE, phone(390, 664), phone(375, 553), phone(360, 640), phone(740, 340), phone(844, 340)];
let browser;
let server;
let base;

before(async () => {
  if (!process.env.PAGE_URL) server = await serve();
  base = process.env.PAGE_URL ?? `http://127.0.0.1:${server.address().port}/tiny-village/`;
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  server?.close();
});

async function open(options = PHONE, query = '?seed=1') {
  const page = await browser.newPage(options);
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('request', (r) => r.url().startsWith('http') && !r.url().startsWith(new URL(base).origin) && problems.push(`외부 요청: ${r.url()}`));
  await page.goto(new URL(query, base).href);
  await page.waitForFunction(() => window.tinyVillage);
  return { page, problems };
}
const state = (page) => page.evaluate(() => window.tinyVillage.state);
const speed = (page, value) => page.locator(`[data-speed="${value}"]`).click();
const hours = (v) => (v.day - 1) * 24 + v.hour - v.config.startHour;

/** 주민의 옷 색이 그 자리에 실제로 칠해져 있는지. 계산한 위치와 그린 위치가 어긋나면 잡는다 */
const shirtPixels = (page, r) =>
  page.evaluate(({ id, color }) => {
    const canvas = document.getElementById('village');
    const box = canvas.getBoundingClientRect();
    const scale = canvas.width / box.width;
    const at = window.tinyVillage.whereIs(id);
    const { zoom } = window.tinyVillage.view;
    const size = Math.round(18 * scale * zoom); // 확대해도 마을의 같은 넓이를 본다
    const { data } = canvas.getContext('2d').getImageData((at.x - box.left) * scale - size / 2, (at.y - box.top) * scale - size / 2, size, size);
    let count = 0;
    for (let i = 0; i < data.length; i += 4) if (color.every((c, k) => data[i + k] === c)) count++;
    return count / ((canvas.width / 320) * zoom) ** 2; // 화면 크기와 상관없이 원래 그림의 픽셀 수로
  }, { id: r.id, color: [1, 3, 5].map((i) => parseInt(SHIRTS[r.id][0].slice(i, i + 2), 16)) });

async function tapEveryone(page, { daylight = false } = {}) {
  const v = await state(page);
  const tapped = [];
  for (const r of v.residents.filter((one) => one.alive)) {
    const at = await page.evaluate((id) => window.tinyVillage.whereIs(id), r.id);
    await page.touchscreen.tap(at.x, at.y);
    if (daylight && !['eat', 'sleep'].includes(r.task.kind)) assert.ok((await shirtPixels(page, r)) > 6, `${r.name}: 누른 자리에 그려져 있지 않다`);
    const now = page.getByTestId('now');
    assert.equal(await now.textContent(), explain(r));
    assert.equal(await page.locator('#resident .name b').textContent(), r.name);
    const box = await now.boundingBox();
    assert.ok(box.y >= 0 && box.y + box.height <= page.viewportSize().height, `${r.name}: 문장이 화면 밖에 있다`);
    tapped.push(r.place);
  }
  return tapped;
}

test('휴대폰 크기 화면에서 주민을 누르면 지금 하는 일과 이유가 보인다', async () => {
  await Promise.all(PHONES.map(async (size) => {
    const { page, problems } = await open(size);
    await speed(page, 0);
    await page.evaluate(() => scrollTo(0, 0));
    assert.equal((await tapEveryone(page)).length, 10);
    // 모두가 흩어져 일하는 한낮에도
    await speed(page, 10);
    await page.waitForFunction(() => window.tinyVillage.state.hour >= 10);
    await speed(page, 0);
    await page.waitForTimeout(100);
    assert.equal(await page.evaluate(() => scrollY), 0);
    assert.ok((await tapEveryone(page, { daylight: true })).some((place) => place !== 'home'));
    const { width, height } = size.viewport;
    if (process.env.SHOTS) {
      mkdirSync(process.env.SHOTS, { recursive: true });
      await page.screenshot({ path: `${process.env.SHOTS}/phone-${width}x${height}.png` });
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), '가로로 넘친다');
    // 빈 땅을 누르면 선택이 풀린다
    await page.locator('#village').tap({ position: { x: 150, y: 4 } });
    assert.match(await page.locator('#resident').textContent(), /주민을 눌러 보세요/);
    assert.deepEqual(problems, []);
    await page.close();
  }));
});

test('목록까지 내려가서 이름을 눌러도 문장이 보인다', async () => {
  for (const size of [phone(390, 664), phone(844, 340)]) {
    const { page } = await open(size);
    await speed(page, 0);
    const name = page.locator('#people button').last();
    await name.scrollIntoViewIfNeeded();
    // 가로 화면에서는 고른 주민 칸이 위에 붙어 있다. 그 밑에 가려 누를 수 없는 곳까지는 내리지 않는다
    const room = await name.evaluate((button) => {
      const panel = document.getElementById('resident').getBoundingClientRect();
      const { top } = button.getBoundingClientRect();
      return panel.top < top ? top - panel.bottom : 120;
    });
    await page.evaluate((by) => scrollBy(0, Math.min(120, by)), room);
    const before = await name.boundingBox();
    await name.tap();
    const now = await page.getByTestId('now').boundingBox();
    assert.ok(now.y >= 0 && now.y + now.height <= size.viewport.height, '문장이 화면 밖에 있다');
    assert.ok(Math.abs((await name.boundingBox()).y - before.y) < 2, '누르는 순간 목록이 밀린다');
    await page.close();
  }
});

test('남이 부엌을 드나들어도 요리하던 사람은 제자리에 있다', async () => {
  const { page } = await open();
  await speed(page, 10);
  const moved = await page.evaluate(async () => {
    const seen = new Map();
    const found = [];
    let arrivals = 0;
    let crowd = 0;
    while (window.tinyVillage.state.day < 5) {
      await new Promise((next) => setTimeout(next, 30));
      const v = window.tinyVillage.state;
      const cooks = v.residents.filter((r) => r.place === 'kitchen' && r.task.kind === 'work');
      if (cooks.length > crowd && crowd > 0) arrivals++;
      crowd = cooks.length;
      for (const r of v.residents) {
        if (!cooks.includes(r)) { seen.delete(r.id); continue; }
        const at = window.tinyVillage.whereIs(r.id);
        const was = seen.get(r.id);
        // 막 도착한 첫 시간은 빼고, 이어서 일하는 동안만 본다
        if (was && v.hour !== was.since && was.at && Math.hypot(at.x - was.at.x, at.y - was.at.y) > 0.5) found.push(`${v.day}일 ${v.hour}시 ${r.name}`);
        seen.set(r.id, { since: was?.since ?? v.hour, at: was && v.hour !== was.since ? at : null });
      }
    }
    return { found, arrivals };
  });
  assert.ok(moved.arrivals > 0, '다른 요리사가 오는 경우를 보지 못했다');
  assert.deepEqual(moved.found, []);
  await page.close();
});

test('한자리에 머무는 주민은 움직이지 않고, 집에 있는 주민은 자기 집에 있다', async () => {
  assert.equal(route(HOMES[0], HOMES[0]).length, 1);
  const { page } = await open();
  await speed(page, 10);
  await page.waitForFunction(() => window.tinyVillage.state.hour >= 9);
  await speed(page, 1);
  const samples = [];
  for (let i = 0; i < 30; i++) {
    samples.push(await page.evaluate(() => ({ v: window.tinyVillage.state, at: window.tinyVillage.state.residents.map((r) => window.tinyVillage.whereIs(r.id)) })));
    await page.waitForTimeout(200);
  }
  let stayed = 0;
  for (const r of samples[0].v.residents) {
    for (let i = 1; i < samples.length; i++) {
      const [a, b] = [samples[i - 1], samples[i]];
      const before = samples.slice(0, i).findLast((s) => s.v.hour !== b.v.hour)?.v.residents[r.id];
      if (b.v.residents[r.id].task.kind !== 'work' || before?.task.kind !== 'work' || a.v.hour !== b.v.hour) continue;
      stayed++;
      assert.deepEqual(a.at[r.id], b.at[r.id], `${r.name}이(가) 일하면서 미끄러진다`);
    }
  }
  assert.ok(stayed > 10, `${stayed}번만 확인했다`);
  await speed(page, 10);
  await page.waitForFunction(() => window.tinyVillage.state.hour >= 23);
  await page.waitForTimeout(100);
  await speed(page, 0);
  const box = await page.locator('#village').boundingBox();
  for (const r of (await state(page)).residents.filter((one) => one.task.kind === 'sleep')) {
    const at = await page.evaluate((id) => window.tinyVillage.whereIs(id), r.id);
    // 식구가 여럿이면 집 안에 나란히 있으므로, 자기 집의 벽 안인지를 본다 (집의 너비는 44픽셀)
    assert.ok(Math.abs((at.x - box.x) / (box.width / 320) - HOMES[r.home].x * TILE) < 22);
    assert.ok(Math.abs((at.y - box.y) / (box.width / 320) - (HOMES[r.home].y * TILE - 22)) < 22);
  }
  await page.close();
});

test('큰 소식은 지도에 뜨고, 지금 궁금한 일을 누르면 그 사람의 꿈과 사이가 보인다', async () => {
  const { page, problems } = await open(phone(390, 664));
  const toast = page.locator('#toast');
  await toast.waitFor({ state: 'visible' });
  const v = await state(page);
  assert.ok(v.events.some((e) => v.day === e.day));
  assert.ok(v.events.map((e) => e.text).includes(await toast.textContent()));
  await speed(page, 0);
  const question = page.locator('#questions button').first();
  assert.match(await question.textContent(), /요\?$/);
  await question.tap();
  const name = await page.locator('#resident .name b').textContent();
  assert.ok((await question.textContent()).includes(name));
  assert.match(await page.locator('#details').textContent(), /꿈/);
  assert.match(await page.locator('#details').textContent(), /친구|앙숙|단짝/);
  // 아주 빨리 감아도 소식은 계속 뜬다
  await speed(page, 'max');
  await page.waitForTimeout(4500);
  assert.ok(await toast.isVisible());
  await speed(page, 0);
  // 멈춰 두면 잠시 뒤 걷혀 지도를 가리지 않는다
  await toast.waitFor({ state: 'hidden', timeout: 6000 });
  assert.deepEqual(problems, []);
  await page.close();
});

test('세월이 흐르면 아이와 가족이 화면에 보이고, 늘어난 주민도 모두 누를 수 있다', async () => {
  const { page, problems } = await open(phone(390, 664));
  await page.locator('#people button', { hasText: '아이' }).first().tap();
  assert.match(await page.locator('#resident .name').textContent(), /아이, \d+살$/);
  await page.locator('#details .family button', { hasText: '어머니' }).tap();
  const mother = (await state(page)).residents.find((r) => r.expecting !== null);
  assert.equal(await page.locator('#resident .name b').textContent(), mother.name);
  assert.match(await page.locator('#details .family').textContent(), /남편.*(아들|딸)/);
  // 태어난 아기가 눈앞에서 목록과 집에 나타난다
  await speed(page, 'max');
  await page.waitForFunction(() => document.querySelector('#people').textContent.includes('아기'), null, { timeout: 20000 });
  // 두 해 남짓 흘러도 목록과 지도가 살아 있는 사람과 맞는다
  await page.waitForFunction(() => window.tinyVillage.state.day > 600, null, { polling: 500, timeout: 90000 });
  await speed(page, 0);
  await page.evaluate(() => scrollTo(0, 0));
  const living = (await state(page)).residents.filter((r) => r.alive);
  assert.equal(await page.locator('#people button').count(), living.length);
  assert.equal(await page.locator('#people-title').textContent(), `주민 ${living.length}명`);
  assert.equal((await tapEveryone(page)).length, living.length);
  assert.deepEqual(problems, []);
  await page.close();
});

test('상인을 구경하는 주민을 누를 수 있고, 흉년이 들면 날짜 옆과 소식에 계속 보인다', async () => {
  await Promise.all([phone(390, 664), phone(740, 340)].map(async (size) => {
    const { page, problems } = await open(size, '?seed=2'); // 사흘째에 상인이 오고 첫 달에 흉년이 드는 마을
    assert.ok(await page.locator('#trouble').isHidden());
    await speed(page, 10);
    await page.waitForFunction(() => window.tinyVillage.state.residents.some((r) => r.task.kind === 'browse'), null, { polling: 20, timeout: 30000 });
    await speed(page, 0);
    await page.evaluate(() => scrollTo(0, 0));
    await tapEveryone(page);
    await speed(page, 'max');
    await page.waitForFunction(() => window.tinyVillage.state.day >= (window.tinyVillage.state.trials[0]?.start ?? 1e9) + 8);
    await speed(page, 0);
    await page.evaluate(() => scrollTo(0, 0));
    const v = await state(page);
    const [t] = v.trials;
    assert.equal(await page.locator('#trouble').textContent(), v.day < t.until ? `흉년 ${v.day - t.start + 1}일째` : '흉년에서 회복 중');
    const [chip, when] = [await page.locator('#trouble').boundingBox(), await page.locator('#when').boundingBox()];
    assert.ok(chip.x + chip.width <= when.x || chip.y + chip.height <= when.y + 1, '흉년 표시가 날짜와 겹친다');
    assert.match(await page.locator('#news .famine').first().textContent(), /흉년/);
    await tapEveryone(page);
    if (process.env.SHOTS) {
      mkdirSync(process.env.SHOTS, { recursive: true });
      await page.screenshot({ path: `${process.env.SHOTS}/famine-${size.viewport.width}.png` });
    }
    assert.deepEqual(problems, []);
    await page.close();
  }));
});

test('역사책을 펼치면 연표가 보이고, 100년까지 넘기면 화면 없이 돌린 100년과 같은 역사가 적힌다', async () => {
  const { page, problems } = await open(phone(390, 664));
  const book = page.locator('#book');
  await page.locator('#open-book').tap();
  assert.match(await page.locator('#book-title').textContent(), /첫해/);
  // 펼친 동안 마을은 멈춰 있다
  const opened = hours(await state(page));
  await page.waitForTimeout(2500);
  assert.equal(hours(await state(page)), opened);
  // 넘기다 멈추면 거기까지의 역사가 보인다
  await page.locator('#skip-century').tap();
  await page.waitForFunction(() => window.tinyVillage.state.day > 1000, null, { polling: 200, timeout: 60000 });
  assert.equal(await page.evaluate(() => document.activeElement.id), 'skip-stop');
  await page.locator('#skip-stop').tap();
  await page.locator('#skip-century').waitFor({ state: 'visible' });
  assert.ok((await state(page)).day < 36001);
  await page.locator('#skip-century').tap();
  await page.waitForFunction(() => document.getElementById('book-title').textContent === '마을 100년의 역사' && document.getElementById('skipping').hidden, null, { polling: 500, timeout: 240000 });
  const seen = await state(page);
  assert.equal(seen.day, 36001);
  const expected = historyBook(run(createVillage(1), hours(seen)));
  assert.equal(await page.locator('#book-summary').textContent(), expected.summary);
  assert.equal(await page.locator('#book-lines section').count(), 10);
  const lines = () => page.locator('#book-lines li > span').allTextContents();
  assert.deepEqual(await lines(), expected.lines.filter((e) => e.big).map((e) => e.text));
  if (process.env.SHOTS) {
    mkdirSync(process.env.SHOTS, { recursive: true });
    await page.screenshot({ path: `${process.env.SHOTS}/history.png` });
  }
  await page.locator('[data-lines="all"]').tap();
  assert.deepEqual(await lines(), expected.lines.map((e) => e.text));
  // 그래프의 한가운데를 누르면 그해의 주민 수를 알려 준다
  await page.locator('#book-chart svg').tap();
  const [, folk, year] = (await page.locator('#book-point').textContent()).match(/^(\d+)명 (\d+)년/);
  assert.equal(Number(folk), expected.folk[year - 1].count);
  assert.ok(await book.evaluate((box) => box.scrollWidth <= box.clientWidth), '가로로 넘친다');
  // 닫으면 마을은 그날부터 다시 흐르고, 주민을 모두 누를 수 있다
  await page.locator('#book-close').tap();
  await page.waitForTimeout(100);
  assert.ok(await page.locator('#toast').isHidden(), '건너뛰기 전의 소식이 지도에 남아 있다');
  await speed(page, 0);
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(100);
  assert.equal((await tapEveryone(page)).length, seen.residents.filter((r) => r.alive).length);
  await speed(page, 1);
  const before = hours(await state(page));
  await page.waitForFunction((was) => (window.tinyVillage.state.day - 1) * 24 + window.tinyVillage.state.hour > was + 8, before, { polling: 200, timeout: 20000 });
  assert.deepEqual(problems, []);
  await page.close();
});

/** 지금 지도가 얼마나 확대되어 있는지. 두 집 사이의 화면 거리로 잰다 */
const zoomOf = (page) => page.evaluate(() => window.tinyVillage.view.zoom);

test('따라가기를 누르면 그 주민이 화면 가운데 크게 보이고, 확대된 채로도 누른 사람이 골라진다', async () => {
  const { page, problems } = await open(phone(390, 664));
  await speed(page, 10);
  await page.waitForFunction(() => window.tinyVillage.state.hour >= 10);
  await speed(page, 0);
  const worker = (await state(page)).residents.find((r) => r.task.kind === 'work');
  const tap = async () => {
    const at = await page.evaluate((id) => window.tinyVillage.whereIs(id), worker.id);
    await page.touchscreen.tap(at.x, at.y);
    return at;
  };
  await tap();
  await page.locator('#follow').tap();
  await page.waitForFunction(() => window.tinyVillage.view.zoom > 2.2);
  await page.waitForTimeout(1200);
  const map = await page.locator('#village').boundingBox();
  const at = await tap();
  assert.ok(at.x > map.x && at.x < map.x + map.width && at.y > map.y && at.y < map.y + map.height, '따라가는 주민이 화면 밖에 있다');
  assert.equal(await page.locator('#resident .name b').textContent(), worker.name);
  await page.waitForTimeout(100);
  assert.ok((await shirtPixels(page, worker)) > 6, '확대한 자리에 그려져 있지 않다');
  await page.locator('#follow').tap();
  await page.waitForFunction(() => window.tinyVillage.view.zoom === 1);
  assert.deepEqual(problems, []);
  await page.close();
});

test('1배속에서 사건이 나면 다가가고, 자동 확대를 끄면 그대로 있다', async () => {
  await Promise.all([true, false].map(async (on) => {
    const { page, problems } = await open(phone(390, 664), '?seed=35'); // 첫날 저녁에 다툼이 나는 마을
    if (!on) await page.locator('#auto').tap();
    await speed(page, 10);
    await page.waitForFunction(() => window.tinyVillage.state.hour >= 16, null, { polling: 20 });
    await speed(page, 1);
    let most = 1;
    for (let i = 0; i < 40; i++) {
      most = Math.max(most, await zoomOf(page));
      await page.waitForTimeout(200);
    }
    if (on) {
      // 장면이 끝나 마을 전체로 돌아온 뒤에 멈추면, 끝난 장면으로 되돌아가지 않는다
      await page.waitForFunction(() => window.tinyVillage.view.zoom === 1, null, { timeout: 15000 });
      await speed(page, 0);
      await page.waitForTimeout(800);
      assert.equal(await zoomOf(page), 1);
    }
    assert.ok(on ? most > 1.5 : most === 1, `자동 확대 ${on}: ${most}배까지 다가갔다`);
    assert.deepEqual(problems, []);
    await page.close();
  }));
});

test('따라가기 단추는 글자가 바뀌는 동안에도 제자리에 남아 눌린다', async () => {
  const { page } = await open({ viewport: { width: 1200, height: 800 } });
  await page.locator('#people button').first().click();
  await speed(page, 10);
  await page.locator('#follow').focus();
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'follow');
  await page.locator('#follow').click({ delay: 300 });
  assert.equal(await page.locator('#follow').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('[data-speed="1"]').getAttribute('aria-pressed'), 'true');
  await page.close();
});

test('결말을 맞혀 보면 점수가 남고, 마을의 역사는 달라지지 않는다', async () => {
  const { page, problems } = await open(phone(390, 664), '?seed=2'); // 둘째 날부터 맞혀 볼 일이 있는 마을
  await speed(page, 10);
  await page.locator('.bet button').first().waitFor({ state: 'visible', timeout: 25000 });
  await speed(page, 0);
  await page.locator('.bet button').first().tap();
  assert.match(await page.locator('.bet').first().textContent(), /^내 예상: /);
  await speed(page, 'max');
  await page.waitForFunction(() => /1번 가운데 [01]번/.test(document.getElementById('score').textContent));
  await speed(page, 0);
  const seen = await state(page);
  assert.deepEqual(seen, run(createVillage(2), hours(seen)));
  assert.deepEqual(problems, []);
  await page.close();
});

test('모두 잠든 밤은 1배속에서도 빨리 지나간다', async () => {
  const { page } = await open();
  await speed(page, 10);
  await page.waitForFunction(() => window.tinyVillage.state.residents.every((r) => r.task.kind === 'sleep'), null, { polling: 20 });
  await speed(page, 1);
  const start = hours(await state(page));
  await page.waitForTimeout(1500);
  assert.ok(hours(await state(page)) - start >= 2);
  await page.close();
});

test('멈춤, 1배속, 10배속, 최대 속도가 실제로 다르게 흐른다', async () => {
  const { page, problems } = await open();
  const passed = {};
  for (const value of ['0', '1', '10', 'max']) {
    await speed(page, value);
    const start = hours(await state(page));
    await page.waitForTimeout(2300);
    passed[value] = hours(await state(page)) - start;
    assert.equal(await page.locator(`[data-speed="${value}"]`).getAttribute('aria-pressed'), 'true');
  }
  assert.equal(passed['0'], 0);
  assert.ok(passed['1'] >= 1 && passed['1'] <= 2, `1배속: ${passed['1']}시간`);
  assert.ok(passed['10'] >= 7 && passed['10'] <= 14, `10배속: ${passed['10']}시간`);
  assert.ok(passed.max > 200, `최대: ${passed.max}시간`);
  assert.deepEqual(problems, []);
  await page.close();
});

test('화면에서 본 역사는 화면 없이 돌린 역사와 같고, 시드를 다시 넣으면 되풀이된다', async () => {
  const { page, problems } = await open({ viewport: { width: 1200, height: 800 } });
  const play = async () => {
    await speed(page, 'max');
    await page.waitForTimeout(600);
    await speed(page, 0);
    const seen = await state(page);
    assert.ok(hours(seen) > 50);
    assert.deepEqual(seen, run(createVillage(seen.seed), hours(seen)));
    return seen;
  };
  await page.fill('#seed', '77');
  await page.click('#seed-form [type=submit]');
  assert.equal((await play()).seed, 77);
  await page.click('#next-seed');
  assert.equal((await play()).seed, 78);
  await page.fill('#seed', '77');
  await page.press('#seed', 'Enter');
  assert.equal((await play()).seed, 77);
  await page.fill('#seed', '가나다');
  await page.press('#seed', 'Enter');
  assert.match(await page.locator('#seed-error').textContent(), /숫자/);
  assert.deepEqual(problems, []);
  await page.close();
});

const arrived = (page) => page.waitForFunction(() => document.querySelector('[data-speed="1"]').getAttribute('aria-pressed') === 'true', null, { timeout: 30000 });

test('다음 사건을 누르면 볼거리가 생긴 시각에 멈추고, 따라가는 중이면 그 주민의 일을 찾는다', async () => {
  const { page, problems } = await open(phone(390, 664), '?seed=11');
  const at = [];
  for (let i = 0; i < 3; i++) {
    await page.locator('[data-speed="seek"]').tap();
    await arrived(page);
    await speed(page, 0);
    at.push(hours(await state(page)));
  }
  assert.ok(at[0] > 0 && at[1] > at[0] && at[2] > at[1], `멈춘 시각: ${at}`);
  const before = await state(page);
  const hero = before.residents.find((r) => r.alive && r.job);
  await page.locator('#people button', { hasText: hero.name }).first().tap();
  await page.locator('#follow').tap();
  await page.locator('[data-speed="seek"]').tap();
  await arrived(page);
  await speed(page, 0);
  const seen = await state(page);
  const fresh = seen.events.filter((e) => e.day === seen.day && e.hour === seen.hour);
  const acting = ['quarrel', 'makeup', 'wed', 'feast'].includes(seen.residents[hero.id].task.kind);
  assert.ok(acting || fresh.some((e) => e.who === hero.id || e.other === hero.id), '따라가던 주민의 일이 아니다');
  assert.equal(await page.locator('#follow').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(seen, run(createVillage(11), hours(seen)), '건너가면 역사가 달라진다');
  assert.deepEqual(problems, []);
  await page.close();
});

test('계절이 바뀌면 풍경이 달라지고, 고른 주민의 지난날이 보인다', async () => {
  const { page, problems } = await open(phone(390, 664), '?seed=7');
  // 집과 길이 없는 풀밭 한 조각의 평균 색
  const grass = () => page.evaluate(() => {
    const canvas = document.getElementById('village');
    const unit = canvas.width / 320;
    const { data } = canvas.getContext('2d').getImageData(120 * unit, 262 * unit, 16 * unit, 10 * unit);
    const sum = [0, 0, 0];
    for (let i = 0; i < data.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += data[i + k];
    return sum.map((n) => Math.round(n / (data.length / 4)));
  });
  const colors = [];
  await speed(page, 'max');
  for (const day of [60, 150, 240, 330]) {
    await page.waitForFunction((d) => window.tinyVillage.state.day > d + 5, day, { polling: 30, timeout: 60000 });
    await page.waitForTimeout(100);
    colors.push(await grass());
  }
  await speed(page, 0);
  for (let i = 0; i < 4; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(...colors[i].map((c, k) => c - colors[j][k])) > 12, `${j}와 ${i}번째 계절이 비슷하다: ${JSON.stringify(colors)}`);
  const v = await state(page);
  const hero = v.chronicle.map((e) => v.residents[e.who]).find((r) => r.alive);
  await page.locator('#people button', { hasText: hero.name }).first().tap();
  const expected = lifeOf(v, hero.id).at(-1).text;
  assert.ok((await page.locator('.life li').first().textContent()).endsWith(expected));
  assert.deepEqual(problems, []);
  await page.close();
});

test('건너가다 그만두면 지나온 소식으로 되돌아가지 않고, 역사책을 넘기면 건너가기가 끝난다', async () => {
  const { page, problems } = await open(phone(390, 664), '?seed=1');
  const child = (await state(page)).residents.find((r) => r.name === '새벽'); // 큰일이 드문 아이라 오래 건너간다
  await page.locator('#people button', { hasText: child.name }).first().tap();
  const pressed = (value) => page.locator(`[data-speed="${value}"]`).getAttribute('aria-pressed');
  const seekLong = async (many) => {
    for (;;) {
      if ((await page.locator('#follow').getAttribute('aria-pressed')) === 'false') await page.locator('#follow').tap();
      const from = (await state(page)).day;
      await page.locator('[data-speed="seek"]').tap();
      await page.waitForFunction(([d]) => window.tinyVillage.state.day > d || document.querySelector('[data-speed="1"]').getAttribute('aria-pressed') === 'true', [from + many], { polling: 20 });
      if ((await pressed('seek')) === 'true') return;
    }
  };
  let quiet = 0;
  for (let i = 0; i < 6 && !quiet; i++) {
    await seekLong(12);
    await speed(page, 0);
    await page.locator('#follow').tap(); // 따라가기를 풀면 사건에 다가갈 수 있다
    await page.waitForFunction(() => window.tinyVillage.view.zoom === 1);
    const before = hours(await state(page));
    await speed(page, 1);
    await page.waitForFunction((h) => window.tinyVillage.state.hour !== h, (await state(page)).hour, { polling: 20 });
    await page.waitForTimeout(500);
    const v = await state(page);
    const zoom = await zoomOf(page);
    await speed(page, 0);
    const busy = v.residents.some((r) => r.alive && ['quarrel', 'makeup', 'wed', 'feast'].includes(r.task.kind)) || v.events.some((e) => hours({ ...v, day: e.day, hour: e.hour }) > before);
    if (busy) continue; // 마침 새 일이 벌어졌다면 다가가는 것이 맞다
    quiet++;
    assert.equal(zoom, 1, '지나온 소식에 다가갔다');
  }
  assert.ok(quiet);
  await seekLong(3);
  await page.locator('#open-book').tap();
  await page.locator('#skip-decade').tap();
  await page.locator('#skips').waitFor({ state: 'visible', timeout: 30000 });
  await page.locator('#book-close').tap();
  assert.equal(await pressed('1'), 'true');
  await page.waitForTimeout(300);
  assert.doesNotMatch(await page.locator('#toast').textContent(), /별일/);
  assert.deepEqual(problems, []);
  await page.close();
});
