// 캐릭터 세트: 앞, 뒤, 옆 모습과 걷기 동작. 주민마다 머리 모양, 피부, 옷이 다르고 직업마다 모자가 다르다.
import { canvas, outline, stamp } from './pixels.js';

// h 머리카락 H 머리카락 그늘 s 피부 S 피부 그늘 e 눈 c 옷 C 옷 그늘 a 앞치마 p 바지 b 신발
const HEAD = {
  front: ['...hhhhhh...', '..hhhhhhhh..', '..hhhhhhhh..', '..hhsssshh..', '..hssssssh..', '..sesssses..', '..ssssssss..', '...sSSSSs...'],
  back: ['...hhhhhh...', '..hhhhhhhh..', '..hhhhhhhh..', '..hhhhhhhh..', '..hhhhhhhh..', '..hHhhhhHh..', '..sHHHHHHs..', '...ssssss...'],
  side: ['...hhhhhh...', '..hhhhhhhh..', '..hhhhhhhh..', '..hhhhsssh..', '..hhhsssss..', '..hhssssse..', '..Hsssssss..', '...sSSSSs...'],
};
const LONG = {
  front: ['', '', '', '.h........h.', '.h........h.', '.hh......hh.', '.hh......hh.', '.hH......Hh.', '..H......H..'],
  back: ['', '', '', '.hhhhhhhhhh.', '.hhhhhhhhhh.', '.hhhhhhhhhh.', '.hhhhhhhhhh.', '.hHhhhhhhHh.', '..HHHHHHHH..'],
  side: ['', '', '', '.hh.........', '.hhh........', '.hhh........', '.hhh........', '.hHh........', '..H.........'],
};
const BUN = { front: ['....hhhh....', '....hHHh....'], back: ['....hhhh....', '....hHHh....'], side: ['.hhh........', '.hHh........'] };
const BODY = {
  front: ['..cccccccc..', '.cccccccccc.', '.cccccccccc.', '.sCccccccCs.', '...cccccc...'],
  back: ['..cccccccc..', '.cccccccccc.', '.cccccccccc.', '.sCccccccCs.', '...cccccc...'],
  side: ['...cccccc...', '...cccccc...', '...ccCCcc...', '...ccCscc...', '...cccccc...'],
};
const APRON = { front: ['', '....aaaa....', '...aaaaaa...', '...aaaaaa...', '...aaaaaa...'], back: ['', '....a..a....', '.....aa.....'], side: ['', '......aaa...', '......aaa...', '.......aa...', '......aaa...'] };
const LEGS = {
  front: [
    ['...pppppp...', '...pp..pp...', '...bb..bb...'],
    ['...pppppp...', '...pp..bb...', '...bb.......'],
    ['...pppppp...', '...bb..pp...', '.......bb...'],
  ],
  side: [
    ['...pppppp...', '....pppp....', '....bbbb....'],
    ['...pppppp...', '..ppp..ppp..', '..bb....bb..'],
    ['...pppppp...', '....pppp....', '.....bbb....'],
  ],
};
LEGS.back = LEGS.front;
const HATS = {
  farmer: {
    palette: { y: '#e9c46a', Y: '#c99a3c', r: '#b5483a' },
    front: ['....yyyy....', '...yyyyyy...', '...rrrrrr...', 'yyyyyyyyyyyy', '.YYYYYYYYYY.'],
  },
  woodcutter: {
    palette: { y: '#3f6b4f', Y: '#2c4d39', r: '#d9d2b0' },
    front: ['............', '....yyyyy...', '..yyyyyyyy..', '..yyyyyyyy..', '..YYYYYYYY..'],
  },
  // 떠돌이 상인의 챙 넓은 삿갓
  trader: {
    palette: { y: '#4a4038', Y: '#2f2822', r: '#d8503f' },
    front: ['.....yy.....', '....yyyy....', '...rrrrrr...', 'yyyyyyyyyyyy', '.YYYYYYYYYY.'],
  },
  cook: {
    palette: { y: '#fbf8ef', Y: '#d8d3c4', r: '#fbf8ef' },
    front: ['..yyyyyyyy..', '.yyyyyyyyyy.', '.yyYyyyyYyy.', '..yyyyyyyy..', '..YYYYYYYY..'],
  },
};

