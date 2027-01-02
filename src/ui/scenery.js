// 환경과 건물 그림. 바닥은 한 번만 그려 두고, 건물과 나무는 앞뒤 순서에 맞춰 사람과 함께 그린다.
import { blob, canvas, grain, outline, rect, stamp } from './pixels.js';
import { FIELD, HOMES, KITCHEN, MAP, PLAZA, POND, ROADS, TILE } from './places.js';
import { AUTUMN, LAND, LEAVES, SUMMER, WINTER } from './seasons.js';

const LINE = '#33281f';
const px = (t) => Math.round(t * TILE);

export function ground(season = SUMMER) {
  const { grass, forest, litter, count } = LAND[season];
  const [img, g] = canvas(MAP.w * TILE, MAP.h * TILE);
  const { width: W, height: H } = img;
  rect(g, grass[0], 0, 0, W, H);
  // 풀밭의 얼룩과 풀잎
  for (let y = 0; y < H; y += 4) for (let x = 0; x < W; x += 4) {
    const n = grain(x >> 4, y >> 4, 1) * 0.6 + grain(x, y, 2) * 0.4;
    if (n > 0.68) rect(g, grass[1], x, y, 4, 4);
    else if (n < 0.28) rect(g, grass[2], x, y, 4, 4);
  }
  for (let i = 0; i < 420; i++) {
    const x = Math.floor(grain(i, 1, 3) * W);
    const y = Math.floor(grain(i, 2, 3) * H);
    rect(g, grass[3], x, y, 1, 2);
    rect(g, grass[3], x + 2, y + 1, 1, 1);
    rect(g, grass[4], x + 1, y - 1, 1, 2);
  }
  for (let i = 0; i < count; i++) {
    const x = Math.floor(grain(i, 5, 4) * W);
    const y = Math.floor(grain(i, 6, 4) * H);
    const color = litter[i % litter.length];
    rect(g, color, x - 1, y, 3, 1);
    if (season === AUTUMN) continue; // 낙엽은 납작하게 누워 있다
    rect(g, color, x, y - 1, 1, 3);
    if (season !== WINTER) rect(g, '#d98a2b', x, y, 1, 1);
  }
  // 숲 바닥
  for (let y = 0; y < px(4.7); y++) for (let x = 0; x < W; x += 2) {
    const edge = px(4.3) + Math.round(Math.sin(x / 17) * 4 + grain(x >> 2, 0, 9) * 4);
    if (y < edge) rect(g, forest[grain(x, y, 5) > 0.82 ? 1 : 0], x, y, 2, 1);
  }

  // 흙길
  const road = (x, y, w, h) => {
    for (let j = -1; j <= h; j++) for (let i = -1; i <= w; i++) {
      const edge = i < 1 || j < 1 || i >= w - 1 || j >= h - 1;
      if (edge && grain(x + i, y + j, 6) > 0.5) continue;
      rect(g, edge ? '#b98d57' : grain(x + i, y + j, 7) > 0.93 ? '#c19a64' : '#d3ad74', x + i, y + j, 1, 1);
    }
  };
  for (const y of [ROADS.top, ROADS.middle, ROADS.bottom, ROADS.forest]) road(px(0.8), px(y) - 7, px(18.4), 13);
  for (const x of ROADS.columns) road(px(x) - 6, px(ROADS.forest), 13, px(ROADS.bottom - ROADS.forest));
  for (const h of HOMES) road(px(h.x) - 4, px(h.y) - 3, 9, px(h.road - h.y));
  road(px(KITCHEN.x) - 26, px(KITCHEN.y), 52, 34);

  // 장터의 돌바닥
  const [x0, y0, w, h] = [px(PLAZA.x), px(PLAZA.y), px(PLAZA.w), px(PLAZA.h)];
  rect(g, '#8d8475', x0 - 2, y0 - 2, w + 4, h + 4);
  for (let y = 0; y < h; y += 7) for (let x = (y / 7) % 2 ? -5 : 0; x < w; x += 10) {
    const a = Math.max(0, x);
    const b = Math.min(w, x + 9);
    rect(g, ['#c9bfac', '#bdb29e', '#d3cab8'][Math.floor(grain(x, y, 8) * 3)], x0 + a, y0 + y, b - a, Math.min(6, h - y));
    rect(g, '#ddd5c5', x0 + a, y0 + y, b - a, 1);
  }

  // 밭
  const [fx, fy, fw, fh] = [px(FIELD.x), px(FIELD.y), px(FIELD.w), px(FIELD.h)];
  rect(g, '#6f4a2c', fx - 1, fy - 1, fw + 2, fh + 2);
  for (let y = 0; y < fh; y += 8) {
    rect(g, '#8a5f3a', fx, fy + y, fw, 5);
    rect(g, '#9c6f46', fx, fy + y, fw, 1);
    for (let x = 0; x < fw; x += 5) if (grain(x, y, 10) > 0.6) rect(g, '#7a5232', fx + x, fy + y + 3, 3, 1);
  }

  // 연못
  blob(g, '#b98d57', px(POND.x), px(POND.y), 25, 19);
  blob(g, '#3f84a8', px(POND.x), px(POND.y), 23, 17);
  blob(g, '#57a3c4', px(POND.x), px(POND.y) + 1, 21, 14);
  blob(g, '#6bb6d3', px(POND.x) - 4, px(POND.y) - 2, 12, 7);
  for (const [dx, dy] of [[10, 6], [13, 3], [-12, 8]]) {
    blob(g, '#4f8f45', px(POND.x) + dx, px(POND.y) + dy, 3, 1);
    rect(g, '#f4a6b8', px(POND.x) + dx, px(POND.y) + dy - 1, 1, 1);
  }
  return img;
}

