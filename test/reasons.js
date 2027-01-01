// 주민이 말하는 이유가 사실인지 확인하는 규칙. 시뮬레이션의 코드를 믿지 않고 상태에서 따로 셈한다.
import assert from 'node:assert/strict';
import { ageOf, bondOf, homeFood, housemates, kinWord } from '../src/sim/bonds.js';
import { buyPrice, sellPrice } from '../src/sim/market.js';
import { explain } from '../src/sim/village.js';

const grainAtHome = (v, r) => housemates(v, r.home).reduce((sum, o) => sum + o.goods.grain, 0);
// 이유 문장마다 그 말이 참이 되는 조건. 여기 없는 문장이 나오면 실패한다.
const TRUE_WHEN = [
  [/^돈이 넉넉해서/, (v, r) => r.dayOff && r.money >= r.comfort],
  [/^하루 쉬기로 마음먹어서/, (v, r) => r.dayOff && r.money < r.comfort && r.money >= r.comfort * 0.8],
  [/^남은 돈이 얼마 없어서/, (v, r) => r.money < 3 * buyPrice(v, 'food')],
  [/^(\d+)냥을 모으고 싶어서/, (v, r, m) => r.money < Number(m[1])],
  [/^조금 더 모아 두고 싶어서/, (v, r) => r.money >= r.comfort * 0.8 && (r.task.to ?? r.place) === WORKPLACE[r.job]],
  [/^(곡식|장작|음식)값이 올라/, (v, r, m) => sellPrice(v, good(m[1])) > v.config.goods[good(m[1])].base],
  [/^시장에 (곡식|장작|음식)[이가] 넉넉하지 않아서/, (v, r, m) => v.market.stock[good(m[1])] < v.config.goods[good(m[1])].target],
  [/^시장에 (곡식|장작|음식)[이가] 거의 없어서/, (v, r, m) => v.market.stock[good(m[1])] < 5],
  [/^시장에 (곡식|장작)[이가] 동나/, (v, r, m) => r.job === 'cook' && v.market.stock[good(m[1])] < 2],
  [/^재료 살 돈이 모자라서/, (v, r) => r.job === 'cook' && r.money < 2 * buyPrice(v, 'grain') + buyPrice(v, 'wood')],
  [/^재료값이 비싸/, (v) => 2 * buyPrice(v, 'grain') + buyPrice(v, 'wood') >= 2 * sellPrice(v, 'food')],
  [/^요리할 (곡식|장작)[이가] 떨어져서/, (v, r, m) => r.job === 'cook' && r.goods[good(m[1])] < 2],
  [/^창고에 (곡식|장작|음식) (\d+)개/, (v, r, m) => r.goods[good(m[1])] === Number(m[2])],
  [/^(곡식|장작|음식) (\d+)개를/, (v, r, m) => r.goods[good(m[1])] >= Number(m[2]) && (!/값이 좋을 때/.test(r.task.why) || sellPrice(v, good(m[1])) > v.config.goods[good(m[1])].base * 1.25)],
  [/^음식 살 돈을 마련하려고/, (v, r) => larder(v, r) === 0 && r.money < buyPrice(v, 'food')],
  [/^배가 몹시 고픈데 집에 음식이 없어서/, (v, r) => larder(v, r) === 0 && r.hunger >= 75],
  [/^배가 몹시 고픈데 집에는 아이 몫만 남아서/, (v, r) => {
    const waiting = housemates(v, r.home).filter((o) => o.job === null && o.ateToday === 0).length;
    return r.hunger >= 75 && r.ateToday > 0 && homeFood(v, r) > 0 && larder(v, r) <= waiting;
  }],
  [/^배가 고픈데 집에 음식이 없어서/, (v, r) => larder(v, r) === 0 && r.hunger >= 50],
  [/^배가 너무 고파서/, (v, r) => homeFood(v, r) > 0 && r.hunger >= 75],
  [/^배가 고프지만 시장에 음식이 없어서/, (v, r) => v.market.stock.food === 0 && larder(v, r) === 0 && r.hunger >= 50],
  [/^배가 고프지만 음식 살 돈이 없어서/, (v, r) => r.money < buyPrice(v, 'food') && larder(v, r) === 0 && r.hunger >= 50],
  [/^(자다 깨니|아침이라|한낮이 되니|하루를 보내고) 배가 고파서/, (v, r, m) => {
    const [from, to] = { '자다 깨니': [0, 4], 아침이라: [4, 11], '한낮이 되니': [11, 16], '하루를 보내고': [16, 24] }[m[1]];
    return r.hunger >= 40 && homeFood(v, r) > 0 && v.hour >= from && v.hour < to;
  }],
  [/^집에 음식이 다 떨어져서/, (v, r) => larder(v, r) === 0],
  [/^집에 음식이 (\d+)개뿐/, (v, r, m) => Number(m[1]) >= larder(v, r) && Number(m[1]) <= homeFood(v, r)],
  [/^음식을 넉넉히 사 두려고/, (v, r) => homeFood(v, r) >= 3],
  [/^밤이 깊어서/, (v) => v.hour >= 20 || v.hour < 4],
  [/^아직 이른 새벽이라/, (v) => v.hour >= 4 && v.hour < 8],
  [/^아직 피곤이 덜 풀려서/, (v, r) => r.fatigue > 0],
  [/^너무 지쳐서/, (v, r) => r.fatigue >= 90],
  [/^오늘 할 일을 마쳐서/, (v, r) => r.workedToday >= r.workHours - (ageOf(v, r) >= 60 ? 3 : 0)],
  [/^일할 시간이 지나서/, (v, r) => v.hour >= 17 && r.workedToday > 0],
  [/^하루가 저물어서/, (v, r) => v.hour >= 17 && r.workedToday === 0],
  [/^아침을 느긋하게/, (v) => v.hour < 12],
  [/^딱히 급한 일이 없어서/, (v, r) => !(r.hunger >= 50 && larder(v, r) === 0) && !(r.dayOff && r.money >= r.comfort && r.workedToday === 0 && v.hour > r.wake && v.hour < 17)],
  [/^사람들 얼굴이 보고 싶어서/, (v, r) => r.outing],
  [/^잔치를 여는 날이라서/, (v, r) => v.feast.host === r.id && v.feast.day === v.day],
  [/^(.+)의 잔치에 초대받아서/, (v, r, m) => v.residents[v.feast.host].name === m[1] && v.feast.day === v.day && !v.feast.skip.includes(r.id)],
  [/^오늘 잔치에 쓸 돈을 아끼려고/, (v, r) => r.job === 'cook' && v.feast.host === r.id && v.feast.day === v.day],
  [/^앙숙 (.+)의 잔치에 가기 싫어서/, (v, r, m) => v.residents[v.feast.host].name === m[1] && v.feast.day === v.day && bondOf(v, r.id, v.feast.host).score < 0],
  [/^빌려준 돈을 아직 못 받아서/, (v, r) => v.debts.some((d) => d.from === r.id && d.to === r.task.with && d.late > 0)],
  [/^빌린 돈을 재촉받아서/, (v, r) => v.debts.some((d) => d.to === r.id && d.from === r.task.with && d.late > 0)],
  [/^지난 일이 아직 풀리지 않아서/, (v, r) => bondOf(v, r.id, r.task.with).stage === 'foe'],
  [/^(.+)[이가] 훨씬 부유한 게 샘나서/, (v, r, m) => v.residents[r.task.with].name === m[1] && v.residents[r.task.with].money > r.money * 2],
  [/^(.+)[이가] 샘내는 말에 발끈해서/, (v, r, m) => v.residents[r.task.with].name === m[1] && r.money > v.residents[r.task.with].money * 2],
  [/^둘 다 (곡식|장작|음식)[을를] 파는 경쟁자라서/, (v, r, m) => [r, v.residents[r.task.with]].every((o) => WORKPLACE[o.job] === { 곡식: 'field', 장작: 'forest', 음식: 'kitchen' }[m[1]])],
  [/^(.+)[과와] 다툰 일을 풀고 싶어서/, (v, r, m) => v.residents[r.task.with].name === m[1] && bondOf(v, r.id, r.task.with).madeUp === v.day],
  [/^재료값을 빼면 남는 게 너무 적어서/, (v, r) => r.job === 'cook' && 2 * sellPrice(v, 'food') - 2 * buyPrice(v, 'grain') - buyPrice(v, 'wood') < v.config.cookMinGain],
  [/^(.+)[을를] 만나서/, (v, r, m) => {
    const friend = v.residents.find((o) => o.name === m[1]);
    return friend.alive && friend.place === 'market' && friend.task.kind === 'chat' && friend.task.with === r.id && r.task.with === friend.id;
  }],
  // 나이와 가족
  [/^집에 음식이 없어서/, (v, r) => larder(v, r) === 0 && r.hunger >= 50 && grainAtHome(v, r) >= 2],
  [/^음식은 못 사도 죽 쑬 곡식은 사려고/, (v, r) => larder(v, r) === 0 && (v.market.stock.food === 0 || r.money < buyPrice(v, 'food')) && r.money >= (2 - grainAtHome(v, r)) * buyPrice(v, 'grain')],
  [/^배고픈 (\S+)에게 먹일 음식이 없어서/, (v, r, m) => larder(v, r) === 0 && housemates(v, r.home).some((o) => o.name === m[1] && o.job === null && o.hunger >= 40)],
  [/^돌림병에 걸려서/, (v, r) => r.ill?.plague === true && r.ill.until >= v.day && v.trials.at(-1).sick.includes(r.id)],
  [/^돌림병이 옮을까 봐/, (v, r) => r.outing && !r.ill && v.hour >= 15 && v.hour < r.bedtime - 1 && r.hunger < 65 && r.nature !== 'chatty' && v.trials.at(-1).recovered === null && v.residents.some((o) => o.alive && o.ill?.plague)],
  [/^흉년이라 한 줌이라도 더 거두려고/, (v, r) => r.job === 'farmer' && v.trials.at(-1).kind === 'famine' && v.day >= v.trials.at(-1).start && v.day < v.trials.at(-1).until],
  [/^떠돌이 상인이 왔다기에/, (v, r) => v.trader !== null && !r.ill && !v.trader.seen.includes(r.id)],
  [/^몸이 아파서/, (v, r) => r.ill && !r.ill.plague && v.day <= r.ill.until && ageOf(v, r) >= 60],
  [/^(\S+) (\S+)[을를] 떠나보낸 슬픔에/, (v, r, m) => v.residents.some((o) => !o.alive && o.name === m[2] && kinWord(v, r, o) === m[1] && v.day - o.died < 3)],
  [/^나이가 들어 일손을 놓아서/, (v, r) => ageOf(v, r) >= 70],
  [/^(\S+)[과와] 혼인하는 날이라서/, (v, r, m) => v.wedding.day === v.day && v.wedding.pair.includes(r.id) && v.wedding.pair.some((id) => v.residents[id].name === m[1])],
  [/^(\S+)[과와] (\S+)의 혼례를 축하하려고/, (v, r, m) => v.wedding.day === v.day && !v.wedding.pair.includes(r.id) && v.wedding.pair.map((id) => v.residents[id].name).join() === `${m[1]},${m[2]}`],
  [/^아직 어려서/, (v, r) => ageOf(v, r) < 4],
  [/^(\S+)[이가] 아직 어려서/, (v, r, m) => v.residents.some((o) => o.alive && o.name === m[1] && o.home === r.home && o.parents.includes(r.id) && ageOf(v, o) < 4)],
  [/^아침부터 심심해서/, (v, r) => r.job === null && v.hour >= 9 && v.hour < 12],
  [/^더 놀고 싶어서/, (v, r) => r.job === null && v.hour >= 12 && v.hour < 17],
  [/^날이 저물어서/, (v, r) => r.job === null && v.hour >= 17],
  [/^아직 이른 아침이라/, (v, r) => r.job === null && v.hour < 9],
  [/^놀다 보니 출출해서/, (v, r) => r.job === null && r.hunger >= 50],
];
/** 이번 시간에 다른 식구의 상에 오른 것을 빼고 집에 남은 음식 */
const larder = (v, r) => Math.max(0, homeFood(v, r) - housemates(v, r.home).filter((o) => o !== r && o.task.kind === 'eat' && !o.task.porridge).length);
const WORKPLACE = { farmer: 'field', woodcutter: 'forest', cook: 'kitchen' };
const GOING = { home: '집에', market: '시장에', field: '밭에', forest: '숲에', kitchen: '부엌에', yard: '골목에' };
// 하는 일을 말하는 문장이 실제 행동, 장소와 맞는지
const DOING = {
  walk: (r) => r.task.to !== r.place && r.task.doing === `${GOING[r.task.to]} 가는 중`,
  sleep: (r) => r.place === 'home' && r.task.doing === '자는 중',
  eat: (r) => r.place === 'home' && r.task.doing === (r.task.porridge ? '곡식으로 죽을 쑤어 먹는 중' : '밥을 먹는 중'),
  rest: (r) => r.place === 'home' && /^(집에서 쉬는|집에서 노는|집에 누워 있는|집에서 아기를 돌보는|아기 이불에 누워 있는|집에서 아장아장 걷는|어른을 기다리는) 중$/.test(r.task.doing),
  play: (r) => r.place === 'yard' && r.job === null && r.task.doing === '골목에서 뛰노는 중',
  wed: (r, v) => r.place === 'market' && v.wedding.pair.includes(r.id) && r.task.doing === '장터에서 혼례를 올리는 중',
  work: (r) => r.place === WORKPLACE[r.job] && /(밭|숲|부엌)에서/.test(r.task.doing),
  trade: (r) => r.place === 'market' && /장을 보는|흥정하는/.test(r.task.doing),
  stroll: (r) => r.place === 'market' && /장터를 거니는/.test(r.task.doing),
  browse: (r) => r.place === 'market' && r.task.doing === '상인의 물건을 구경하는 중',
  feast: (r) => r.place === 'market' && /잔치 음식을 먹는/.test(r.task.doing),
  quarrel: (r, v) => r.place === 'market' && /말다툼하는/.test(r.task.doing) && v.residents[r.task.with].task.with === r.id,
  makeup: (r, v) => r.place === 'market' && /화해하는/.test(r.task.doing) && v.residents[r.task.with].task.with === r.id,
  chat: (r) => r.place === 'market' && /장터에서 이야기하는/.test(r.task.doing),
};
const good = (word) => ({ 곡식: 'grain', 장작: 'wood', 음식: 'food' })[word];

/** 살아 있는 모두의 이유와 하는 일이 지금 상태와 맞는지. step 직후의 상태가 곧 결정할 때의 상태다 */
export function checkReasons(v) {
  for (const r of v.residents) {
    if (!r.alive) continue;
    const rule = TRUE_WHEN.find(([pattern]) => pattern.test(r.task.why));
    assert.ok(rule, `확인할 방법이 없는 이유: ${explain(r)}`);
    assert.ok(rule[1](v, r, r.task.why.match(rule[0])), `시드 ${v.seed}, ${v.day}일 ${v.hour}시, ${r.name}: "${explain(r)}"은 사실이 아니다`);
    assert.ok(DOING[r.task.kind](r, v), `${explain(r)}: 실제로는 ${r.place}에서 ${r.task.kind}`);
  }
}