const SKIN = [['#f6d2b0', '#dca982'], ['#eebd92', '#cf9366'], ['#d79a68', '#b47845'], ['#a76d45', '#85512f']];
const HAIR = [['#2e2622', '#1b1614'], ['#5b3a26', '#412818'], ['#8a5a2f', '#6b4321'], ['#c98b3b', '#a46c28'], ['#9b9690', '#77726c'], ['#7c2f24', '#5b2018']];
// 열 명이 서로 헷갈리지 않는 옷 색
export const SHIRTS = [['#d8503f', '#ad3a2c'], ['#3f7fc1', '#2f6098'], ['#eeb33b', '#c48d24'], ['#7a58b0', '#5d418a'], ['#2f9c8f', '#21766c'], ['#e88aa8', '#c0667f'], ['#f2ede0', '#c9c2b0'], ['#5d9440', '#46722f'], ['#e07b36', '#b55d23'], ['#4a5568', '#353e4d']];
const PANTS = ['#4b4138', '#3b4a63', '#5c4a3a', '#54504a'];

export const PERSON = { w: 16, h: 24, foot: 22 };

const GRAY = ['#c9c6bf', '#a19d95'];

/** 타고난 생김새. 피부와 머리색은 부모 가운데 한 사람을 닮는다. 상태에 없는 것은 번호로 정하므로 늘 같다 */
export function looksOf(residents, r) {
  if (!r.parents.length) return { skin: (r.id * 3 + 1) % SKIN.length, hair: (r.id * 5 + 2) % HAIR.length };
  const [a, b] = r.parents.map((id) => looksOf(residents, residents[id]));
  return { skin: (r.id % 2 ? a : b).skin, hair: ((r.id >> 1) % 2 ? a : b).hair };
}
/** 키와 머리색이 달라지는 나이대 */
export const stageOf = (age) => (age < 10 ? 'small' : age < 15 ? 'teen' : age < 60 ? 'adult' : 'elder');
// 나이대마다 머리, 몸, 다리를 그리는 높이와 쓰는 줄
const BUILD = {
  small: { head: 9, body: 17, bodyRows: [0, 3, 4], legs: 20, legRows: [1, 2] },
  teen: { head: 7, body: 15, bodyRows: [0, 1, 3, 4], legs: 19, legRows: [0, 1, 2] },
  adult: { head: 5, body: 13, bodyRows: [0, 1, 2, 3, 4], legs: 19, legRows: [0, 1, 2] },
};
export const headTop = (stage) => (BUILD[stage] ?? BUILD.adult).head - 3;

/** 주민 한 명의 모든 그림: sheet[방향][발 0~2]. 왼쪽은 오른쪽을 뒤집어 쓴다 */
export function personSheet({ id, sex, job, stage, looks }) {
  const build = BUILD[stage] ?? BUILD.adult;
  const [s, S] = SKIN[looks.skin];
  const [h, H] = stage === 'elder' ? GRAY : HAIR[looks.hair];
  const [c, C] = SHIRTS[id % SHIRTS.length];
  const style = sex === 'f' ? 1 + (id % 2) : 0; // 짧은 머리, 긴 머리, 올린 머리
  const palette = { s, S, h, H, c, C, e: '#2a211d', p: PANTS[id % PANTS.length], b: '#33271f', a: '#fbf8ef' };
  const sheet = {};
  for (const [dir, art, flip] of [['down', 'front', false], ['up', 'back', false], ['right', 'side', false], ['left', 'side', true]]) {
    sheet[dir] = LEGS[art].map((legs, step) => {
      const [img, ctx] = canvas(PERSON.w, PERSON.h);
      const bob = step ? 0 : 1; // 걸을 때 몸이 살짝 들린다
      const put = (rows, y, pal = palette) => stamp(ctx, rows, pal, 2, y, flip);
      put(build.legRows.map((i) => legs[i]), build.legs);
      put(build.bodyRows.map((i) => BODY[art][i]), build.body + bob);
      if (job === 'cook') put(APRON[art], 13 + bob);
      put(HEAD[art], build.head + bob);
      if (style === 1) put(LONG[art], build.head + bob);
      if (style === 2 && !job) put(BUN[art], build.head - 2 + bob);
      if (job) put(HATS[job].front, 2 + bob, HATS[job].palette);
      return outline(img, '#2b2320');
    });
  }
  return sheet;
}

