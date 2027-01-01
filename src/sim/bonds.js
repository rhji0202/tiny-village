// 주민 사이를 읽는 함수들. 상태를 바꾸지 않는다. 바꾸는 일은 story.js가 한다.
export const TALKS = new Set(['chat', 'quarrel', 'makeup']);
export const STAGES = { best: '단짝', friend: '친구', plain: '이웃', foe: '앙숙' };

export const NATURES = {
  chatty: '수다스러운',
  hot: '욱하는',
  warm: '정 많은',
  proud: '자존심 센',
  diligent: '부지런한',
  easy: '느긋한',
};

const key = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);
export const bondOf = (v, a, b) => v.bonds[key(a, b)];
export const setBond = (v, a, b, bond) => (v.bonds[key(a, b)] = bond);
export const isFriend = (bond) => bond.stage === 'friend' || bond.stage === 'best';
const withStage = (v, r, test) => v.residents.filter((o) => o.alive && o.id !== r.id && test(bondOf(v, r.id, o.id)));
export const friendsOf = (v, r) => withStage(v, r, isFriend);
export const foesOf = (v, r) => withStage(v, r, (b) => b.stage === 'foe');

/** 꿈마다 얼마나 왔는지: [지금, 목표] */
export function dreamProgress(v, r) {
  const goal = v.config.dreams[r.dream];
  const now = { rich: r.money, feast: r.money, friends: friendsOf(v, r).length, master: r.jobDays }[r.dream];
  return [Math.min(now, goal), goal];
}
export const dreamText = (v, r) => {
  const goal = v.config.dreams[r.dream];
  return { rich: `${goal}냥을 모아 큰 부자 되기`, feast: `${goal}냥을 모아 잔치 열기`, friends: `친구 ${goal}명 사귀기`, master: `한 가지 일을 ${goal}일 이어 명인 되기` }[r.dream];
};
