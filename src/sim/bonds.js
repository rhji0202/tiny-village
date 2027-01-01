// 주민 사이와 가족, 한집 식구를 읽는 함수들. 상태를 바꾸지 않는다. 바꾸는 일은 story.js와 family.js가 한다.
import { DAYS_PER_YEAR } from './config.js';

export const TALKS = new Set(['chat', 'quarrel', 'makeup']);
export const STAGES = { best: '단짝', friend: '친구', plain: '이웃', foe: '앙숙', family: '가족' };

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
export const dropBond = (v, a, b) => delete v.bonds[key(a, b)];
export const isFriend = (bond) => bond.stage === 'friend' || bond.stage === 'best';
const withStage = (v, r, test) => v.residents.filter((o) => o.alive && o.id !== r.id && test(bondOf(v, r.id, o.id)));
export const friendsOf = (v, r) => withStage(v, r, isFriend);
export const foesOf = (v, r) => withStage(v, r, (b) => b.stage === 'foe');

// ---------- 나이 ----------

export const ageOf = (v, r) => Math.floor(((r.alive ? v.day : r.died) - r.born) / DAYS_PER_YEAR);
/** 아직 일을 시작하지 않은 사람이 아이다 */
export const isChild = (r) => r.job === null;
/** 너무 어려 집 밖에 나가지 않는 아이 */
export const isBaby = (v, r) => isChild(r) && ageOf(v, r) < v.config.playAge;
export const isElder = (v, r) => ageOf(v, r) >= v.config.elderAge;
export const isIll = (r) => r.ill !== null;

// ---------- 가족 ----------

export const spouseOf = (v, r) => (r.spouse !== null && v.residents[r.spouse].alive ? v.residents[r.spouse] : null);
export const childrenOf = (v, r) => v.residents.filter((o) => o.parents.includes(r.id));

/** a에게 b가 누구인지: spouse, parent, child, sibling, grandparent, grandchild. 그 밖에는 null */
export function kinship(v, a, b) {
  if (a.spouse === b.id || b.spouse === a.id) return 'spouse';
  if (a.parents.includes(b.id)) return 'parent';
  if (b.parents.includes(a.id)) return 'child';
  if (a.parents.some((p) => b.parents.includes(p))) return 'sibling';
  if (a.parents.some((p) => v.residents[p].parents.includes(b.id))) return 'grandparent';
  if (b.parents.some((p) => v.residents[p].parents.includes(a.id))) return 'grandchild';
  return null;
}

const KIN_WORDS = {
  spouse: { f: '아내', m: '남편' },
  parent: { f: '어머니', m: '아버지' },
  child: { f: '딸', m: '아들' },
  grandparent: { f: '할머니', m: '할아버지' },
  grandchild: { f: '손녀', m: '손자' },
};
/** a가 b를 부르는 말 */
export function kinWord(v, a, b) {
  const kin = kinship(v, a, b);
  if (kin !== 'sibling') return KIN_WORDS[kin]?.[b.sex] ?? null;
  if (b.born > a.born) return b.sex === 'f' ? '여동생' : '남동생';
  return a.sex === 'f' ? { f: '언니', m: '오빠' }[b.sex] : { f: '누나', m: '형' }[b.sex];
}

const lineage = (v, r) => [r.id, ...r.parents, ...r.parents.flatMap((p) => v.residents[p].parents)];
/** 조부모까지 거슬러 올라가 같은 사람이 있으면 친척이다 (사촌, 삼촌, 고모까지) */
export const related = (v, a, b) => {
  const line = new Set(lineage(v, a));
  return lineage(v, b).some((id) => line.has(id));
};

export const isSingle = (v, r) => {
  const age = ageOf(v, r);
  return r.alive && !isChild(r) && !spouseOf(v, r) && !v.wedding?.pair.includes(r.id) && age >= v.config.marryAge[0] && age <= v.config.marryAge[1];
};
export const canMarry = (v, a, b) => a.sex !== b.sex && isSingle(v, a) && isSingle(v, b) && Math.abs(ageOf(v, a) - ageOf(v, b)) <= v.config.marryGap && !related(v, a, b);

// ---------- 한집 식구 ----------

export const housemates = (v, home) => v.residents.filter((r) => r.alive && r.home === home);
/** 집에 있는 음식. 한집 식구가 각자 사 온 것을 함께 먹는다 */
export const homeFood = (v, r) => v.residents.reduce((sum, o) => (o.alive && o.home === r.home ? sum + o.goods.food : sum), 0);
/** 한집 식구가 가진 곡식을 모두 모은 것 */
export const homeGrain = (v, home) => housemates(v, home).reduce((sum, o) => sum + o.goods.grain, 0);
/** 집에 있는 곡식을 모아 쑬 수 있는 죽 그릇 수 */
export const porridgeAt = (v, home) => Math.floor(homeGrain(v, home) / v.config.porridgeGrain);

// ---------- 꿈 ----------

/** 꿈마다 얼마나 왔는지: [지금, 목표] */
export function dreamProgress(v, r) {
  const goal = r.dreamGoal;
  const now = { rich: r.money, feast: r.money, friends: friendsOf(v, r).length, master: r.jobDays }[r.dream];
  return [Math.min(now, goal), goal];
}
export const dreamText = (r) => {
  const goal = r.dreamGoal;
  return { rich: `${goal}냥을 모아 큰 부자 되기`, feast: `${goal}냥을 모아 잔치 열기`, friends: `친구 ${goal}명 사귀기`, master: `한 가지 일을 ${goal}일 이어 명인 되기` }[r.dream];
};