const TOOL_ART = {
  // m 쇠 M 쇠 그늘 w 자루
  hoe: ['.mmmm', '.mw..', '..w..', '..w..', '..w..', '..w..', '..w..', '..w..'],
  axe: ['.mmw.', 'mmmw.', 'mMmw.', '.mmw.', '...w.', '...w.', '...w.', '...w.'],
  ladle: ['.w...', '.w...', '.w...', '.w...', '.w...', 'mmm..', 'mMm..', '.m...'],
};
export function tools() {
  const out = {};
  for (const [name, rows] of Object.entries(TOOL_ART)) {
    const [img, ctx] = canvas(7, 10);
    stamp(ctx, rows, { m: '#cfd6d8', M: '#94a0a4', w: '#9a6b3c' }, 1, 1);
    out[name] = outline(img, '#2b2320');
  }
  return out;
}

// 머리 위 말풍선 속 그림 (7×7)
const ICONS = {
  hungry: ['.......', '.wwwww.', 'wwwwwww', 'rrrrrrr', '.rrrrr.', '..rrr..', '.......'],
  talk: ['.......', '.......', '.k.k.k.', '.......', '.......', '.......', '.......'],
  think: ['..kkk..', '.k...k.', '.....k.', '...kk..', '...k...', '.......', '...k...'],
  coin: ['..yyy..', '.yYyyy.', 'yyYyyyy', 'yyYyyyy', 'yyYyyyy', '.yYyyy.', '..yyy..'],
  sleep: ['.......', '.bbbbb.', '....b..', '...b...', '..b....', '.bbbbb.', '.......'],
  heart: ['.......', '.hh.hh.', 'hhhhhhh', 'hhhhhhh', '.hhhhh.', '..hhh..', '...h...'],
  angry: ['r.....r', '.r...r.', '..r.r..', '.......', '..r.r..', '.r...r.', 'r.....r'],
  ill: ['.......', '.ggggg.', 'ghhhhhg', 'ghhhhhg', 'wwwwwww', '.w...w.', '.......'],
  wow: ['...r...', '...r...', '...r...', '...r...', '.......', '...r...', '.......'],
  rest: ['..g....', '.g..g..', '..g..g.', '.......', 'rrrrrr.', 'rrrrrrr', '.rrrr..'],
};
export function bubbles() {
  const out = {};
  const palette = { w: '#e8dfc8', r: '#b5483a', k: '#3a302a', y: '#eeb33b', Y: '#c48d24', b: '#3f6fa8', g: '#a9a294', h: '#d8506f' };
  for (const [name, rows] of Object.entries(ICONS)) {
    const [img, ctx] = canvas(13, 15);
    ctx.fillStyle = '#fffdf6';
    ctx.fillRect(2, 1, 9, 11);
    ctx.fillRect(1, 2, 11, 9);
    ctx.fillRect(5, 12, 3, 1);
    ctx.fillRect(6, 13, 1, 1);
    stamp(ctx, rows, palette, 3, 3);
    out[name] = outline(img, '#3a302a');
  }
  return out;
}
