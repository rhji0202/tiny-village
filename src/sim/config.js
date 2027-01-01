// 마을의 모든 수치. 균형을 바꾸고 싶으면 이 파일만 고치면 된다.
// 돈과 물건은 전부 정수다. 그래야 돈의 총합이 1냥도 어긋나지 않는다.

export const HOURS_PER_DAY = 24;
export const DAYS_PER_YEAR = 360;
export const HOURS_PER_YEAR = HOURS_PER_DAY * DAYS_PER_YEAR;

export const DEFAULT_CONFIG = {
  population: 10,
  startHour: 6, // 첫날은 아침 6시에 시작한다
  startJobs: ['farmer', 'farmer', 'farmer', 'farmer', 'woodcutter', 'woodcutter', 'woodcutter', 'cook', 'cook', 'cook'],

  // 욕구 (0~100)
  hungerAwake: 4, // 깨어 있을 때 시간당
  hungerAsleep: 2,
  startHunger: [30, 50],
  startFatigue: [0, 15],
  mealRelief: 42, // 한 끼가 덜어 주는 배고픔
  hungerEat: 40, // 집에 있을 때 밥을 차리는 기준
  hungerShop: 50, // 집에 음식이 없을 때 시장으로 나서는 기준
  hungerNoOuting: 65, // 이만큼 고프면 놀러 나가지 않는다
  hungerLate: 70, // 밤늦게는 이만큼은 고파야 차린다
  lateHour: 22,
  hungerCritical: 78, // 하던 일을 멈추는 기준
  starveHours: 72, // 배고픔 100인 채 버티는 시간 (3일)
  fatigueAwake: 5,
  fatigueWork: 1, // 일하면 추가로 쌓인다
  fatigueSleep: -12,
  fatigueExhausted: 97,
  fatigueToSleep: 25, // 밤에 이만큼은 피곤해야 눕는다
  fatigueRested: 20, // 아침에 이만큼 풀리면 일어난다
  fatigueHungryWake: 60, // 배가 몹시 고프면 이만큼만 풀려도 깬다
  sleepHours: 9,

  // 하루 일과: 일어난 뒤, 잠들기 전의 시간
  workAfterWake: 1,
  workBeforeBed: 3,
  shopBeforeBed: 1,
  outingHour: 15,

  // 생산: 재능 100인 사람이 1시간 일한 결과 (1000 = 1개)
  grainPerHour: 1000,
  woodPerHour: 620,
  cookPerHour: 750, // 요리 1회분
  recipe: { grain: 2, wood: 1, food: 2 },

  // 시장: 재고가 target이면 base 가격, 비면 3배까지 오르고 쌓이면 내린다
  goods: {
    grain: { base: 10, target: 100, cap: 500, start: 100 },
    wood: { base: 16, target: 60, cap: 300, start: 60 },
    food: { base: 28, target: 80, cap: 400, start: 80 },
  },
  priceScarcity: 3,
  marketMoney: 9000,

  // 주민: [최소, 최대]에서 시드로 뽑는다
  startMoney: [150, 420],
  startFood: [2, 4],
  talent: [80, 125], // 직업마다 따로
  workHours: [6, 10],
  bedtime: [20, 22],
  comfortMoney: [260, 640], // 이만큼 모으면 쉬어도 된다고 느낀다
  restUntil: 0.8, // 쉬는 날에도 돈이 목표의 이 비율 아래로 줄면 다시 일한다
  pantry: [3, 6], // 집에 두고 싶은 끼니 수
  sociable: [10, 70], // 저녁에 장터로 놀러 나갈 확률(%)

  holdBelow: 0.62, // 기준가의 이 배수보다 싸면 팔지 않고 버틴다
  holdMoney: 130, // 다만 이 돈보다 적게 가졌으면 그냥 판다
  sellMargin: 0.9, // 파는 동안 값이 내려갈 것을 감안해 이만큼만 받는다고 본다
  sellTrip: 3, // 팔 물건이 이만큼은 모여야 일부러 시장에 간다
  fewMeals: 3, // 집에 음식이 이보다 적으면 사러 나선다
  storeLimit: 24, // 팔 물건이 이만큼 쌓이면 일을 쉰다
  richStillWorksAbove: 1.05, // 물건값이 기준가의 이 배수를 넘으면 쉬던 사람도 일한다. 부유할수록 더 올라야 움직인다
  richStillWorksMax: 1.2,
  poorPantry: 2, // 살림이 빠듯하면 집에 두는 끼니도 줄인다
  poorExtraHours: 3, // 살림이 빠듯하면 더 오래 일한다
  cookSupplyDays: 2, // 재료는 며칠 치를 사 두는가
  cookMinGain: 12, // 요리 한 번에 이만큼은 남아야 재료를 산다. 헐값에 만들어 다 같이 가난해지는 것을 막는다
  cookCapitalBatches: 1, // 이만큼의 재료를 살 돈이 없으면 요리사를 할 수 없다고 본다

  // 전직
  reconsiderChance: 5, // 하루에 전직을 떠올릴 확률(%)
  reconsiderChancePoor: 30, // 살림이 빠듯할 때
  poorMoney: 110, // 이보다 적으면 살림이 빠듯하다고 느낀다
  reconsiderGain: 1.5, // 벌이가 이만큼 나아야 고민을 시작한다
  reconsiderGainUrgent: 1.05, // 당장 먹고살기 어려우면 조금만 나아도 옮긴다
  bigGain: 2.6, // 벌이가 이만큼 차이 나면 누구나 눈여겨본다
  mealsPerDay: 2, // 하루치 끼니. 이보다 적게 가졌거나 못 벌면 급하다고 느낀다
  settleDaysUrgent: 3,
  shelfFull: 0.95, // 시장 선반이 이만큼 차면 만들어도 팔 데가 없다고 본다
  shelfEmpty: 5, // 시장 재고가 이보다 적으면 거의 없다고 느낀다
  crowdNormal: 3,
  crowdAversion: 0.18, // 같은 일을 하는 사람이 crowdNormal보다 한 명 많을 때마다 벌이를 이 비율로 낮춰 본다
  settleDays: 20, // 새 일을 시작하면 이만큼은 해 본다
  attachPerDay: 0.01, // 오래 한 일일수록 더 나은 벌이라야 떠난다
  attachMax: 0.8,
  attachMaster: 0.4, // 명인이거나 명인을 꿈꾸면 더 떠나기 싫다
  mullDays: 2,
  mullDaysPoor: 1,
  priceMemory: 0.3, // 평소 가격에 오늘 가격을 섞는 비율

  // 성격과 꿈
  chattySociable: 25,
  dreams: { rich: 900, feast: 480, friends: 3, master: 100 }, // 돈(냥), 돈(냥), 친구 수, 날수
  dreamSteps: { rich: 250, friends: 1 }, // 한 번 이룬 꿈을 다시 꾸면 이만큼 더 크게 꾼다
  dreamNear: 0.66, // 이만큼 왔으면 이룰지 궁금해진다

  // 사이 (-100~100). 가까워질 때와 멀어질 때의 문턱을 달리해 하루걸러 뒤집히지 않게 한다
  startBond: [-5, 18],
  oldFriends: 55,
  oldFoes: -60,
  friendAt: 40, friendUntil: 22,
  bestAt: 80, bestUntil: 60,
  foeAt: -35, foeUntil: -12,
  pairBase: 30, // 장터에서 서로를 찾는 정도 = 이 값 + 사이
  pairMin: 5, // 앙숙이라도 가끔은 마주친다
  chatWarmth: [1, 4],
  chattyWarmth: 1,
  quarrelChance: 16, // 다툴 까닭이 있을 때 (%)
  quarrelFriend: 10,
  quarrelSore: 45, // 앙숙이거나 못 받은 돈이 있을 때
  quarrelHurt: [18, 40],
  envyMoney: 450,
  envyTimes: 3,
  makeupChance: 14, // 앙숙이 마주쳤을 때 (%)
  makeupFeast: 20, // 잔치에서는 더 잘 풀린다
  makeupScore: 8,
  fadeAfter: 10, // 이만큼 못 만나면
  fadeEvery: 3, // 며칠에 1씩 옅어진다

  // 빌린 돈
  lendMoney: 260, // 이보다 많이 가진 사람만 빌려준다
  lendTrust: 15,
  lendTrustWarm: 0,
  lendTens: [5, 9], // 10냥 단위
  lendDays: 8,
  lendExtend: 6,
  lendWarmth: 6,
  repayKeep: 40, // 갚고도 이만큼은 남아야 갚는다
  repayWarmth: 10,
  repayLate: 3,
  brokenPromise: 20,

  // 밥 나누기: 이 시각에, 살 길 없이 배고픈 이웃이 있으면 음식이 넉넉한 사람이 한 끼를 준다
  shareHours: [9, 18],
  shareFrom: 3,
  shareWarmth: 12,

  // 잔치
  feastNotice: 3, // 며칠 전에 알리는가
  feastStart: 17,
  feastEnd: 19,
  feastSpare: 1.2, // 아침에 셈한 음식값보다 이만큼은 더 있어야 잔치를 연다
  feastGap: 12, // 잔치가 끝나고 다음 잔치를 알릴 때까지
  feastRetry: 5,
  feastWarmth: 6,
  foeComes: 40, // 앙숙의 잔치에도 갈 확률(%)

  newsHour: 9, // 빚을 갚고 잔치를 알리는 시각
  maxEvents: 120,

  // 마을 소식이 되는 기준 (기준가의 배수)
  news: { high: 1.45, low: 0.62, calm: [0.85, 1.25], restock: 0.33, richerBy: 1.1, restAfterDays: 30 },
  goodPrice: 1.25, // 이유를 말할 때 '값이 좋다'고 느끼는 기준
};
