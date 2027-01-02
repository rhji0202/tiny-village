// 마을의 동물: 고양이, 닭, 오리, 나비, 반딧불. 보는 재미만 더하고 마을의 일에는 끼지 않는다.
import { canvas, grain, outline, rect, stamp } from './pixels.js';
import { AUTUMN, SPRING, WINTER } from './seasons.js';
import { along, MAP, POND, ROADS, route, TILE } from './places.js';

const ART = {
  // o 털 O 그늘 w 흰 털 k 눈 p 분홍
  catWalk: [
    ['.......o..o', 'o......oooo', 'o......okok', '.oooooooowp', '.oOooOooow.', '.oooooooo..', '.o.o...o.o.'],
    ['.......o..o', '.o.....oooo', 'o......okok', '.oooooooowp', '.oOooOooow.', '.oooooooo..', '..o.o.o.o..'],
  ],
  catSit: ['..o..o.', '..oooo.', '..okok.', '..oowp.', '.ooooo.', '.oOoww.', 'ooOoow.', 'o.oooo.'],
  catNap: ['.........', '...oooo..', '.ooOooOo.', 'oooooooo.', 'owwkoooo.', '.oooooo..'],
  hen: [
    ['....r..', '...www.', 'w..wkwy', 'wwwwwr.', 'wwwwww.', '.wwww..', '..y.y..'],
    ['.......', '.......', 'w......', 'wwwwr..', 'wwwwwww', '.wwwwkw', '..y.y.y'],
  ],
  chick: [['.yy.', '.yko', 'yyy.', '.o..'], ['....', '.yy.', 'yyko', '.o..']],
  duck: ['...ww..', '...wko.', 'w.www..', 'wwwwww.', '.wwww..'],
};
const COLORS = {
  cat: { o: '#e0923f', O: '#b86c28', w: '#fbf1dc', k: '#2b2320', p: '#e88aa8' },
  hen: { w: '#fbf8ef', r: '#d8503f', y: '#e9a13a', k: '#2b2320' },
  chick: { y: '#f6d85c', k: '#2b2320', o: '#e0812f' },
  duck: { w: '#fbf8ef', k: '#2b2320', o: '#e9a13a' },
};
/** 오른쪽을 보는 그림과 뒤집은 그림 */
function both(rows, palette) {
  return [false, true].map((flip) => {
    const [img, ctx] = canvas(rows[0].length + 2, rows.length + 2);
    stamp(ctx, rows, palette, 1, 1, flip);
    return outline(img, '#2b2320');
  });
}

// 고양이가 들르는 곳. 사람이 다니는 길을 따라 걷는다
const HAUNTS = [
  { x: 2.9, y: 9.5, road: ROADS.top },
  { x: 11.9, y: 9.5, road: ROADS.top },
  { x: 3.6, y: 14.7, road: ROADS.middle },
  { x: 8.4, y: 14.2, road: ROADS.middle },
  { x: 16.9, y: 15.3, road: ROADS.middle },
  { x: 8, y: 19.6, road: ROADS.bottom },
  { x: 12.2, y: 19.6, road: ROADS.bottom },
  { x: 11.8, y: 5.6, road: ROADS.forest },
];
const CAT_SPEED = 1.5; // 초당 타일