const ROOFS = [['#c4553f', '#9f3f2e', '#dc7459'], ['#4d7ea8', '#396084', '#6b9cc4'], ['#c98b3b', '#a06a25', '#e0a95b'], ['#6d8f4e', '#527038', '#8aad68'], ['#8a5f93', '#694571', '#a87db1']];
const WALLS = [['#f1e3c6', '#d6c29c'], ['#e9d3b0', '#cbb088'], ['#dfe3dc', '#bcc4bb']];

function roof(g, [base, dark, light], x, y, w, h, snowy = false) {
  // 박공지붕. 줄마다 기와 그늘을 넣는다
  for (let j = 0; j < h; j++) {
    const inset = Math.max(0, Math.round((h - 1 - j) * 0.45));
    rect(g, j % 4 === 3 ? dark : base, x + inset, y + j, w - inset * 2, 1);
    if (j % 4 !== 3) for (let i = inset + ((j >> 2) % 2) * 3; i < w - inset; i += 6) rect(g, dark, x + i, y + j, 1, 1);
    rect(g, light, x + inset, y + j, 2, 1);
  }
  rect(g, light, x + Math.round(h * 0.45), y, w - Math.round(h * 0.9), 2);
  if (!snowy) return;
  // 지붕에 쌓인 눈. 처마 쪽은 들쭉날쭉하게 남는다
  for (let i = 0; i < w; i++) {
    const top = Math.max(0, Math.ceil(h - 1 - (Math.min(i, w - 1 - i) + 0.5) / 0.45));
    const deep = Math.round(h * 0.5 + grain(i >> 2, w, 12) * h * 0.3);
    if (deep > top) rect(g, '#f4f8f8', x + i, y + top, 1, deep - top);
    if (deep > top) rect(g, '#c6d5dc', x + i, y + deep, 1, 1);
  }
}

/** 집. 창문은 비워 두고, 불빛은 장면에서 상태에 맞춰 칠한다 */
export function house(i, season = SUMMER) {
  const [img, g] = canvas(44, 46);
  const [wall, shade] = WALLS[i % WALLS.length];
  rect(g, '#8a8074', 30, 2, 6, 13);
  rect(g, '#a79c8e', 30, 2, 2, 13);
  rect(g, '#6a6157', 29, 1, 8, 2);
  rect(g, wall, 5, 20, 34, 23);
  rect(g, shade, 5, 20, 34, 3);
  rect(g, shade, 35, 20, 4, 23);
  rect(g, '#8a7a67', 5, 41, 34, 3);
  for (const x of [5, 37]) rect(g, '#7a5334', x, 20, 2, 23);
  if (i % 2) {
    rect(g, '#7a5334', 5, 30, 12, 1);
    rect(g, '#7a5334', 27, 30, 12, 1);
  }
  rect(g, '#5e3d25', 17, 27, 10, 16);
  rect(g, '#87592f', 18, 28, 8, 15);
  rect(g, '#9c6c3e', 19, 28, 1, 15);
  rect(g, '#f0c75a', 24, 36, 1, 2);
  for (const x of [8, 29]) {
    rect(g, '#5e3d25', x, 31, 7, 7);
    rect(g, '#6b4a30', x - 1, 38, 9, 2);
    for (let k = 0; k < 4; k++) if (season !== WINTER) rect(g, ['#e0607a', '#f3cf57', '#fff6d8'][(i + k) % 3], x + k * 2, 37, 1, 1);
  }
  roof(g, ROOFS[i % ROOFS.length], 1, 6, 42, 17, season === WINTER);
  return outline(img, LINE);
}
export const HOUSE = { w: 44, h: 46, foot: 44, windows: [[9, 32], [30, 32]], chimney: [33, 0] };

