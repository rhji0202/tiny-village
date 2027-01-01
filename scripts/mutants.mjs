// 일부러 버그를 심어, 테스트가 정말 잡는지 확인한다. 원본은 건드리지 않고 임시 폴더에서 돌린다.
// 버그마다 "이 테스트가 실패해야 한다"를 정해 둔다. 엉뚱한 이유로 실패한 것은 잡은 것으로 치지 않는다.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const mutants = [
  {
    name: '돈이 샌다: 물건값을 시장 금고에 넣지 않는다',
    file: 'src/sim/market.js',
    from: '  v.market.money += price;\n',
    to: '',
    caught: '매시간 돈이 보존되고',
  },
  {
    name: '돈이 샌다: 떠난 사람의 돈을 아무도 물려받지 못한다',
    file: 'src/sim/family.js',
    from: '  heirs.forEach((o, i) => (o.money +=',
    to: '  heirs.forEach((o, i) => (o.mourning =',
    test: 'family',
    caught: '떠난 사람의 돈과 물건은',
  },
  {
    name: '친척끼리 혼인한다',
    file: 'src/sim/bonds.js',
    from: ' && !related(v, a, b)',
    to: '',
    test: 'family',
    caught: '가족의 규칙이 지켜진다',
  },
  {
    name: '늙어도 죽지 않는다',
    file: 'src/sim/family.js',
    from: "die(v, r, plague ? 'plague' : 'age');\n    else",
    to: 'r.ill = null;\n    else',
    test: 'family',
    caught: '가족의 규칙이 지켜진다',
  },
  {
    name: '어른을 잃은 아이를 아무도 거두지 않는다',
    file: 'src/sim/family.js',
    from: '  adopt(v, r.home);\n',
    to: '',
    test: 'family',
    caught: '어른 없이 남은 아이는',
  },
  {
    name: '이유가 거짓이다: 건강한 사람도 아프다고 말한다',
    file: 'src/sim/decide.js',
    from: 'if (r.ill) idleWhy = sickWhy(r);',
    to: "if (r.ill || r.retired) idleWhy = '몸이 아파서';",
    test: 'family',
    caught: '가족의 규칙이 지켜진다',
  },
  {
    name: '돈이 샌다: 상인이 번 돈을 들고 떠난다',
    file: 'src/sim/events.js',
    from: '  if (porter) porter.money += tip;\n  else v.market.money += tip;\n',
    to: '',
    test: 'events',
    caught: '상인은 빈 지갑으로 와서',
  },
  {
    name: '흉년이 끝나지 않는다',
    file: 'src/sim/events.js',
    from: 'v.day >= t.start && v.day < t.until;',
    to: 'v.day >= t.start;',
    test: 'events',
    caught: '흉년: 거두는 곡식이 줄고',
  },
  {
    name: '흉년이 들어도 거두는 곡식이 그대로다',
    file: 'src/sim/village.js',
    from: '(c.grainPerHour * harvest(v)) / 100',
    to: 'c.grainPerHour',
    test: 'events',
    caught: '흉년에는 같은 시간을',
  },
  {
    name: '이유가 거짓이다: 돌림병이 없어도 옮을까 봐 겁낸다',
    file: 'src/sim/decide.js',
    from: 'const afraid = goingOut && wary(v, r);',
    to: "const afraid = goingOut && r.nature !== 'chatty';",
    test: 'events',
    caught: '흉년: 거두는 곡식이 줄고',
  },
  {
    name: '돌림병이 만난 사람에게서는 옮지 않는다',
    file: 'src/sim/events.js',
    from: 'met >= o.ill.from - 1',
    to: 'met >= v.day - 1',
    test: 'events',
    caught: '한집에 살지 않아도',
  },
  {
    name: '돈이 샌다: 빌려준 사람의 돈이 줄지 않는다',
    file: 'src/sim/story.js',
    from: '  rich.money -= amount;\n',
    to: '',
    caught: '매시간 돈이 보존되고',
  },
  {
    name: '이유가 거짓이다: 샘내는 사람과 부자의 까닭이 뒤바뀐다',
    file: 'src/sim/story.js',
    from: 'return poor === a ?',
    to: 'return poor !== a ?',
    caught: '주민이 말하는 이유는 사실이다',
  },
  {
    name: '시드를 무시한다: 늘 같은 난수로 시작한다',
    file: 'src/sim/village.js',
    from: 'rng: ((seed | 0)',
    to: 'rng: 1 + 0 * ((seed | 0)',
    caught: '시드가 다르면 마을 역사도 다르다',
  },
  {
    name: '시드를 무시한다: Math.random()을 쓴다',
    file: 'src/sim/rng.js',
    from: 'return ((t ^ (t >>> 14)) >>> 0) / 4294967296;',
    to: 'return Math.random();',
    caught: '같은 시드로 1년을 두 번 돌리면',
  },
  {
    name: '음식이 없어도 죽지 않는다',
    file: 'src/sim/village.js',
    from: "if (r.starving > c.starveHours) die(v, r, 'hunger');",
    to: '',
    caught: '곡식 생산량을 0으로 바꾸면',
  },
  {
    name: '이유가 거짓이다: 빠듯한 주민도 돈이 넉넉하다고 말한다',
    file: 'src/sim/decide.js',
    from: "r.money >= r.comfort ? '돈이 넉넉해서' : '하루 쉬기로 마음먹어서'",
    to: "'돈이 넉넉해서'",
    caught: '주민이 말하는 이유는 사실이다',
  },
  {
    name: '역사책이 혼례를 빠뜨린다',
    file: 'src/sim/family.js',
    from: "  record(v, 'wedding',",
    to: "  if (moved) record(v, 'wedding',",
    test: 'history',
    caught: '일어난 일은 빠짐없이',
  },
  {
    name: '역사책이 거짓을 적는다: 돌림병에 걸리지 않은 사람까지 앓았다고 센다',
    file: 'src/sim/history.js',
    from: '명 가운데 ${t.sick.length}명이',
    to: '명 가운데 ${t.folk}명이',
    test: 'history',
    caught: '일어난 일은 빠짐없이',
  },
  {
    name: '역사책이 거짓을 적는다: 살아 있는 더 나이 든 사람을 빠뜨린다',
    file: 'src/sim/history.js',
    from: 'best(v.residents, days)',
    to: 'best(gone, days)',
    test: 'history',
    caught: '이름을 남긴 사람들은',
  },
  {
    name: '역사책이 지난 일을 고쳐 쓴다: 나중에 더 큰 일이 생기면 앞의 기록이 지워진다',
    file: 'src/sim/history.js',
    from: 'const big = opening || e.guests > guests;',
    to: 'const big = opening || e.guests >= Math.max(...v.chronicle.map((o) => o.guests ?? 0));',
    test: 'history',
    caught: '한번 쓴 줄은',
  },
];

