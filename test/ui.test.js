// 화면 기준: 휴대폰 크기에서 주민을 누르면 지금 하는 일과 이유가 보인다.
// PAGE_URL을 주면 배포된 페이지를 확인하고, 없으면 이 저장소의 파일을 띄워 확인한다.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { serve } from '../scripts/serve.mjs';
import { createVillage, explain, run } from '../src/sim/village.js';

const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
let browser;
let server;
let base;

before(async () => {
  if (!process.env.PAGE_URL) server = await serve();
  base = process.env.PAGE_URL ?? `http://127.0.0.1:${server.address().port}/`;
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

async function tapEveryone(page) {
  const v = await state(page);
  const tapped = [];
  for (const r of v.residents.filter((one) => one.alive)) {
    const at = await page.evaluate((id) => window.tinyVillage.whereIs(id), r.id);
    await page.touchscreen.tap(at.x, at.y);
    const now = page.getByTestId('now');
    assert.equal(await now.textContent(), explain(r));
    assert.equal(await page.locator('#resident .name b').textContent(), r.name);
    const box = await now.boundingBox();
    assert.ok(box.y >= 0 && box.y + box.height <= 844, `${r.name}: 문장이 화면 밖에 있다`);
    tapped.push(r.place);
  }
  return tapped;
}

test('휴대폰 크기 화면에서 주민을 누르면 지금 하는 일과 이유가 보인다', async () => {
  const { page, problems } = await open();
  await speed(page, 0);
  assert.equal((await tapEveryone(page)).length, 10);
  // 모두가 흩어져 일하는 한낮에도
  await speed(page, 10);
  await page.waitForFunction(() => window.tinyVillage.state.hour >= 10);
  await speed(page, 0);
  assert.ok((await tapEveryone(page)).some((place) => place !== 'home'));
  if (process.env.SHOTS) {
    mkdirSync(process.env.SHOTS, { recursive: true });
    await page.screenshot({ path: `${process.env.SHOTS}/phone.png` });
  }
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), '가로로 넘친다');
  // 빈 땅을 누르면 선택이 풀린다
  await page.locator('#village').tap({ position: { x: 190, y: 5 } });
  assert.match(await page.locator('#resident').textContent(), /주민을 눌러 보세요/);
  assert.deepEqual(problems, []);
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
