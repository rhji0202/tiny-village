# 작은 마을

주민 10명으로 시작해 스스로 먹고, 일하고, 거래하고, 가족을 이루며 대를 잇는 마을 시뮬레이션입니다. 목표와 완료 기준은 [docs/PRODUCT.md](docs/PRODUCT.md)에 있습니다.

**[마을 보러 가기](https://rhji0202.github.io/tiny-village/)**

Node 22 이상이 필요합니다. 화면은 빌드 없이 그대로 열립니다.

- `npm start`: http://localhost:8080 에서 마을 보기
- `npm test`: 완료 기준 테스트
- `npm run test:family`: 태어나고, 혼인하고, 늙는 규칙 테스트
- `npm run test:events`: 흉년, 돌림병, 떠돌이 상인 규칙 테스트
- `npm run test:century`: 시드 30개를 100년씩 돌려 마을이 이어지는지 확인 (2분쯤)
- `npm run test:ui`: 휴대폰 크기 화면 테스트 (`npm ci`와 `npx playwright install chromium`이 먼저 필요)
- `npm run report`: 시드 30개의 1년 요약표
- `npm run verify`: 위의 모두에 더해, 일부러 심은 버그를 테스트가 잡는지까지 확인

주민마다 성격과 꿈이 있고, 장터에서 만나며 친구나 앙숙이 됩니다. 돈을 빌리고 갚고, 돈을 모아 잔치를 엽니다. 이 이야기는 `src/sim/story.js`에 있습니다.

주민은 나이를 먹습니다. 15살에 일을 시작하고, 가까운 이웃이나 이웃 마을 사람과 혼인하고, 아이를 낳고, 예순이 넘으면 앓다가 떠나기도 합니다. 이 규칙은 `src/sim/family.js`에 있습니다.

몇 년에 한 번씩 흉년이나 돌림병이 닥칩니다. 마을은 곳간을 열고, 앓는 이웃에게 음식을 나르며 이겨 냅니다. 한 달에 한 번쯤 떠돌이 상인이 모자란 물건과 선물거리를 싣고 옵니다. 상인은 빈 지갑으로 와서 번 돈을 모두 마을에 쓰고 떠나므로 마을의 돈은 늘거나 줄지 않습니다. 이 규칙은 `src/sim/events.js`에 있습니다.

1배속에서는 다툼이나 잔치가 벌어지면 화면이 다가갑니다. 주민을 골라 따라가거나, "지금 궁금한 일"의 결말을 맞혀 볼 수도 있습니다.

마을의 수치는 모두 `src/sim/config.js`에 있습니다.

그림은 전부 `src/ui`의 코드로 그립니다. `people.js`는 캐릭터, `scenery.js`는 건물과 환경, `places.js`는 지도와 길, `camera.js`는 확대와 따라가기, `effects.js`는 사건의 연출, `critters.js`는 동물, `guesses.js`는 결말 맞히기입니다.
