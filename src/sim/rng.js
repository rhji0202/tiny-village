// 시드 난수 (mulberry32). 난수 상태도 마을 상태 안에 있어 저장과 재현이 된다.
export function nextRandom(holder) {
  holder.rng = (holder.rng + 0x6d2b79f5) | 0;
  let t = holder.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const randInt = (holder, [min, max]) => min + Math.floor(nextRandom(holder) * (max - min + 1));
export const chance = (holder, percent) => nextRandom(holder) * 100 < percent;

export function shuffled(holder, list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randInt(holder, [0, i]);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