function failedTests(dir, file) {
  const { NODE_TEST_CONTEXT, ...env } = process.env;
  const args = ['--test', '--test-reporter=tap', `test/${file}.test.js`];
  return new Promise((resolve) => {
    execFile(process.execPath, args, { cwd: dir, env, timeout: 300_000, maxBuffer: 1 << 26 }, (_, stdout) =>
      resolve([...stdout.matchAll(/^\s*not ok \d+ - (.*)$/gm)].map((m) => m[1])));
  });
}

let missed = 0;
async function plant(m) {
  const dir = mkdtempSync(join(tmpdir(), 'mutant-'));
  try {
    for (const part of ['src', 'test', 'package.json']) cpSync(join(root, part), join(dir, part), { recursive: true });
    const path = join(dir, m.file);
    const code = readFileSync(path, 'utf8');
    if (code.split(m.from).length !== 2) throw new Error(`버그를 심을 자리를 찾지 못했다: ${m.name}`);
    writeFileSync(path, code.replace(m.from, m.to));
    const failed = await failedTests(dir, m.test ?? 'sim');
    const ok = failed.some((name) => name.includes(m.caught));
    if (!ok) missed++;
    console.log(`${ok ? '잡음  ' : '놓침  '}${m.name}`);
    for (const name of failed) console.log(`        실패한 테스트: ${name}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
// 코어 수만큼만 함께 돌린다. 속도를 재는 테스트가 서로 방해하지 않게 한다
const left = [...mutants];
await Promise.all(Array.from({ length: availableParallelism() }, async () => {
  while (left.length) await plant(left.shift());
}));
if (missed) {
  console.error(`테스트가 버그 ${missed}개를 놓쳤다`);
  process.exit(1);
}