export function createCritters() {
  const art = {
    walk: ART.catWalk.map((rows) => both(rows, COLORS.cat)),
    sit: both(ART.catSit, COLORS.cat),
    nap: both(ART.catNap, COLORS.cat),
    hen: ART.hen.map((rows) => both(rows, COLORS.hen)),
    chick: ART.chick.map((rows) => both(rows, COLORS.chick)),
    duck: both(ART.duck, COLORS.duck),
  };
  const cat = { points: [HAUNTS[3]], gone: 0, length: 0, rest: 3, flip: 0, at: HAUNTS[3], moving: false };

  function wander() {
    const from = cat.points.at(-1);
    const to = HAUNTS.filter((h) => h !== from)[Math.floor(Math.random() * (HAUNTS.length - 1))];
    cat.points = route(from, to);
    cat.length = cat.points.slice(1).reduce((sum, p, i) => sum + Math.abs(p.x - cat.points[i].x) + Math.abs(p.y - cat.points[i].y), 0);
    cat.gone = 0;
    cat.moving = true;
  }

  function update(seconds, night) {
    if (!cat.moving) {
      cat.rest -= seconds;
      if (cat.rest <= 0 && !night) wander();
      return;
    }
    cat.gone += seconds * CAT_SPEED;
    const at = along(cat.points, cat.gone / cat.length);
    if (at.dir === 'left') cat.flip = 1;
    if (at.dir === 'right') cat.flip = 0;
    cat.at = at;
    if (cat.gone >= cat.length) Object.assign(cat, { moving: false, rest: 4 + Math.random() * 9, points: [cat.points.at(-1)] });
  }

  /** 닭과 병아리는 밭둑을 오가며 모이를 쫀다. 자리는 시각의 함수다 */
  const flock = (clock) => [0, 1, 2, 3].map((i) => {
    const chick = i > 1;
    const t = clock * 0.16 + (chick ? i * 0.07 : i * 2.4);
    const x = 9.5 + Math.sin(t) * 3.2 + (chick ? -0.5 - (i - 2) * 0.45 : 0) + (i === 1 ? 3 : 0);
    const going = Math.cos(t);
    const pecking = Math.floor(clock * 2.2 + i * 1.7) % 3 === 0 ? 1 : 0;
    return { x: x * TILE, y: (19.95 + (i % 2) * 0.18) * TILE, flip: going < 0 ? 1 : 0, pecking, chick };
  });

  /** 발이 닿는 높이에 맞춰 사람, 건물과 앞뒤를 맞춰 그리도록 장면에 넘긴다 */
  function place(add, g, clock, night) {
    const put = (img, x, y) => add(y, () => {
      g.fillStyle = 'rgba(30,30,20,0.22)';
      g.fillRect(Math.round(x - img.width / 2) + 1, Math.round(y) - 1, img.width - 2, 2);
      g.drawImage(img, Math.round(x - img.width / 2), Math.round(y - img.height + 1));
    });
    const asleep = night && !cat.moving;
    const pose = cat.moving ? art.walk[Math.floor(clock * 7) % 2] : asleep || cat.rest > 8 ? art.nap : art.sit;
    put(pose[cat.flip], cat.at.x * TILE, cat.at.y * TILE);
    if (!night) for (const hen of flock(clock)) put((hen.chick ? art.chick : art.hen)[hen.pecking][hen.flip], hen.x, hen.y);
    for (let i = 0; i < 2; i++) {
      const t = clock * 0.22 + i * 2.6;
      const img = art.duck[Math.cos(t) < 0 ? 1 : 0];
      add(POND.y * TILE + 2, () => g.drawImage(img, Math.round(POND.x * TILE + Math.sin(t) * 13 - 4), Math.round(POND.y * TILE - 7 + i * 6 + Math.sin(clock * 2 + i) * 0.7)));
    }
  }

  /** 하늘을 나는 것들. 밤빛 위에 그린다 */
  function fly(g, clock, dark, season) {
    if (season === SPRING || season === AUTUMN) {
      // 봄에는 꽃잎이, 가을에는 잎이 진다
      const colors = season === SPRING ? ['#f9cbd6', '#f4a6b8', '#fff6f2'] : ['#d9714f', '#eda346', '#b84a36'];
      for (let i = 0; i < 16; i++) {
        const k = (clock * (0.045 + grain(i, 7) * 0.03) + grain(i, 8)) % 1;
        const x = (grain(i, 9) * 1.1 * MAP.w * TILE + k * 30 + Math.sin(clock + i * 2) * 7) % (MAP.w * TILE);
        rect(g, colors[i % 3], Math.round(x), Math.round(k * MAP.h * TILE), Math.floor(clock * 2 + i) % 2 ? 2 : 3, 2);
      }
    }
    if (season === WINTER) return; // 나비와 반딧불은 봄에 돌아온다
    if (dark < 0.3) {
      for (let i = 0; i < 6; i++) {
        const x = grain(i, 3) * MAP.w * TILE + Math.sin(clock * 0.5 + i * 2) * 26;
        const y = (8.9 + grain(i, 4) * 11.5) * TILE + Math.sin(clock * 0.9 + i) * 12;
        const open = Math.floor(clock * 8 + i) % 2;
        const color = ['#fffdf6', '#f6d85c', '#e88aa8'][i % 3];
        rect(g, color, Math.round(x) - (open ? 2 : 1), Math.round(y), open ? 2 : 1, 2);
        rect(g, color, Math.round(x) + 1, Math.round(y), open ? 2 : 1, 2);
      }
      return;
    }
    for (let i = 0; i < 22; i++) {
      const glow = Math.sin(clock * 1.3 + i * 1.9);
      if (glow < 0) continue;
      const x = grain(i, 5) * MAP.w * TILE + Math.sin(clock * 0.3 + i) * 14;
      const y = (i % 2 ? 1.5 + grain(i, 6) * 4 : 19.5 + grain(i, 6) * 5) * TILE + Math.cos(clock * 0.4 + i) * 8;
      g.fillStyle = `rgba(235,255,140,${0.25 * glow * dark})`;
      g.fillRect(Math.round(x) - 1, Math.round(y) - 1, 4, 4);
      g.fillStyle = `rgba(250,255,190,${0.95 * glow * dark})`;
      g.fillRect(Math.round(x), Math.round(y), 2, 2);
    }
  }

  /** 누른 자리의 동물과 그 대답 */
  function pick(x, y, clock, reach, night) {
    const near = (p, h) => Math.hypot(p.x - x, p.y - h - y) <= reach;
    const at = { x: cat.at.x * TILE, y: cat.at.y * TILE };
    if (near(at, 5)) return { ...at, say: night && !cat.moving ? '고로롱…' : '야옹!' };
    const hen = night ? null : flock(clock).find((one) => near(one, 4));
    return hen ? { x: hen.x, y: hen.y, say: hen.chick ? '삐약!' : '꼬꼬댁!' } : null;
  }

  return { update, place, fly, pick };
}
