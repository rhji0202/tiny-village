// 계절. 풍경의 색만 바꾸고, 마을의 일에는 아무 영향이 없다.
import { DAYS_PER_YEAR } from '../sim/config.js';

export const [SPRING, SUMMER, AUTUMN, WINTER] = [0, 1, 2, 3];
/** 3월부터 봄, 6월부터 여름, 9월부터 가을, 12월부터 겨울 */
export const seasonOf = (day) => Math.floor(((Math.floor(((day - 1) % DAYS_PER_YEAR) / 30) + 10) % 12) / 3);

// grass: 바탕, 밝은 얼룩, 어두운 얼룩, 짙은 풀잎, 밝은 풀잎. litter: 풀밭에 흩어진 꽃이나 낙엽
export const LAND = [
  { grass: ['#8ac162', '#9bcf70', '#7db357', '#639a47', '#b9e08a'], forest: ['#548743', '#619650'], litter: ['#f7bccb', '#fff6d8', '#f4a6b8', '#f3cf57'], count: 170 },
  { grass: ['#7fb45a', '#8abf62', '#75aa53', '#5f9445', '#9dcc70'], forest: ['#4c7a3a', '#56873f'], litter: ['#fff6d8', '#f4a6b8', '#f3cf57', '#c9b2ea'], count: 70 },
  { grass: ['#b5aa58', '#c3b764', '#a69b4e', '#8b7d3c', '#d6ca7c'], forest: ['#86663a', '#987443'], litter: ['#c4553f', '#d98a2b', '#a8622c', '#e0ab3d'], count: 210 },
  { grass: ['#dbe5e4', '#e9f0ef', '#cdd9da', '#a9b9b8', '#f8fbfa'], forest: ['#b9c9c8', '#cad7d6'], litter: ['#f8fbfa'], count: 60 },
];

// 잎이 넓은 나무 두 가지의 그늘, 바탕, 빛. 겨울에는 잎이 없다
export const LEAVES = [
  [['#c9748f', '#e59ab1', '#f9cbd6'], ['#4b8038', '#67a34c', '#93c76c']],
  [['#2f6238', '#427f48', '#62a05c'], ['#3b6b2f', '#4f8a3d', '#70aa52']],
  [['#a8531f', '#cf7429', '#eda346'], ['#8f3328', '#b84a36', '#d9714f']],
];
