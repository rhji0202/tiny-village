# 작은 마을

주민 10명이 스스로 먹고, 일하고, 거래하며 살아가는 시뮬레이션입니다. 목표와 완료 기준은 [docs/PRODUCT.md](docs/PRODUCT.md)에 있습니다.

Node 22 이상이 필요합니다.

- `npm test`: 완료 기준 테스트
- `npm run report`: 시드 30개의 1년 요약표
- `npm run verify`: 위의 둘에 더해, 일부러 심은 버그를 테스트가 잡는지까지 확인

마을의 수치는 모두 `src/sim/config.js`에 있습니다.
