// 마을의 모든 수치. 균형을 바꾸고 싶으면 이 파일만 고치면 된다.
// 돈과 물건은 전부 정수다. 그래야 돈의 총합이 1냥도 어긋나지 않는다.

export const HOURS_PER_DAY = 24;
export const DAYS_PER_YEAR = 360;
export const HOURS_PER_YEAR = HOURS_PER_DAY * DAYS_PER_YEAR;

export const DEFAULT_CONFIG = {
  startHour: 6, // 첫날은 아침 6시에 시작한다
  // 처음 사는 사람들: 혼자 사는 둘, 노부부, 곧 아기가 태어날 젊은 부부와 아이, 다 큰 자식을 둔 부부
  startFolk: [
    { age: 23, sex: 'f', home: 0 },
    { age: 27, sex: 'm', home: 1, parents: [2, 3] },
    { age: 62, sex: 'm', home: 2, spouse: 3 },
    { age: 59, sex: 'f', home: 2, spouse: 2 },
    { age: 35, sex: 'm', home: 3, spouse: 5, parents: [2, 3] },
    { age: 32, sex: 'f', home: 3, spouse: 4, expecting: true },
    { age: 8, home: 3, parents: [4, 5] },
    { age: 45, sex: 'm', home: 4, spouse: 8 },
    { age: 42, sex: 'f', home: 4, spouse: 7 },
    { age: 19, home: 4, parents: [7, 8] },
  ],
  startAgeJitter: [-2, 2],
  startJobs: ['farmer', 'farmer', 'farmer', 'farmer', 'woodcutter', 'woodcutter', 'woodcutter', 'cook', 'cook'],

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
  grainPerHour: 1300,
  woodPerHour: 800,
  cookPerHour: 950, // 요리 1회분
  recipe: { grain: 2, wood: 1, food: 2 },
  porridgeGrain: 2, // 음식을 살 수 없을 때 집에서 쑤는 죽 한 그릇. 요리사의 음식보다 곡식이 두 배 든다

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
  feastPerGuest: 42, // 주민이 많아지면 잔치에 드는 돈도 는다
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
  proudTrust: 3, // 자존심 센 사람은 이만큼은 가까운 사이에만 손을 벌린다
  lendMoney: 230, // 이보다 많이 가진 사람만 빌려준다
  lendTrust: 2, // 사이가 나쁘지만 않으면 빌려준다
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
  shareHours: [9, 13, 18],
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

  // 나이
  homes: 10,
  adultAge: 15, // 일을 시작하는 나이
  playAge: 4, // 밖에 나가 노는 나이
  playHours: [9, 17],
  childHungerAwake: 3, // 아이는 덜 먹는다
  childMealRelief: 70,
  childBedtime: 20,
  mateMeals: 2, // 함께 사는 어른 한 명마다 집에 더 두는 끼니
  childMeals: 1, // 아이 한 명마다
  elderAge: 60, // 이때부터 일을 줄이고, 앓아누울 수 있다
  elderHoursLess: 3,
  retireAge: 70, // 살림이 빠듯하지 않으면 일을 놓는다
  illBase: 10, // 예순에 한 해 동안 앓아누울 확률(%)
  illPerYear: 4, // 한 살 더 먹을 때마다 더해진다
  illDays: [5, 10],
  illDeathBase: 20, // 예순에 앓다가 떠날 확률(%)
  illDeathPerYear: 2.5,
  griefDays: 3,

  // 혼인
  marryAge: [19, 45],
  marryGap: 14, // 나이 차이의 한계
  courtWarmth: 3, // 혼인할 수 있는 사이는 만날 때마다 더 가까워진다
  courtAt: 40, // 이만큼 가까우면 청혼할 수 있다
  courtHint: 20, // 이만큼 가까우면 둘의 앞날이 궁금해진다
  proposeChance: 8, // 하루에 청혼할 확률(%)
  outsideAge: 24, // 마을에 짝이 될 사람이 없으면 이웃 마을에서 찾는다
  outsideAgeAnyway: 30, // 있어도 인연이 닿지 않으면 밖에서 찾는다
  outsideChance: 1,
  outsideRoom: 14, // 주민이 이만큼이면 밖에서 더 오지 않는다
  outsideRoomChildless: 18, // 다만 아기를 가질 만한 부부가 마을에 없으면 이만큼까지 온다
  weddingNotice: 5,
  weddingHours: [14, 16],
  kinBond: 60,

  // 출생
  birthAge: [19, 43], // 어머니의 나이
  birthGap: 2, // 아이 사이의 터울 (년)
  babyMoney: 250, // 집안에 이만큼은 있어야 아기를 가진다
  birthYearly: 70, // 마을에 아이가 없을 때 한 부부에게 한 해 동안 아기가 생길 확률(%)
  villageGap: 3, // 마을의 막내가 이만큼 자라야 다음 아기가 생긴다 (년). 한꺼번에 태어나 한꺼번에 늙는 것을 막는다
  enoughKids: 5, // 아이가 많을수록 줄어, 이만큼이면 생기지 않는다
  fullVillage: 20, // 이보다 많아지지 않는다
  pregnancyDays: 270,
  firstBirth: [4, 6], // 첫해 아기가 태어나는 날
  talentDrift: 10, // 부모 재능의 가운데에서 이만큼 벗어날 수 있다
  followParent: 1.4, // 벌이가 이만큼까지 적어도 부모의 일을 잇는다

  // 가족끼리 돕기: 살림이 빠듯한 식구에게 준다
  supportMoney: 220, // 이보다 많이 가진 가족만
  supportBelow: 70, // 이보다 적게 가졌을 때
  supportGift: 60,
  aidMoney: 300, // 음식도 돈도 떨어진 집은 이만큼 가진 이웃이 돕는다
  aidPerChild: 30,
  aidWarmth: 8,
  supportNews: 360, // 같은 사람을 돕는 소식은 이만큼 지나야 다시 전한다

  // 흉년과 돌림병. 첫 어려움은 첫해에 오고, 그 뒤로는 몇 년에 한 번씩 온다
  firstTrouble: [18, 45],
  secondTrouble: [400, 1100],
  troubleGap: [1000, 2800],
  famineNotice: 5, // 며칠 전부터 이삭이 시드는가
  famineDays: [30, 50],
  famineHarvest: 40, // 흉년에 거두는 양 (평소의 %)
  famineExtraHours: 2, // 농부는 한 줌이라도 더 거두려고 더 일한다
  recoveredPrice: 1.3, // 곡식과 음식 값이 기준가의 이 배수 아래로 내려오면 회복한 것으로 본다
  famineGuess: 28, // 곡식값이 이만큼 오를지 맞혀 본다. 흉년의 절반쯤이 여기에 닿는다
  plagueGuess: 0.6, // 주민의 이 비율에게 번질지 맞혀 본다
  barn: { start: 60, cap: 120 }, // 흉년에 대비해 마을이 함께 모아 두는 곡식
  barnFrom: 6, // 곡식을 이만큼 가진 농부가 아침마다 하나씩 곳간에 넣는다
  barnMoney: 2, // 집에 음식 이만큼을 살 돈도 없을 때 곳간에서 얻는다
  plagueFirst: 2, // 처음 앓아눕는 사람 수
  plagueIllDays: [4, 7],
  plagueAtHome: 14, // 한집에 앓는 사람이 있을 때 하루에 옮을 확률(%)
  plagueByTalk: 14, // 앓는 사람과 만났을 때
  plagueByAir: 0.7, // 마을에 앓는 사람이 한 명 있을 때마다
  nurseFoe: 30, // 앙숙이 먼저 찾아올 확률(%)

  // 떠돌이 상인
  firstTrader: [3, 5],
  traderGap: [22, 40],
  traderStays: 1, // 하룻밤 묵고 떠난다
  traderCloses: 18,
  traderCart: 60, // 모자란 물건을 이만큼 싣고 온다
  traderSells: 0.8, // 시장에 이 비율보다 적게 남은 물건만 판다
  traderLeaves: 0.45, // 마을에서 사 갈 때 이 비율은 남겨 둔다
  keepsakes: ['꽃신', '바람개비', '비단 댕기', '옥가락지', '나무 피리', '그림책', '놋숟가락', '조각보'],
  keepsakePrice: [30, 70],
  keepsakeCount: 3,
  keepsakeSpare: 200, // 사고도 이만큼은 남아야 산다
  keepsakeChance: 45,
  keepsakeLimit: 4,
  herbPrice: 20,
  giftWarmth: 14,

  quarrelNews: 120, // 같은 두 사람의 말다툼은 이만큼 지나야 다시 소식이 된다
  newsHour: 9, // 빚을 갚고 잔치를 알리는 시각
  maxEvents: 120,

  // 역사책: 10년 동안 평소에 생기는 횟수. 이보다 eraStands배 넘게 많았던 일이 그 시대의 이름이 된다.
  // 혼례는 평소 1.2번이지만, 두 번으로 시대의 이름이 되지는 않게 높여 둔다
  eraUsual: { famine: 2, plague: 2, birth: 2, death: 2, wedding: 1.6, feast: 5.5, master: 2.2 },
  eraStands: 1.4,

  // 마을 소식이 되는 기준 (기준가의 배수)
  news: { high: 1.45, low: 0.62, calm: [0.85, 1.25], restock: 0.33, richerBy: 1.1, restAfterDays: 30 },
  goodPrice: 1.25, // 이유를 말할 때 '값이 좋다'고 느끼는 기준
};