export function kitchen(season = SUMMER) {
  const [img, g] = canvas(62, 54);
  rect(g, '#8e4a38', 44, 1, 10, 22);
  rect(g, '#a95f4a', 44, 1, 3, 22);
  rect(g, '#5e2f23', 43, 0, 12, 3);
  rect(g, '#b8674f', 4, 23, 54, 28);
  for (let y = 24; y < 51; y += 4) for (let x = (y / 4) % 2 ? 4 : 7; x < 57; x += 7) {
    rect(g, '#9a503c', x, y + 3, Math.min(7, 58 - x), 1);
    rect(g, '#9a503c', x, y, 1, 3);
  }
  rect(g, '#7a3c2d', 4, 23, 54, 3);
  // 아궁이 (불빛은 일할 때 장면에서 칠한다)
  rect(g, '#6d6258', 8, 33, 20, 18);
  rect(g, '#857a6e', 9, 34, 18, 2);
  rect(g, '#241a16', 11, 39, 14, 12);
  rect(g, '#5e3d25', 36, 32, 14, 19);
  rect(g, '#87592f', 37, 33, 12, 18);
  rect(g, '#f0c75a', 46, 42, 1, 2);
  roof(g, ['#7c5a44', '#5d4130', '#98735a'], 1, 7, 60, 19, season === WINTER);
  rect(g, '#f6ecd2', 25, 20, 13, 9);
  rect(g, '#5e3d25', 27, 24, 9, 3);
  rect(g, '#5e3d25', 26, 23, 11, 1);
  rect(g, '#b5483a', 29, 21, 1, 1);
  rect(g, '#b5483a', 33, 21, 1, 1);
  return outline(img, LINE);
}
export const KITCHEN_ART = { w: 62, h: 54, foot: 51, fire: [11, 39, 14, 12], chimney: [49, 0] };

const AWNING = { grain: ['#e9b949', '#fbf3dc'], food: ['#cf4f3f', '#fbf3dc'], wood: ['#4d8a5f', '#fbf3dc'] };
export function stall(good) {
  const [img, g] = canvas(44, 42);
  for (const x of [4, 38]) rect(g, '#7a5334', x, 12, 2, 28);
  rect(g, '#4b3625', 6, 14, 32, 14);
  rect(g, '#8a5f3a', 3, 28, 38, 11);
  rect(g, '#a5754a', 3, 28, 38, 2);
  for (let x = 9; x < 40; x += 7) rect(g, '#6f4a2c', x, 30, 1, 9);
  for (let i = 0; i < 6; i++) {
    const color = AWNING[good][i % 2];
    rect(g, color, 1 + i * 7, 3, 7, 10);
    rect(g, color, 2 + i * 7, 13, 5, 2);
  }
  rect(g, 'rgba(0,0,0,0.14)', 1, 9, 42, 4);
  rect(g, '#6f4a2c', 1, 2, 42, 2);
  return outline(img, LINE);
}
export const STALL = { w: 44, h: 42, foot: 39, shelf: [5, 28] };

/** 진열대에 쌓인 물건. 시장 재고(0~1)가 많을수록 많이 보인다 */
export function drawGoods(g, good, fullness, x, y) {
  const count = Math.ceil(fullness * 16);
  for (let i = 0; i < count; i++) {
    const row = i < 8 ? 0 : 1;
    const gx = x + (i % 8) * 4 + row * 2;
    const gy = y - 4 - row * 4;
    if (good === 'grain') {
      rect(g, '#c99a3c', gx, gy, 4, 4);
      rect(g, '#f0cf73', gx, gy, 3, 2);
    } else if (good === 'wood') {
      rect(g, '#7a5334', gx, gy, 4, 4);
      rect(g, '#d9ab73', gx + 1, gy + 1, 2, 2);
    } else {
      rect(g, '#b8692f', gx, gy + 1, 4, 3);
      rect(g, '#e9a75c', gx, gy, 3, 2);
    }
  }
}

