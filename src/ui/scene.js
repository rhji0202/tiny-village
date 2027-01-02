// 마을 장면. 마을 상태를 읽어서 그리기만 하고, 상태는 절대 바꾸지 않는다.
import { bubbles, headTop, looksOf, PERSON, personSheet, SHIRTS, stageOf, tools } from './people.js';
import { canvas, grain, rect } from './pixels.js';
import { ageOf, bondOf, housemates, isBaby, isFriend, TALKS } from '../sim/bonds.js';
import { inFamine, trouble } from '../sim/events.js';
import { along, CART, FIELD, GATE, HOMES, KITCHEN, MAP, PLAZA, POND, route, spot, STALLS, TABLE, TILE, TREES, WELL } from './places.js';
import { crop, drawGoods, ground, HOOKS, HOUSE, house, kitchen, KITCHEN_ART, STALL, stall, tokens, TREE, tree, WAGON, wagon, well } from './scenery.js';
import { seasonOf } from './seasons.js';

const INDOORS = new Set(['sleep', 'eat']);
const TOOL = { farmer: 'hoe', woodcutter: 'axe', cook: 'ladle' };
const SACK = { grain: ['#e3c27c', '#b98f45'], wood: ['#9a6b3c', '#6b4529'], food: ['#e9a75c', '#b8692f'] };
const MOVE_TIME = 0.25; // 걷기가 아닌 일을 할 때, 자리로 옮기는 데 쓰는 시간의 비율

export const WORLD = { w: MAP.w * TILE, h: MAP.h * TILE };

/** 밤의 어두움 0~1. hour는 소수까지 */
export function darkness(hour) {
  if (hour < 5 || hour >= 21) return 1;
  if (hour < 7) return (7 - hour) / 2;
  if (hour >= 18) return (hour - 18) / 3;
  return 0;
}

