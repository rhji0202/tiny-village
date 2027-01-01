// 마을 지도: 무엇이 어디에 있고, 어떤 길로 오가는지. 단위는 타일(16픽셀).
export const TILE = 16;
export const MAP = { w: 20, h: 25 };

const COLUMNS = [2, 6, 10, 14, 18];
export const HOMES = [...COLUMNS.map((x) => ({ x, y: 8.3, road: 9.1 })), ...COLUMNS.map((x) => ({ x, y: 18.6, road: 19.4 }))];
export const ROADS = { top: 9.1, middle: 15.1, bottom: 19.4, forest: 5.3, columns: [4, 16] };
export const PLAZA = { x: 5, y: 10.2, w: 10, h: 4.6 };
export const STALLS = [
  { good: 'grain', x: 6.7, y: 12 },
  { good: 'food', x: 10, y: 12 },
  { good: 'wood', x: 13.3, y: 12 },
];
export const KITCHEN = { x: 17.9, y: 13 };
export const WELL = { x: 2, y: 13.6 };
export const POND = { x: 1.9, y: 12.6 };
export const FIELD = { x: 0.6, y: 20.5, w: 18.8, h: 4 };
export const TREES = [
  [0.9, 2.2], [2.6, 1.5], [4.3, 2.4], [6.1, 1.4], [7.8, 2.3], [9.6, 1.5], [11.4, 2.4], [13.2, 1.4], [15, 2.3], [16.9, 1.5], [18.8, 2.3],
  [1.5, 4.1], [18.6, 4.2], [5.2, 3.9], [14.3, 3.9], [9.8, 3.7],
  [0.5, 10.6], [2.2, 10.8], [0.6, 15], [19.5, 10.4], [0.3, 7], [19.8, 7.2], [0.3, 17.4], [19.8, 17.4],
];

// 잔칫날 장터에 놓는 긴 상
export const TABLE = { x: 5.7, y: 13.75, w: 8.6 };

// 아이들이 노는 골목: 아랫집 사이의 풀밭 두 곳
const YARD = [[7.7, 16.9], [12.3, 16.9], [8.3, 17.6], [11.7, 17.6], [7.6, 18.3], [12.4, 18.3]];
// 집 앞에 나와 쉬는 식구들의 자리
const DOORSTEP = [0.9, -0.9, 1.4, -1.4, 0.45, -0.45];

/** 마을에 처음 온 사람이 들어서는 길목 */
export const GATE = { x: 0.8, y: ROADS.middle, road: ROADS.middle };

/** 떠돌이 상인이 수레를 세우는 곳과, 구경하는 사람들이 서는 곳 */
export const CART = { x: 5.5, y: 15.75, road: ROADS.middle };
const ONLOOKERS = [[5.2, 14.3], [6.1, 14.5], [4.3, 14.5], [3.5, 15], [7, 14.6], [3.6, 16], [7.8, 14.9], [4.4, 16.4]];

/**
 * 그 장소에서 이 주민이 서는 자리.
 * turn은 집 식구, 부엌에 있는 사람, 이야기하는 짝 가운데 몇 번째인지, slot은 살아 있는 사람마다 하나씩 가진 번호
 */
export function spot(r, kind = 'rest', turn = 0, slot = r.id) {
  const i = slot % 10;
  const second = slot >= 10; // 열한 번째부터는 앞사람들 사이에 선다
  const home = HOMES[r.home];
  if (r.place === 'home') return { ...home, x: home.x + (kind === 'rest' ? DOORSTEP[turn % DOORSTEP.length] : 0), y: home.y + (kind === 'rest' && turn > 1 ? 0.25 : 0) };
  if (r.place === 'field') return { x: 1.7 + i * 1.85 - (second ? 0.9 : 0), y: 21.6 + (i % 2) * 1.6 + (second ? 0.8 : 0), road: ROADS.bottom };
  if (r.place === 'forest') return { x: 1.9 + i * 1.8 - (second ? 0.9 : 0), y: 4.9 - (i % 2) * 0.5, road: ROADS.forest };
  if (r.place === 'yard') return { x: YARD[slot % YARD.length][0], y: YARD[slot % YARD.length][1], road: ROADS.middle };
  if (r.place === 'kitchen') return { x: 16.3 + (turn % 3) * 1.3 + (turn > 2 ? 0.65 : 0), y: 13.7 + Math.floor(turn / 3) * 0.8, road: ROADS.middle };
  if (kind === 'feast') return { x: 6.1 + i * 0.86 + (second ? 0.43 : 0), y: (i % 2 ? 15.2 : 13.3) + (second ? 0.35 : 0), road: ROADS.middle };
  if (kind === 'chat' || kind === 'party' || kind === 'guest') {
    const row = Math.floor(turn / 3) % 3;
    // 잔칫날에는 상을 피해, 혼례 때는 두 사람을 가리지 않게 선다
    const rows = { chat: [14.6, 13.8, 15.4], party: [15.2, 13.3, 15.9], guest: [15.1, 14.5, 15.7] }[kind];
    return { x: (row === 1 ? 7.1 : 6.2) + (turn % 3) * 3 + (r.id < r.task.with ? 0 : 1.5), y: rows[row], road: ROADS.middle };
  }
  if (kind === 'browse') return { x: ONLOOKERS[slot % 8][0] + (slot > 7 ? 0.4 : 0), y: ONLOOKERS[slot % 8][1], road: ROADS.middle };
  if (kind === 'wed') return { x: turn ? 10.5 : 9.5, y: 13, road: ROADS.middle };
  if (kind === 'stroll') return { x: 14.6, y: 14.1, road: ROADS.middle };
  return { x: 5.9 + i * 0.9 - (second ? 0.45 : 0), y: 12.9 + (i % 2) * 0.5 + (second ? 0.25 : 0), road: ROADS.middle };
}

/** 건물을 뚫지 않고 길을 따라가는 꺾은선 */
export function route(from, to) {
  if (from.x === to.x && from.y === to.y) return [from];
  const points = [from];
  const plaza = (p) => p.road === ROADS.middle && p.x >= PLAZA.x && p.x <= PLAZA.x + PLAZA.w;
  if (from.road === to.road) {
    if (!plaza(from) || !plaza(to)) points.push({ x: from.x, y: from.road }, { x: to.x, y: to.road });
  } else {
    const cost = (x) => Math.abs(from.x - x) + Math.abs(to.x - x);
    const [a, b] = ROADS.columns;
    const column = cost(a) <= cost(b) ? a : b;
    points.push({ x: from.x, y: from.road }, { x: column, y: from.road }, { x: column, y: to.road }, { x: to.x, y: to.road });
  }
  points.push(to);
  return points;
}

/** 꺾은선을 t(0~1)만큼 간 자리와 바라보는 방향 */
export function along(points, t) {
  if (points.length === 1) return { ...points[0], dir: 'down' };
  const lengths = points.slice(1).map((p, i) => Math.abs(p.x - points[i].x) + Math.abs(p.y - points[i].y));
  let left = lengths.reduce((a, b) => a + b, 0) * Math.min(1, t);
  let dir = 'down';
  for (let i = 0; i < lengths.length; i++) {
    const [a, b] = [points[i], points[i + 1]];
    if (lengths[i] > 0) {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
      if (left <= lengths[i]) {
        const k = left / lengths[i];
        return { x: a.x + dx * k, y: a.y + dy * k, dir };
      }
    }
    left -= lengths[i];
  }
  const end = points.at(-1);
  return { x: end.x, y: end.y, dir };
}
