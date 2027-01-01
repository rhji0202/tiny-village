// 일부러 버그를 심어, 테스트가 정말 잡는지 확인한다. 원본은 건드리지 않고 임시 폴더에서 돌린다.
// 버그마다 "이 테스트가 실패해야 한다"를 정해 둔다. 엉뚱한 이유로 실패한 것은 잡은 것으로 치지 않는다.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { tmpdir } from 'node:os';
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
    from: 'if (r.starving > c.starveHours) die(v, r);',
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
];

function failedTests(dir) {
  const { NODE_TEST_CONTEXT, ...env } = process.env;
  const args = ['--test', '--test-reporter=tap', 'test/sim.test.js'];
  return new Promise((resolve) => {
    execFile(process.execPath, args, { cwd: dir, env, timeout: 300_000, maxBuffer: 1 << 26 }, (_, stdout) =>
      resolve([...stdout.matchAll(/^\s*not ok \d+ - (.*)$/gm)].map((m) => m[1])));
  });
}

let missed = 0;
await Promise.all(mutants.map(async (m) => {
  const dir = mkdtempSync(join(tmpdir(), 'mutant-'));
  try {
    for (const part of ['src', 'test', 'package.json']) cpSync(join(root, part), join(dir, part), { recursive: true });
    const path = join(dir, m.file);
    const code = readFileSync(path, 'utf8');
    if (code.split(m.from).length !== 2) throw new Error(`버그를 심을 자리를 찾지 못했다: ${m.name}`);
    writeFileSync(path, code.replace(m.from, m.to));
    const failed = await failedTests(dir);
    const ok = failed.some((name) => name.includes(m.caught));
    if (!ok) missed++;
    console.log(`${ok ? '잡음  ' : '놓침  '}${m.name}`);
    for (const name of failed) console.log(`        실패한 테스트: ${name}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}));
if (missed) {
  console.error(`테스트가 버그 ${missed}개를 놓쳤다`);
  process.exit(1);
}
