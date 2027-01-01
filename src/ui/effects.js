// 사건의 연출: 다툴 때의 먼지, 화해의 하트, 꿈을 이룬 꽃가루, 잔치의 불꽃. 그림일 뿐 마을에는 아무 영향이 없다.
import { rect } from './pixels.js';

const PARTY = ['#d8503f', '#eeb33b', '#2f9c8f', '#e88aa8', '#fffdf6', '#3f7fc1'];
const HEART = ['.h.h.', 'hhhhh', 'hhhhh', '.hhh.', '..h..'];
const LIMIT = 260; // 느린 기기를 위해 한 번에 떠 있는 조각 수를 묶는다
const any = (list) => list[Math.floor(Math.random() * list.length)];
const between = (a, b) => a + Math.random() * (b - a);

export function createEffects() {
  let bits = [];
  const emit = (bit) => {
    if (bits.length < LIMIT) bits.push({ vx: 0, vy: 0, fall: 0, age: 0, size: 1, ...bit });
  };

  const effects = {
    hearts(x, y, count = 5) {
      for (let i = 0; i < count; i++) emit({ kind: 'heart', x: x + between(-9, 9), y: y + between(-4, 4), vx: between(-4, 4), vy: between(-22, -12), life: between(0.9, 1.7), color: any(['#d8506f', '#e88aa8']) });
    },
    dust(x, y) {
      emit({ x: x + between(-10, 10), y: y + between(-3, 6), vx: between(-16, 16), vy: between(-14, -3), life: 0.6, size: 3, color: any(['#e9dcc0', '#cdb98f']) });
      emit({ x: x + between(-7, 7), y: y - 12, vx: between(-34, 34), vy: between(-34, -12), fall: 60, life: 0.45, size: 2, color: any(['#d8503f', '#eeb33b']) });
    },
    confetti(x, y, count = 40) {
      for (let i = 0; i < count; i++) emit({ x, y, vx: between(-45, 45), vy: between(-85, -25), fall: 85, life: between(1.2, 2.2), size: 2, color: any(PARTY) });
    },
    /** 하늘로 올라가 터지는 불꽃 */
    firework(x, y) {
      emit({ kind: 'rocket', x, y, vy: -95, life: between(0.6, 0.9), size: 2, color: '#fff3c0' });
    },
    /** 한 사람에게서 다른 사람에게 건너가는 것 */
    pass(from, to, color) {
      for (let i = 0; i < 5; i++) emit({ kind: 'pass', from, to, x: from.x, y: from.y, age: -i * 0.14, life: 0.8, size: 3, color });
    },
    update(seconds) {
      const burst = [];
      for (const b of bits) {
        b.age += seconds;
        if (b.kind === 'pass') {
          const k = Math.max(0, Math.min(1, b.age / b.life));
          b.x = b.from.x + (b.to.x - b.from.x) * k;
          b.y = b.from.y + (b.to.y - b.from.y) * k - Math.sin(k * Math.PI) * 14;
          continue;
        }
        b.vy += b.fall * seconds;
        b.x += b.vx * seconds;
        b.y += b.vy * seconds;
        if (b.kind === 'rocket' && b.age >= b.life) burst.push(b);
      }
      bits = bits.filter((b) => b.age < b.life);
      for (const b of burst) {
        const colors = [any(PARTY), any(PARTY)];
        for (let i = 0; i < 26; i++) {
          const turn = (i / 26) * Math.PI * 2;
          const speed = i % 2 ? 42 : 26;
          emit({ x: b.x, y: b.y, vx: Math.cos(turn) * speed, vy: Math.sin(turn) * speed, fall: 18, life: between(0.8, 1.3), size: 2, color: colors[i % 2] });
        }
      }
    },
    draw(g) {
      for (const b of bits) {
        if (b.age < 0) continue;
        const left = 1 - b.age / b.life;
        g.globalAlpha = Math.min(1, left * 2);
        const [x, y] = [Math.round(b.x), Math.round(b.y)];
        if (b.kind === 'heart') {
          HEART.forEach((row, j) => [...row].forEach((ch, i) => ch === 'h' && rect(g, b.color, x - 2 + i, y - 2 + j, 1, 1)));
        } else rect(g, b.color, x, y, b.size, b.size);
      }
      g.globalAlpha = 1;
    },
    clear: () => (bits = []),
    get count() {
      return bits.length;
    },
  };
  return effects;
}