export function createScene(village) {
  const art = {
    stalls: Object.fromEntries(STALLS.map((s) => [s.good, stall(s.good)])),
    tokens: tokens(),
    wagon: wagon(),
    trader: personSheet({ id: 3, sex: 'm', job: 'trader', stage: 'adult', looks: { skin: 2, hair: 0 } }),
    tools: tools(),
    bubbles: bubbles(),
  };
  // 계절마다 달라지는 그림. 그 계절이 처음 왔을 때 그려 두고 다시 쓴다
  const seasons = [];
  const landOf = (season) => (seasons[season] ??= {
    ground: ground(season),
    houses: HOMES.map((_, i) => house(i, season)),
    kitchen: kitchen(season),
    trees: [0, 1, 2].map((kind) => tree(kind, season)),
    well: well(season),
  });
  /** 처마 밑에 걸린 것: 명인의 간판, 그리고 식구들이 간직한 물건 */
  const hung = (folk) => [...new Set([...folk.filter((r) => r.master && r.master === r.job).map((r) => r.job), ...folk.flatMap((r) => r.keepsakes.map((k) => k.name))])].slice(0, HOOKS.length);
  const sheets = new Map();
  const sheetOf = (r) => {
    const key = lookKey(r);
    if (!sheets.has(key)) sheets.set(key, personSheet({ ...r, stage: stageOf(ageOf(village, r)), looks: looksOf(village.residents, r) }));
    return sheets.get(key);
  };
  const lookKey = (r) => `${r.id}:${r.job}:${stageOf(ageOf(village, r))}`;
  const [low, g] = canvas(WORLD.w, WORLD.h);

  /** 집 안에서 하는 일인지. 아기와 앓아누운 사람은 쉴 때도 집 안에 있다 */
  const indoors = (r) => INDOORS.has(r.task.kind) || (r.task.kind === 'rest' && (r.ill !== null || isBaby(village, r)));

  // 화면에만 필요한 것: 이번 1시간 동안 누가 어디에서 어디로 움직이는지
  // 부엌 자리. 길을 나설 때 빈자리를 맡고, 떠날 때까지 지킨다. 남이 오가도 자리를 옮기지 않는다
  const seats = new Map();
  function reserveSeats() {
    const headed = (r) => r.alive && (r.task.kind === 'walk' ? r.task.to : r.place) === 'kitchen';
    for (const r of village.residents) if (!headed(r)) seats.delete(r.id);
    for (const r of village.residents) {
      if (!headed(r) || seats.has(r.id)) continue;
      const taken = new Set(seats.values());
      let seat = 0;
      while (taken.has(seat)) seat++;
      seats.set(r.id, seat);
    }
  }
  reserveSeats();

  // 살아 있는 사람마다 하나씩 갖는 번호. 떠난 사람의 번호는 다음 사람이 이어받아, 밭이나 장터의 자리가 모자라지 않는다
  const slots = new Map();
  const moves = [];
  function reserveSlots() {
    for (const r of village.residents) if (!r.alive) slots.delete(r.id);
    for (const r of village.residents) {
      if (!r.alive || slots.has(r.id)) continue;
      const taken = new Set(slots.values());
      let slot = 0;
      while (taken.has(slot)) slot++;
      slots.set(r.id, slot);
    }
  }
  reserveSlots();
  const family = (r) => housemates(village, r.home).indexOf(r);

  const weddingDay = () => village.wedding?.day === village.day && village.hour >= village.config.newsHour;
  const weddingTime = () => weddingDay() && village.residents[village.wedding.pair[0]].task.kind === 'wed';
  const partyDay = () => village.feast?.day === village.day && village.hour >= village.config.newsHour;
  const partyTime = () => partyDay() && village.hour >= village.config.feastStart;

  /** 장터에서 이야기하는 짝마다 서로 다른 자리를 준다 */
  const place = (r) => {
    const slot = slots.get(r.id) ?? 0;
    if (r.place === 'kitchen') return spot(r, r.task.kind, seats.get(r.id) ?? 0, slot);
    if (r.place === 'home') return spot(r, r.task.kind, family(r), slot);
    if (r.task.kind === 'wed') return spot(r, 'wed', village.wedding.pair.indexOf(r.id), slot);
    const pairs = village.residents.filter((o) => o.alive && TALKS.has(o.task.kind) && o.id < o.task.with).map((o) => o.id);
    const talking = TALKS.has(r.task.kind);
    return spot(r, talking ? (partyTime() ? 'party' : weddingTime() ? 'guest' : 'chat') : r.task.kind, talking ? pairs.indexOf(Math.min(r.id, r.task.with)) : 0, slot);
  };
  /** 새로 태어난 아이는 집에서, 이웃 마을에서 온 사람은 길목에서 나타난다 */
  function welcome(r) {
    const here = r.id >= village.config.startFolk.length && !r.parents.length ? GATE : place(r);
    moves[r.id] = { points: [here], end: here, walking: false, inside: indoors(r) };
  }
  village.residents.forEach(welcome);

  // 떠돌이 상인: 올 때는 길목에서 걸어 들어오고, 갈 때는 걸어 나간다
  let trader = village.trader ? { points: [CART] } : null;
  function planTrader() {
    if (village.trader) trader = { points: trader && !trader.leaving ? [CART] : route({ ...CART, x: -3 }, CART) };
    else trader = trader && !trader.leaving ? { points: route(CART, { ...CART, x: -3 }), leaving: true } : null;
  }
  function wagonAt(t) {
    const p = along(trader.points, t);
    return { x: p.x * TILE, y: p.y * TILE, moving: trader.points.length > 1, leaving: Boolean(trader.leaving) };
  }
  function drawTrader(t, clock) {
    const at = wagonAt(t);
    const [x, y] = [Math.round(at.x), Math.round(at.y)];
    const shake = at.moving ? Math.floor(clock * 8) % 2 : 0;
    g.fillStyle = 'rgba(30,30,20,0.25)';
    g.fillRect(x - 24, y - 2, 46, 4);
    g.save();
    // 나귀는 가는 쪽을 본다. 들어올 때는 오른쪽, 나갈 때와 서 있을 때는 왼쪽
    if (at.moving && !at.leaving) {
      g.translate(x, 0);
      g.scale(-1, 1);
      g.translate(-x, 0);
    }
    g.drawImage(art.wagon, x - WAGON.w / 2, y - WAGON.foot + shake);
    g.restore();
    const step = at.moving ? [1, 0, 2, 0][Math.floor(clock * 9) % 4] : 0;
    g.drawImage(art.trader[at.moving ? (at.leaving ? 'left' : 'right') : 'down'][step], x + (at.moving && !at.leaving ? -2 : -14), y - PERSON.foot + 4);
  }

  /** 오는 길을 보여 주지 않고 모두를 지금 있는 곳에 세운다 (최대 속도) */
  function settle() {
    reserveSeats();
    reserveSlots();
    for (const r of village.residents) {
      if (!r.alive) continue;
      if (!moves[r.id]) welcome(r);
      moves[r.id].end = r.task.kind === 'walk' ? spot(r, 'rest', r.place === 'home' ? family(r) : 0, slots.get(r.id)) : place(r);
    }
    plan();
    trader = village.trader ? { points: [CART] } : null;
  }

  let ready = false;
  /** 새로운 1시간이 시작될 때마다 부른다 */
  function plan() {
    reserveSeats();
    reserveSlots();
    if (ready) planTrader();
    ready = true;
    for (const r of village.residents) {
      if (!r.alive) continue;
      if (!moves[r.id]) welcome(r);
      const m = moves[r.id];
      const walking = r.task.kind === 'walk';
      const target = walking ? spot({ ...r, place: r.task.to }, 'rest', r.task.to === 'home' ? family(r) : seats.get(r.id), slots.get(r.id)) : place(r);
      m.points = route(m.end, target);
      m.walking = walking;
      m.inside = indoors(r);
      m.end = target;
    }
  }
  plan();

  /** 주민이 지금 있는 자리 (타일). 집 안에 있으면 inside */
  function locate(r, t) {
    const m = moves[r.id];
    const k = m.walking ? t : t / MOVE_TIME;
    const p = along(m.points, k);
    const still = m.points.length === 1;
    return { ...p, moving: !still && k < 1, inside: m.inside && (still || k >= 1) };
  }

  function person(r, t, clock, selected) {
    const p = locate(r, t);
    if (p.inside) return;
    const x = Math.round(p.x * TILE);
    const y = Math.round(p.y * TILE);
    const { kind } = r.task;
    const working = kind === 'work' && !p.moving;
    let { dir } = p;
    if (!p.moving) dir = TALKS.has(kind) ? (r.id < r.task.with ? 'right' : 'left') : kind === 'feast' ? (r.id % 2 ? 'up' : 'down') : kind === 'trade' ? 'up' : kind === 'browse' ? 'down' : kind === 'wed' ? (r.id === village.wedding.pair[0] ? 'right' : 'left') : working && r.job !== 'farmer' ? 'up' : 'down';
    const step = p.moving ? [1, 0, 2, 0][Math.floor(clock * 9 + r.id) % 4] : 0;

    g.fillStyle = 'rgba(30,30,20,0.25)';
    g.fillRect(x - 5, y - 1, 10, 2);
    g.fillRect(x - 4, y - 2, 8, 4);
    if (selected) {
      g.strokeStyle = '#fffdf6';
      g.lineWidth = 1;
      g.beginPath();
      g.ellipse(x, y, 9.5, 4.5, 0, 0, Math.PI * 2);
      g.stroke();
    }
    const lively = working || ((kind === 'quarrel' || kind === 'feast' || kind === 'play') && !p.moving);
    const top = y - PERSON.foot + (lively ? (Math.floor(clock * (kind === 'quarrel' || kind === 'play' ? 7 : 3) + r.id) % 2) : 0);
    // 팔러 가는 길이면 짐을 진다
    const load = Object.keys(SACK).filter((k) => k !== 'food' || r.job === 'cook').find((k) => r.goods[k] >= 3);
    const carry = p.moving && (r.task.to === 'market' || r.place === 'market') && load && r.job !== 'cook' ? load : null;
    const sack = () => {
      const side = dir === 'left' ? 5 : dir === 'right' ? -10 : -4;
      rect(g, '#2b2320', x + side - 1, top + 11, 8, 8);
      rect(g, SACK[carry][0], x + side, top + 12, 6, 6);
      rect(g, SACK[carry][1], x + side, top + 16, 6, 2);
    };
    if (carry && dir !== 'up') sack();
    g.drawImage(sheetOf(r)[dir][step], x - PERSON.w / 2, top);
    if (carry && dir === 'up') sack();
    if (working) {
      const swing = Math.floor(clock * 3 + r.id) % 2;
      g.save();
      g.translate(x + 7, top + 15);
      g.rotate(swing ? 0.9 : -0.25);
      g.drawImage(art.tools[TOOL[r.job]], -3, -8);
      g.restore();
      if (swing && r.job === 'woodcutter') for (let i = 0; i < 3; i++) rect(g, '#d9ab73', x + 8 + i * 2, top + 8 + ((i * 5) % 4), 1, 1);
    }
  }

  function emote(r, t, clock) {
    const p = locate(r, t);
    const { kind } = r.task;
    let icon = null;
    if (kind === 'sleep' && p.inside) icon = 'sleep';
    else if (r.hunger >= village.config.hungerCritical && kind !== 'eat') icon = 'hungry';
    else if (kind === 'quarrel') icon = 'angry';
    else if (kind === 'makeup' || kind === 'wed') icon = 'heart';
    else if (kind === 'chat' && !p.moving && isFriend(bondOf(village, r.id, r.task.with))) icon = 'heart';
    else if (kind === 'chat' && Math.floor(clock / 1.3 + (r.id < r.task.with ? 0 : 1)) % 2) icon = 'talk';
    else if (r.mulling && Math.floor(clock / 2 + r.id) % 3 === 0) icon = 'think';
    else if (r.ill) icon = 'ill';
    else if (kind === 'trade' && !p.moving) icon = 'coin';
    else if (kind === 'browse' && !p.moving) icon = 'wow';
    else if (kind === 'eat' && p.inside) icon = 'hungry';
    if (!icon) return;
    const lift = Math.round(Math.sin(clock * 2 + r.id));
    const y = p.inside ? p.y * TILE - 56 : p.y * TILE - PERSON.foot - 14 + headTop(stageOf(ageOf(village, r))) - 2;
    const [dx] = p.inside ? bed(r) : [0];
    g.drawImage(art.bubbles[icon], Math.round(p.x * TILE + dx) - 6, Math.round(y) + lift);
  }

  /** 집 안에서 이 식구를 가리키는 자리 (집 한가운데에서 떨어진 픽셀). 한집 식구를 따로 누를 수 있게 한다 */
  function bed(r) {
    const mates = housemates(village, r.home);
    const i = mates.indexOf(r);
    const columns = Math.min(3, mates.length);
    return [((i % columns) - (columns - 1) / 2) * 13, Math.floor(i / columns) * 11 - (mates.length > 3 ? 5 : 0)];
  }

  const awakeAtHome = (r, t) => r.alive && locate(r, t).inside && r.task.kind !== 'sleep';

  function smoke(x, y, clock, salt) {
    for (let i = 0; i < 4; i++) {
      const k = (clock * 0.35 + i / 4 + salt * 0.13) % 1;
      const size = 2 + Math.round(k * 4);
      g.fillStyle = `rgba(245,240,230,${0.55 * (1 - k)})`;
      g.fillRect(Math.round(x + Math.sin(k * 5 + salt) * 3 - size / 2), Math.round(y - k * 20), size, size);
    }
  }

  function glow(x, y, radius, strength) {
    const light = g.createRadialGradient(x, y, 0, x, y, radius);
    light.addColorStop(0, `rgba(255,190,90,${strength})`);
    light.addColorStop(1, 'rgba(255,160,60,0)');
    g.fillStyle = light;
    g.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  /** 잔칫상. 저녁이 되면 음식이 오른다 */
  function table(served) {
    const [x, y, w] = [Math.round(TABLE.x * TILE), Math.round(TABLE.y * TILE) - 8, Math.round(TABLE.w * TILE)];
    g.fillStyle = 'rgba(30,30,20,0.25)';
    g.fillRect(x + 1, y + 11, w - 2, 3);
    rect(g, '#2b2320', x - 1, y - 1, w + 2, 11);
    rect(g, '#f2ede0', x, y, w, 7);
    rect(g, '#c0564a', x, y + 7, w, 2);
    for (const leg of [x + 2, x + w - 5]) rect(g, '#6b4529', leg, y + 10, 3, 3);
    if (!served) return;
    for (let i = 0; i < 11; i++) {
      const at = x + 5 + i * 12;
      rect(g, '#8a5a2f', at, y + 2, 7, 3);
      rect(g, ['#e9a75c', '#d8503f', '#8fb64b'][i % 3], at + 1, y + 1, 5, 2);
    }
  }

  /** 혼례 날의 꽃 문. 그 아래에 두 사람이 선다 */
  function arch() {
    const [x, y] = [10 * TILE, 13 * TILE];
    for (const side of [-22, 20]) rect(g, '#7a5334', x + side, y - 30, 3, 32);
    for (let i = 0; i <= 14; i++) {
      const at = Math.round(x - 21 + i * 3);
      const up = Math.round(y - 30 - Math.sin((i / 14) * Math.PI) * 9);
      rect(g, '#4f8a3d', at - 1, up, 5, 4);
      rect(g, ['#f4a6b8', '#fff6d8', '#e0607a'][i % 3], at, up + (i % 2), 3, 3);
    }
  }

  /** 장터 위에 걸린 잔치 등불 */
  function lanterns(clock) {
    const [x, y, w] = [Math.round(PLAZA.x * TILE), Math.round(PLAZA.y * TILE) - 8, Math.round(PLAZA.w * TILE)];
    for (let i = 0; i <= w; i += 2) rect(g, '#5b4a3c', x + i, y + Math.round(Math.sin(((i % 40) / 40) * Math.PI) * 4), 2, 1);
    for (let i = 0; i < 8; i++) {
      const at = x + 10 + i * 20 - 2;
      const drop = y + 4 - (i % 2 ? 0 : 1) + Math.round(Math.sin(clock * 2 + i) * 0.6);
      rect(g, '#2b2320', at - 1, drop - 1, 7, 8);
      rect(g, ['#d8503f', '#eeb33b', '#2f9c8f'][i % 3], at, drop, 5, 6);
      rect(g, '#fff3c0', at + 2, drop + 2, 1, 2);
    }
  }

  /** t: 이번 1시간이 얼마나 지났는지 (0~1), clock: 움직임용 초 */
  function draw(t, clock, selectedId, showNight = true, speech = false, extra = null) {
    const { residents, market, config } = village;
    const people = residents.filter((r) => r.alive);
    g.imageSmoothingEnabled = false;
    const season = seasonOf(village.day);
    const land = landOf(season);
    g.drawImage(land.ground, 0, 0);

    for (let i = 0; i < 5; i++) {
      const k = (clock * 0.25 + i / 5) % 1;
      g.fillStyle = `rgba(230,246,250,${0.7 * Math.sin(k * Math.PI)})`;
      g.fillRect(Math.round(POND.x * TILE - 15 + grain(i, 1) * 26), Math.round(POND.y * TILE - 8 + i * 4), 5, 1);
    }

    // 앞뒤 순서대로: 발이 아래에 있을수록 나중에
    const things = [];
    const add = (y, paint) => things.push({ y, paint });
    TREES.forEach(([x, y], i) => add(y * TILE, () => g.drawImage(land.trees[y > 5 && i % 2 ? 1 : i % 3 === 1 ? 2 : 0], Math.round(x * TILE - TREE.w / 2), Math.round(y * TILE - TREE.foot))));
    HOMES.forEach((h, i) => {
      const folk = housemates(village, i);
      const [x, y] = [Math.round(h.x * TILE - HOUSE.w / 2), Math.round(h.y * TILE - HOUSE.foot)];
      add(h.y * TILE - 2, () => {
        g.drawImage(land.houses[i], x, y);
        hung(folk).forEach((name, k) => art.tokens[name] && g.drawImage(art.tokens[name], x + HOOKS[k][0], y + HOOKS[k][1]));
        const lit = folk.some((r) => awakeAtHome(r, t));
        for (const [wx, wy] of HOUSE.windows) {
          rect(g, lit ? '#ffdf82' : '#4f6b7c', x + wx, y + wy, 5, 5);
          rect(g, lit ? '#fff3c0' : '#7895a5', x + wx, y + wy, 2, 2);
          rect(g, '#5e3d25', x + wx + 2, y + wy, 1, 5);
        }
        if (folk.some((r) => r.ill?.plague)) {
          // 앓는 사람이 있는 집: 문에 붉은 천을 두른 금줄을 친다
          for (let i = 0; i < 16; i++) rect(g, '#e9dcc0', x + 14 + i, y + 29 + Math.round(Math.sin((i / 15) * Math.PI) * 2), 1, 1);
          for (const i of [2, 7, 12]) rect(g, '#d8503f', x + 14 + i, y + 30 + (i === 7 ? 2 : 1), 2, 4);
        }
        if (!folk.length) {
          // 빈집: 문과 창에 널을 댄다
          rect(g, '#5b4a3c', x + 18, y + 28, 8, 15);
          for (const [px, py, w] of [[16, 31, 12], [16, 37, 12], [8, 33, 8], [29, 33, 8]]) {
            rect(g, '#a5845c', x + px, y + py, w, 2);
            rect(g, '#7a5f40', x + px, y + py + 2, w, 1);
          }
        }
        if (folk.some((r) => r.task.kind === 'eat' && awakeAtHome(r, t))) smoke(x + HOUSE.chimney[0], y, clock, i);
      });
    });
    {
      const [x, y] = [Math.round(KITCHEN.x * TILE - KITCHEN_ART.w / 2), Math.round(KITCHEN.y * TILE - KITCHEN_ART.foot)];
      const cooking = people.some((r) => r.job === 'cook' && r.task.kind === 'work');
      add(KITCHEN.y * TILE - 2, () => {
        g.drawImage(land.kitchen, x, y);
        if (!cooking) return;
        const [fx, fy, , fh] = KITCHEN_ART.fire;
        for (let i = 0; i < 6; i++) {
          const tall = 4 + Math.round(3 * Math.abs(Math.sin(clock * 7 + i * 1.7)));
          rect(g, i % 2 ? '#f0a13a' : '#e0632e', x + fx + 1 + i * 2, y + fy + fh - tall, 2, tall);
        }
        rect(g, '#ffe08a', x + fx + 5, y + fy + fh - 3, 4, 3);
        smoke(x + KITCHEN_ART.chimney[0], y, clock, 3);
      });
    }
    for (const s of STALLS) {
      const [x, y] = [Math.round(s.x * TILE - STALL.w / 2), Math.round(s.y * TILE - STALL.foot)];
      add(s.y * TILE, () => {
        g.drawImage(art.stalls[s.good], x, y);
        drawGoods(g, s.good, Math.min(1, market.stock[s.good] / (config.goods[s.good].target * 2)), x + STALL.shelf[0], y + STALL.shelf[1]);
      });
    }
    add(POND.y * TILE + 42, () => g.drawImage(land.well, Math.round(WELL.x * TILE), Math.round(WELL.y * TILE)));
    const t0 = trouble(village);
    const dry = t0?.kind === 'famine' && village.day < t0.until; // 시들기 시작할 때부터 다시 여물 때까지
    for (let row = 0; row < 8; row++) {
      const y = Math.round((FIELD.y + 0.35) * TILE + row * 8);
      add(y, () => {
        for (let i = 0; i < 48; i++) {
          const x = Math.round(FIELD.x * TILE) + 3 + i * 6;
          const stage = Math.floor((village.day / 4 + grain(Math.floor(i / 8), row >> 1, 20) * 4) % 4);
          crop(g, x, y, stage, Math.sin(clock * 1.5 + i * 0.4 + row) > 0.4 ? 1 : 0, dry && (inFamine(village) || (i * 7 + row) % 3 === 0));
        }
      });
    }
    const party = partyDay();
    if (party) {
      add(TABLE.y * TILE, () => table(village.hour >= config.feastStart - 1));
      add(PLAZA.y * TILE + 70, () => lanterns(clock));
    }
    if (weddingDay()) {
      if (!party) add(PLAZA.y * TILE + 70, () => lanterns(clock));
      add(12.9 * TILE, arch);
    }
    if (trader) add(wagonAt(t).y, () => drawTrader(t, clock));
    for (const r of people) add(locate(r, t).y * TILE, () => person(r, t, clock, r.id === selectedId));
    const gloom = showNight ? darkness(village.hour + t) : 0;
    extra?.critters.place(add, g, clock, gloom > 0.6);
    things.sort((a, b) => a.y - b.y).forEach((thing) => thing.paint());

    // 최대 속도에서는 낮밤이 번쩍이지 않게 늘 낮으로 그린다
    const night = gloom;
    if (night > 0) {
      g.fillStyle = `rgba(24,28,78,${0.56 * night})`;
      g.fillRect(0, 0, WORLD.w, WORLD.h);
      g.globalCompositeOperation = 'lighter';
      HOMES.forEach((h, i) => housemates(village, i).some((r) => awakeAtHome(r, t)) && glow(h.x * TILE, h.y * TILE - 10, 30, 0.5 * night));
      if (party) for (let i = 0; i < 8; i++) glow(PLAZA.x * TILE + 10 + i * 20, PLAZA.y * TILE, 24, 0.5 * night);
      for (const s of STALLS) glow(s.x * TILE, s.y * TILE - 14, 34, 0.34 * night);
      if (people.some((r) => r.job === 'cook' && r.task.kind === 'work')) glow(KITCHEN.x * TILE - 13, KITCHEN.y * TILE - 6, 34, 0.5 * night);
      g.globalCompositeOperation = 'source-over';
    }
    for (const r of people) if (!speech || !r.task.say) emote(r, t, clock); // 말풍선에 글이 나오면 그림은 뺀다
    extra?.critters.fly(g, clock, gloom, season);
    extra?.effects.draw(g);
    return low;
  }

  /** 주민을 누르는 자리의 중심 (월드 픽셀). 집 안이면 집 한가운데 */
  function center(r, t) {
    const p = locate(r, t);
    const [dx, dy] = p.inside ? bed(r) : [0, 0];
    const tall = { small: 7, teen: 9 }[stageOf(ageOf(village, r))] ?? 11; // 몸 한가운데의 높이
    return { x: p.x * TILE + dx, y: p.y * TILE - (p.inside ? 22 : tall) + dy, tall, inside: p.inside };
  }

  /** (x, y)에서 reach 안에 있는 가장 가까운 주민. 이미 고른 사람의 집을 다시 누르면 다음 식구를 고른다 */
  function pick(x, y, t, reach, selectedId = null) {
    let best = null;
    for (const r of village.residents) {
      if (!r.alive) continue;
      const c = center(r, t);
      const d = Math.hypot(c.x - x, c.y - y);
      if (d <= Math.max(reach, c.inside ? 20 : 0) && (!best || d < best.d)) best = { r, d };
    }
    if (!best || best.r.id !== selectedId || !locate(best.r, t).inside) return best?.r ?? null;
    const mates = housemates(village, best.r.home).filter((r) => locate(r, t).inside);
    return mates[(mates.indexOf(best.r) + 1) % mates.length];
  }

  function portrait(r) {
    const [img, p] = canvas(16, 16);
    p.drawImage(sheetOf(r).down[0], 0, -headTop(stageOf(ageOf(village, r))));
    return img.toDataURL();
  }

  /** 떠돌이 상인의 수레 한가운데 (월드 픽셀). 없으면 null */
  function wagonCenter(t) {
    if (!trader) return null;
    const at = wagonAt(t);
    return { x: at.x, y: at.y - 14 };
  }

  return { lookKey, wagonCenter, weddingTime, partyTime, plan, settle, draw, pick, center, portrait, shirt: (r) => SHIRTS[r.id % SHIRTS.length][0] };
}