export function tree(kind, season = SUMMER) {
  const [img, g] = canvas(36, 46);
  rect(g, '#6b4529', 15, 30, 6, 14);
  rect(g, '#87592f', 15, 30, 2, 14);
  rect(g, '#6b4529', 13, 42, 10, 2);
  if (kind === 2) {
    for (let k = 0; k < 3; k++) for (let j = 0; j < 14; j++) {
      const half = Math.round(3 + j * (0.55 + k * 0.14));
      rect(g, j > 11 ? '#274f38' : '#35694a', 18 - half, 2 + k * 10 + j, half * 2, 1);
      rect(g, '#4b8660', 18 - half, 2 + k * 10 + j, Math.max(1, half >> 1), 1);
      if (season === WINTER && j < 5 + (half % 2)) rect(g, '#f4f8f8', 18 - half, 2 + k * 10 + j, half * 2 - 1, 1);
    }
  } else if (season === WINTER) {
    // 잎이 진 가지. 밑동에서 비스듬히 뻗고, 위쪽에 눈이 얹힌다
    rect(g, '#7a5a40', 16, 18, 4, 14);
    for (const [x0, y0, x1, y1, thick] of [[17, 22, 13, 4, 2], [18, 20, 23, 5, 2], [16, 28, 5, 16, 2], [19, 27, 31, 15, 2], [14, 12, 8, 7, 1], [21, 13, 28, 8, 1], [10, 21, 5, 23, 1], [26, 20, 32, 21, 1], [15, 15, 18, 6, 1]]) {
      const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      for (let i = 0; i <= steps; i++) {
        const [x, y] = [Math.round(x0 + ((x1 - x0) * i) / steps), Math.round(y0 + ((y1 - y0) * i) / steps)];
        rect(g, '#7a5a40', x, y, thick, 2);
        if (i > steps * 0.35 && i % 5 < 3) rect(g, '#f4f8f8', x, y - 1, thick, 1);
      }
    }
  } else {
    const [dark, mid, light] = LEAVES[season][kind];
    for (const [x, y, r] of [[18, 20, 14], [10, 24, 9], [26, 24, 9]]) blob(g, dark, x, y, r, r - 2);
    for (const [x, y, r] of [[17, 17, 12], [10, 21, 7], [25, 21, 7]]) blob(g, mid, x, y, r, r - 2);
    for (const [x, y, r] of [[14, 12, 6], [8, 19, 3], [23, 16, 4]]) blob(g, light, x, y, r, r - 2);
    if (kind && (season === SUMMER || season === AUTUMN)) for (const [x, y] of [[9, 24], [20, 13], [26, 22], [16, 24], [24, 28]]) rect(g, '#d8503f', x, y, 2, 2);
  }
  return outline(img, '#24382a');
}
export const TREE = { w: 36, h: 46, foot: 43 };

export function well(season = SUMMER) {
  const [img, g] = canvas(24, 30);
  rect(g, '#7a5334', 4, 8, 2, 14);
  rect(g, '#7a5334', 18, 8, 2, 14);
  roof(g, ROOFS[1], 1, 2, 22, 8, season === WINTER);
  rect(g, '#9c9386', 3, 19, 18, 9);
  rect(g, '#b8afa1', 3, 19, 18, 2);
  rect(g, '#2f6d8c', 6, 20, 12, 2);
  for (let x = 4; x < 20; x += 5) rect(g, '#7f766a', x, 23 + (x % 2), 3, 1);
  rect(g, '#c99a3c', 11, 10, 1, 7);
  rect(g, '#87592f', 10, 16, 4, 3);
  return outline(img, LINE);
}

/** 떠돌이 상인의 수레와 나귀 (왼쪽을 본다) */
export const WAGON = { w: 52, h: 32, foot: 30 };
export function wagon() {
  const [img, g] = canvas(WAGON.w, WAGON.h);
  // 차양과 기둥
  for (let i = 0; i < 6; i++) rect(g, i % 2 ? '#fff6d8' : '#7a58b0', 22 + i * 4, 3, 4, 6);
  rect(g, '#5d418a', 22, 9, 24, 1);
  for (const x of [23, 43]) rect(g, '#7a5334', x, 9, 2, 9);
  // 짐
  rect(g, '#d8503f', 26, 13, 5, 5);
  rect(g, '#eeb33b', 31, 11, 4, 7);
  rect(g, '#2f9c8f', 36, 14, 6, 4);
  rect(g, '#fff3c0', 32, 12, 1, 3);
  // 수레와 바퀴
  rect(g, '#9a6b3c', 21, 18, 26, 6);
  rect(g, '#7a5334', 21, 22, 26, 2);
  rect(g, '#7a5334', 13, 20, 8, 1);
  for (const x of [26, 41]) {
    blob(g, '#5b3a26', x, 25, 4, 4);
    blob(g, '#c9a06a', x, 25, 2, 2);
  }
  // 나귀
  stamp(g, ['.n..........', 'nnn.........', 'nnnn........', 'ennnnnnnnn..', 'mnnnnnnnnnn.', 'm.nnnnnnnn.n', '...nnnnnnn.n', '...n.n.n.n..', '...n.n.n.n..', '...n.n.n.n..', '...b.b.b.b..'], { n: '#8d8078', m: '#d9cfc2', e: '#2a211d', b: '#3a302a' }, 2, 18);
  return outline(img, '#2b2320');
}

