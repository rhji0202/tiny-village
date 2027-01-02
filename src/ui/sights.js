// 볼거리: 시간을 건너뛰다 멈춰 설 만한 일. 마을 상태는 읽기만 한다.

// 빚과 물건 사기처럼 잦고 작은 일은 마을 전체를 볼 때는 지나치고, 한 사람을 따라갈 때만 멈춘다
const NEWS = new Set(['famine', 'plague', 'death', 'birth', 'wedding', 'grown', 'dream', 'friend', 'job', 'family', 'feast']);
const PERSONAL = new Set([...NEWS, 'debt', 'ill', 'trader', 'money', 'think', 'rest']);

/** 지금 벌어지고 있는 장면들. key는 같은 장면에 두 번 멈추지 않게 가려 준다 */
function scenes(v) {
  const out = [];
  const living = v.residents.filter((r) => r.alive);
  for (const r of living) {
    const { kind, with: other } = r.task;
    if ((kind === 'quarrel' || kind === 'makeup') && r.id < other) out.push({ key: `${kind}:${r.id}:${other}:${v.day}`, ids: [r.id, other] });
  }
  for (const kind of ['wed', 'feast']) {
    const ids = living.filter((r) => r.task.kind === kind).map((r) => r.id);
    if (ids.length) out.push({ key: `${kind}:${v.day}`, ids });
  }
  return out;
}

/** who를 주면 그 사람의 일만 찾는다 */
export function createSights() {
  const seen = new Set();
  return {
    /** 지금 보이는 장면은 이미 본 것으로 친다 */
    skip(v) {
      for (const s of scenes(v)) seen.add(s.key);
    },
    /** 방금 지난 1시간에 새로 생긴 볼거리 { ids, event, acting }. acting은 지금 벌어지는 장면인지, fresh는 그 1시간의 소식 */
    find(v, fresh, who = null) {
      const now = scenes(v).filter((s) => !seen.has(s.key) && (who === null || s.ids.includes(who)));
      for (const s of now) seen.add(s.key);
      const told = (e) => (e.kind === 'feast' && seen.has(`feast:${v.day}`)) || (e.kind === 'wedding' && seen.has(`wed:${v.day}`)); // 이미 본 잔치와 혼례의 뒷소식
      const arrived = (e) => e.kind === 'trader' && e.who === null && v.trader !== null; // 떠나는 길에는 멈추지 않는다
      const event = fresh.find((e) => (who === null ? (NEWS.has(e.kind) && !told(e)) || arrived(e) : PERSONAL.has(e.kind) && (e.who === who || e.other === who))) ?? null;
      if (!now.length && !event) return null;
      return { ids: now[0]?.ids ?? [event.who, event.other].filter((id) => id !== null), event, acting: now.length > 0 };
    },
    reset: () => seen.clear(),
  };
}
