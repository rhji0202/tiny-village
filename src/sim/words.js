export const GOODS = { grain: '곡식', wood: '장작', food: '음식' };
export const JOBS = {
  farmer: { name: '농부', place: 'field', placeName: '밭', makes: 'grain', doing: '밭에서 일하는 중' },
  woodcutter: { name: '나무꾼', place: 'forest', placeName: '숲', makes: 'wood', doing: '숲에서 나무를 하는 중' },
  cook: { name: '요리사', place: 'kitchen', placeName: '부엌', makes: 'food', doing: '부엌에서 요리하는 중' },
};
export const NAMES = ['보람', '한솔', '다온', '은비', '도담', '가람', '새벽', '이든', '누리', '하늘', '미르', '소담', '아람', '찬솔', '여울', '단비', '마루', '해솔', '노을', '슬기',
  '가온', '나래', '다솜', '라온', '봄이', '산들', '새롬', '샛별', '솔비', '시내', '아라', '아리', '어진', '엄지', '예슬', '온유', '우람', '윤슬', '은솔', '조은', '지음', '참이', '초롱', '큰솔', '푸름', '하람', '한결', '한별', '해님', '혜윰', '힘찬', '고운', '그루', '꽃님', '난새', '달래', '두루', '로운', '모아', '벼리', '별하', '보늬', '빛솔', '서리',
];

// 받침에 맞는 조사. josa('보람', '이/가') → '보람이'
export function josa(word, pair) {
  const [withFinal, without] = pair.split('/');
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  const final = code >= 0 && code < 11172 ? code % 28 : 0;
  // '으로/로'는 ㄹ 받침이면 '로'
  const closed = final !== 0 && !(withFinal === '으로' && final === 8);
  return word + (closed ? withFinal : without);
}
