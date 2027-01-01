// 카메라. 마을 전체를 보다가 한곳으로 다가가고, 사람을 따라간다. 좌표는 모두 월드 픽셀이다.
export function createCamera(world) {
  const wide = { x: world.w / 2, y: world.h / 2, zoom: 1 };
  const now = { ...wide };

  /** 화면에 담기는 네모. 마을 밖은 보여 주지 않는다 */
  function view() {
    const w = world.w / now.zoom;
    const h = world.h / now.zoom;
    const inside = (c, half, max) => Math.max(half, Math.min(max - half, c));
    return { x: inside(now.x, w / 2, world.w) - w / 2, y: inside(now.y, h / 2, world.h) - h / 2, w, h };
  }
  const still = (t) => Math.abs(t.zoom - now.zoom) < 0.004 && Math.hypot(t.x - now.x, t.y - now.y) < 0.15;

  return {
    view,
    /** target으로 부드럽게 다가간다. 아직 움직이는 중이면 true */
    update(target, seconds) {
      const to = target ?? wide;
      if (still(to)) {
        Object.assign(now, to);
        return false;
      }
      const k = 1 - Math.exp(-seconds * 4);
      for (const key of ['x', 'y', 'zoom']) now[key] += (to[key] - now[key]) * k;
      return true;
    },
    jump: (target) => Object.assign(now, target ?? wide),
  };
}
