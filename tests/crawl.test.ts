// Ползание в «Прогулке» (Player.updatePlayerPose): стоя и пригнувшись не помещается, лёжа (0.6) — да — ложится: рост 0.6, глаза 0.4,
// скорость как крадучись, без бега; проходит в щель высотой в блок; место появилось — встаёт сам. Проверка: npm test
import { Walker } from '../src/core/player/physics.ts';

const assert = (c: boolean, m: string) => { if (!c) { console.error('FAIL', m); process.exit(1); } };
const blocks = new Map<string, number[][]>();
const box = (x: number, y: number, z: number, b: number[]) => blocks.set(`${x},${y},${z}`, [[x - .5 + b[0], y - .5 + b[1], z - .5 + b[2], x - .5 + b[3], y - .5 + b[4], z - .5 + b[5]]]);
for (let x = -3; x <= 12; x++) for (let z = -3; z <= 3; z++) box(x, -1, z, [0, 0, 0, 1, 1, 1]); // пол: верх на y = −0.5 (ноги игрока)
const w = new Walker((x, y, z) => blocks.get(`${x},${y},${z}`) ?? null, (x, y, z) => blocks.has(`${x},${y},${z}`) ? 'minecraft:stone' : null);
w.floor = false; w.place(0, -.5, 0);
const go = { fwd: 1, side: 0, jump: false, sprint: true }, idle = { fwd: 0, side: 0, jump: false, sprint: false };
for (let i = 0; i < 5; i++) w.tick(idle);
assert(!w.crawling && w.height() === 1.8, 'на открытом месте стоит');
// люк закрылся над головой: нижняя часть клетки над головой (y от 0.5 до 0.6875 над полом −0.5) — места 1 блок
box(0, 1, 0, [0, 0, 0, 1, 3 / 16, 1]);
for (let i = 0; i < 6; i++) w.tick(idle);
assert(w.crawling && w.height() === .6, 'под закрытым люком лёг: рост ' + w.height());
assert(Math.abs(w.eye - .4) < .02, 'глаза опустились к 0.4: ' + w.eye.toFixed(3));
// щель высотой в блок вдоль x — ползёт по ней, медленно и без бега
for (let x = 1; x <= 10; x++) box(x, 1, 0, [0, 0, 0, 1, 1, 1]);
const x0 = w.x; for (let i = 0; i < 20; i++) { w.yaw = -90; w.tick(go); }
assert(w.crawling && !w.sprinting, 'в щели ползёт, без бега');
const v = (w.x - x0) / 20; assert(v > .01 && v < .07, 'медленно, как крадучись: ' + v.toFixed(3) + ' блока за тик');
// щель кончилась — встаёт сам
for (let i = 0; i < 400 && w.crawling; i++) { w.yaw = -90; w.tick(go); }
assert(!w.crawling && w.x > 10, 'выполз из щели и встал: x ' + w.x.toFixed(2));
console.log('ok — ползание');
