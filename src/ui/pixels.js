// 픽셀 그림 도구. 모든 그림은 이 저장소의 코드로 그린다. 외부 이미지는 없다.

export function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

/** 글자 하나가 픽셀 하나인 그림을 그린다. 팔레트에 없는 글자는 투명 */
export function stamp(ctx, rows, palette, x = 0, y = 0, flip = false) {
  rows.forEach((row, j) => {
    [...row].forEach((ch, i) => {
      if (!palette[ch]) return;
      ctx.fillStyle = palette[ch];
      ctx.fillRect(x + (flip ? row.length - 1 - i : i), y + j, 1, 1);
    });
  });
}

/** 그림 둘레에 1픽셀 외곽선을 두른다. 배경과 섞이지 않고 또렷해진다 */
export function outline(source, color) {
  const { width: w, height: h } = source;
  const [out, ctx] = canvas(w, h);
  const src = source.getContext('2d').getImageData(0, 0, w, h).data;
  const solid = (x, y) => x >= 0 && y >= 0 && x < w && y < h && src[(y * w + x) * 4 + 3] > 0;
  ctx.fillStyle = color;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!solid(x, y) && (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1))) ctx.fillRect(x, y, 1, 1);
    }
  }
  ctx.drawImage(source, 0, 0);
  return out;
}

/** 자리마다 늘 같은 무늬를 주는 값 (0~1). 난수가 아니라 좌표의 함수다 */
export function grain(x, y, salt = 0) {
  let n = Math.imul(x + 101, 374761393) + Math.imul(y + 57, 668265263) + Math.imul(salt + 13, 2147483647);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export const rect = (ctx, color, x, y, w, h) => {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
};

/** 속이 찬 픽셀 타원 */
export function blob(ctx, color, cx, cy, rx, ry) {
  ctx.fillStyle = color;
  for (let y = -ry; y <= ry; y++) {
    const half = Math.round(rx * Math.sqrt(1 - (y * y) / (ry * ry + 0.01)));
    ctx.fillRect(Math.round(cx - half), Math.round(cy + y), half * 2 + 1, 1);
  }
}