/** 밭의 곡식. stage 0(싹)~3(이삭), dry: 흉년이라 이삭이 시들었는지 */
export function crop(g, x, y, stage, sway, dry = false) {
  if (dry) {
    // 군데군데 비고, 남은 것도 고개를 숙인다
    if (grain(x, y, 31) < 0.35) return;
    const tall = 3 + stage;
    rect(g, '#b39556', x + 1, y - tall, 1, tall);
    rect(g, '#d0b36f', x + 1 + (stage > 1 ? 1 : 0), y - tall, 2, 2);
    return;
  }
  if (stage === 0) {
    rect(g, '#8abf62', x, y - 2, 1, 2);
    rect(g, '#8abf62', x + 2, y - 2, 1, 1);
    return;
  }
  const tall = 2 + stage * 2;
  rect(g, stage === 3 ? '#c99a3c' : '#5f9445', x + 1, y - tall, 1, tall);
  rect(g, stage === 3 ? '#b98a30' : '#79ad52', x, y - tall + 2, 1, 2);
  rect(g, stage === 3 ? '#f0cf73' : '#8abf62', x + 1 + sway, y - tall - 1, 2, stage === 3 ? 3 : 1);
}

// 집 처마 밑에 거는 것들. 간직한 물건의 이름은 src/sim/config.js의 keepsakes와 같다
const TOKENS = {
  꽃신: ['.......', '.......', 'r.....r', 'rr...rr', 'rrwrrrr', '.rrrrr.'],
  바람개비: ['rr..b..', '.rr.bb.', '..rkb..', '..ykg..', '.yy.gg.', '..y..gg'],
  '비단 댕기': ['..rrr..', '..r.r..', '..rrr..', '..rrr..', '..ryr..', '..r.r..'],
  옥가락지: ['.......', '..ggg..', '.g...g.', '.g...g.', '.g...g.', '..ggg..'],
  '나무 피리': ['.....nn', '....nkn', '...nnn.', '..nkn..', '.nnn...', '.nn....'],
  그림책: ['.......', 'wwwkwww', 'wbwkwrw', 'wbwkwrw', 'wwwkwww', '.......'],
  놋숟가락: ['....yy.', '...yyyy', '...yyy.', '..y....', '.y.....', 'y......'],
  조각보: ['rrrbbbb', 'rrrbbbb', 'rrrbbbb', 'yyyyggg', 'yyyyggg', 'yyyyggg'],
  farmer: ['nnnnnnn', 'nn.y.nn', 'nyyyyyn', 'nn.y.nn', 'nn.y.nn', 'nnnnnnn'],
  woodcutter: ['nnnnnnn', 'nnwwnnn', 'nwwwknn', 'nnwkwnn', 'nnnnkwn', 'nnnnnnn'],
  cook: ['nnnnnnn', 'nnwnwnn', 'nnnwnnn', 'nrrrrrn', 'nnrrrnn', 'nnnnnnn'],
};
const TOKEN_COLORS = { r: '#d8506f', b: '#3f7fc1', y: '#f0c75a', g: '#3fa17a', n: '#6b4529', w: '#fffdf6', k: '#33281f' };
export const TOKEN_NAMES = Object.keys(TOKENS);
export function tokens() {
  return Object.fromEntries(Object.entries(TOKENS).map(([name, rows]) => {
    const [img, g] = canvas(7, 6);
    stamp(g, rows, TOKEN_COLORS, 0, 0);
    return [name, img];
  }));
}
/** 처마 밑 네 자리의 왼쪽 위 (집 그림 안의 픽셀) */
export const HOOKS = [[7, 24], [29, 24], [15, 21], [22, 21]];
