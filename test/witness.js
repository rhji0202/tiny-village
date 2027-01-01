// 역사책과 따로 마을을 지켜본 사람. 매시간 소식과 주민을 보고 적어 두었다가 역사책의 글과 맞춰 본다.
// 역사책이 쓰는 기록(chronicle, estate, joined, trials)은 보지 않는다.
import { historyBook } from '../src/sim/history.js';
import { sellPrice } from '../src/sim/market.js';

const YEAR = 360;
const number = (text, pattern) => Number(text.match(pattern)?.[1] ?? 0);

export function createWitness(v) {
  const seen = { birth: [], death: [], wedding: [], feast: [], master: [], famine: [], plague: [] };
  const folk = [v.residents.length]; // 해마다 첫날이 시작될 때의 주민 수
  const founders = v.residents.map((r) => r.id);
  const came = new Map(founders.map((id) => [id, 0])); // 처음 본 날
  let last = v.events.at(-1);
  let day = v.day;
  let living = new Set(founders);
  let hard = null; // 조짐부터 회복까지의 흉년 { peak, days, opened }
  let barn = v.barn;
  return {
    seen,
    folk,
    look() {
      for (const r of v.residents.slice(came.size)) came.set(r.id, v.day);
      for (const e of v.events.slice(v.events.lastIndexOf(last) + 1)) {
        const note = (kind, more = {}) => seen[kind].push({ day: e.day, who: e.who, ...more });
        if (e.kind === 'birth' && e.text.includes('태어났습니다')) note('birth');
        if (e.kind === 'wedding' && e.text.includes('부부가 되었습니다')) note('wedding', { other: e.other, outsider: came.get(e.other) === e.day });
        if (e.kind === 'feast' && /손님 \d+명이 모였/.test(e.text)) note('feast', { guests: number(e.text, /손님 (\d+)명/) });
        if (e.kind === 'dream' && e.text.includes('명인이 되었습니다')) note('master', { job: e.text.match(/(농부|나무꾼|요리사) 명인/)[1] });
        if (e.kind === 'famine' && e.text.startsWith('흉년이 들었습니다')) seen.famine.push(Object.assign(hard, { day: e.day, who: null }));
        if (e.kind === 'famine' && e.text.includes('시들고')) hard = { peak: 0, days: 0, opened: false, starved: 0 };
        if (e.kind === 'famine' && e.text.includes('다시 여물기')) hard.days = number(e.text, /^(\d+)일 만에/);
        if (e.kind === 'famine' && e.text.includes('이겨 냈습니다')) hard = null;
        if (e.kind === 'death' && e.text.includes('굶주림 끝에') && hard) hard.starved++;
        if (e.kind === 'plague' && e.text.startsWith('마을에 돌림병이 돌기')) note('plague', { who: null, sick: new Set() });
        if (e.kind === 'death') note('death', { how: e.text.match(/굶주림 끝에|돌림병을 앓다/)?.[0] ?? '', left: number(e.text, /남긴 (\d+)냥/) });
      }
      last = v.events.at(-1);
      if (hard) {
        hard.peak = Math.max(hard.peak, sellPrice(v, 'grain'));
        if (v.barn < barn) hard.opened = true;
      }
      barn = v.barn;
      for (const r of v.residents) if (r.alive && r.ill?.plague) seen.plague.at(-1).sick.add(r.id);
      const now = new Set(v.residents.filter((r) => r.alive).map((r) => r.id));
      for (const id of living) if (!now.has(id) && !seen.death.some((e) => e.who === id)) throw new Error(`${id}번이 소식 없이 사라졌다`);
      living = now;
      if (v.day !== day && (v.day - 1) % YEAR === 0) folk.push(now.size);
      day = v.day;
    },
    /** 역사책이 본 것과 다르게 적은 곳들 */
    disagreements() {
      const book = historyBook(v);
      const out = [];
      const of = (id) => v.residents[id];
      const expect = (ok, line, why) => ok || out.push(`${why}: ${line.text}`);
      const depth = (id) => (of(id).parents.length ? 1 + Math.max(...of(id).parents.map(depth)) : 1);
      let deepest = Math.max(...founders.map(depth));
      const gone = new Set();
      const check = {
        birth(line, e) {
          for (const id of [e.who, ...of(e.who).parents]) expect(line.text.includes(of(id).name), line, '이름이 없다');
          const gen = depth(e.who);
          expect(number(line.text, /(\d+)세대가 시작/) === (gen > deepest ? gen : 0), line, '세대가 다르다');
          deepest = Math.max(deepest, gen);
        },
        wedding(line, e) {
          expect(line.text.includes(of(e.who).name) && line.text.includes(of(e.other).name), line, '부부의 이름이 다르다');
          expect(line.text.includes('이웃 마을에서 온') === e.outsider, line, '온 곳이 다르다');
        },
        death(line, e) {
          expect((line.text.match(/굶주림 끝에|돌림병을 앓다/)?.[0] ?? '') === e.how, line, '떠난 까닭이 다르다');
          gone.add(e.who);
          const closes = founders.includes(e.who) && founders.every((id) => gone.has(id));
          expect(line.text.includes('처음 일군 사람이 모두 떠났습니다') === closes, line, '처음 주민이 모두 떠났다는 말이 틀리다');
        },
        feast: (line, e) => expect(line.text.includes(`손님 ${e.guests}명`) && line.text.includes(of(e.who).name), line, '잔치가 다르다'),
        master: (line, e) => expect(line.text.includes(`${e.job} 명인`) && line.text.includes(of(e.who).name), line, '명인이 다르다'),
        famine(line, e) {
          if (line.open) return;
          expect(number(line.text, /흉년이 (\d+)일/) === e.days, line, `${e.days}일과 다르다`);
          expect(number(line.text, /(\d+)냥까지/) === e.peak, line, `가장 비쌌던 값 ${e.peak}냥과 다르다`);
          expect(line.text.includes('곳간을 열어') === e.opened, line, '곳간을 열었는지가 다르다');
          expect(number(line.text, /(\d+)명이 굶어/) === e.starved, line, `굶어 죽은 사람 ${e.starved}명과 다르다`);
        },
        plague(line, e, next) {
          if (line.open) return;
          expect(number(line.text, /가운데 (\d+)명이 앓/) === e.sick.size, line, `앓은 사람 ${e.sick.size}명과 다르다`);
          const dead = seen.death.filter((d) => d.how === '돌림병을 앓다' && d.day >= e.day && d.day < (next?.day ?? Infinity)).length;
          expect(number(line.text, /(\d+)명이 세상을/) === dead, line, `떠난 사람 ${dead}명과 다르다`);
        },
      };
      for (const kind of Object.keys(seen)) {
        // 같은 날의 일은 적는 순서가 다를 수 있다
        const order = (list) => [...list].sort((a, b) => a.day - b.day || (a.who ?? 0) - (b.who ?? 0));
        const wrote = order(book.lines.filter((e) => e.kind === kind));
        const saw = order(seen[kind]);
        const key = (list) => list.map((e) => `${e.day}일 ${e.who}`).join();
        if (key(wrote) !== key(saw)) out.push(`${kind}: 본 것 ${saw.length}번, 적힌 것 ${wrote.length}번`);
        else wrote.forEach((line, i) => check[kind](line, saw[i], saw[i + 1]));
      }
      const years = book.folk.filter((one) => Number.isInteger(one.year)).map((one) => one.count);
      if (years.join() !== folk.join()) out.push(`주민 수: 본 것 ${folk}, 적힌 것 ${years}`);
      if (book.folk.at(-1).count !== living.size) out.push('지금의 주민 수가 다르다');
      return out;
    },
    /** 이름을 남긴 사람들이 정말 으뜸인지 */
    falseLegends() {
      const out = [];
      const age = (r) => Math.floor(((r.alive ? v.day : r.died) - r.born) / YEAR);
      const under = (id) => new Set(v.residents.filter((r) => r.parents.includes(id)).flatMap((r) => [r.id, ...under(r.id)]));
      const most = {
        '가장 오래 산 사람': Math.max(...v.residents.map(age)),
        '핏줄이 가장 많이 남은 처음 주민': Math.max(...founders.map((id) => [...under(id)].filter((one) => living.has(one)).length)),
        '가장 많은 돈을 남긴 사람': Math.max(...seen.death.map((e) => e.left)),
        '가장 큰 잔치를 연 사람': Math.max(...seen.feast.map((e) => e.guests)),
      };
      const mine = {
        '가장 오래 산 사람': (id) => age(v.residents[id]),
        '핏줄이 가장 많이 남은 처음 주민': (id) => [...under(id)].filter((one) => living.has(one)).length,
        '가장 많은 돈을 남긴 사람': (id) => seen.death.find((e) => e.who === id).left,
        '가장 큰 잔치를 연 사람': (id) => Math.max(...seen.feast.filter((e) => e.who === id).map((e) => e.guests)),
      };
      const { legends } = historyBook(v);
      for (const one of legends) {
        const said = number(one.text, /(\d+)(?:살|냥|명)/);
        if (said !== most[one.title] || mine[one.title](one.who) !== said) out.push(`${v.day}일, ${one.title}: ${one.name} ${one.text} (실제 ${most[one.title]})`);
      }
      return out;
    },
  };
}
