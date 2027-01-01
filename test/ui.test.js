// 화면 기준: 휴대폰 크기에서 주민을 누르면 지금 하는 일과 이유가 보인다.
// PAGE_URL을 주면 배포된 페이지를 확인하고, 없으면 이 저장소의 파일을 띄워 확인한다.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { serve } from '../scripts/serve.mjs';
import { createVillage, explain, run } from '../src/sim/village.js';
import { SHIRTS } from '../src/ui/people.js';
import { HOMES, route, TILE } from '../src/ui/places.js';

const phone = (width, height) => ({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const PHONE = phone(390, 844);
// 브라우저 막대가 차지하는 높이를 뺀 실제 크기들도 본다
const PHONES = [PHONE, phone(390, 664), phone(375, 553), phone(360, 640)];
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
    const size = Math.round(18 * scale);
    const { data } = canvas.getContext('2d').getImageData((at.x - box.left) * scale - size / 2, (at.y - box.top) * scale - size / 2, size, size);
    let count = 0;
    for (let i = 0; i < data.length; i += 4) if (color.every((c, k) => data[i + k] === c)) count++;
    return count;
  }, { id: r.id, color: [1, 3, 5].map((i) => parseInt(SHIRTS[r.id][0].slice(i, i + 2), 16)) });

async function tapEveryone(page, { daylight = false } = {}) {
  const v = await state(page);
  const tapped = [];
  for (const r of v.residents.filter((one) => one.alive)) {
    const at = await page.evaluate((id) => window.tinyVillage.whereIs(id), r.id);
    await page.touchscreen.tap(at.x, at.y);
    if (daylight && !['eat', 'sleep'].includes(r.task.kind)) assert.ok((await shirtPixels(page, r)) > 20, `${r.name}: 누른 자리에 그려져 있지 않다`);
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
    assert.ok(Math.abs((at.x - box.x) / (box.width / 320) - HOMES[r.id].x * TILE) < 2);
  }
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
