// 시장. 물건 하나의 값은 오직 재고로 정해지고, 사는 값과 파는 값이 같다.
// s개 → s+1개로 팔 때 받는 값 = s+1개 → s개로 살 때 내는 값.
// 그래서 시장 금고는 재고만의 함수가 되어, 돈이 시장에 고이거나 바닥나지 않는다.

export function priceAt(config, good, stock) {
  const { base, target } = config.goods[good];
  const k = config.priceScarcity;
  return Math.max(1, Math.round((base * k) / (1 + ((k - 1) * stock) / target)));
}

/** 지금 한 개를 살 때 내는 값. 재고가 없으면 마지막 한 개의 값. */
export const buyPrice = (v, good) => priceAt(v.config, good, Math.max(0, v.market.stock[good] - 1));
/** 지금 한 개를 팔 때 받는 값. */
export const sellPrice = (v, good) => priceAt(v.config, good, v.market.stock[good]);

export const canBuy = (v, r, good) => v.market.stock[good] > 0 && r.money >= buyPrice(v, good);
export const canSell = (v, r, good) =>
  r.goods[good] > 0 && v.market.stock[good] < v.config.goods[good].cap && v.market.money >= sellPrice(v, good);

export function buyOne(v, r, good) {
  if (!canBuy(v, r, good)) return 0;
  const price = buyPrice(v, good);
  r.money -= price;
  v.market.money += price;
  v.market.stock[good]--;
  r.goods[good]++;
  return price;
}

export function sellOne(v, r, good) {
  if (!canSell(v, r, good)) return 0;
  const price = sellPrice(v, good);
  r.money += price;
  v.market.money -= price;
  v.market.stock[good]++;
  r.goods[good]--;
  return price;
}
