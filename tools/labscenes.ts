// Сцены из отсеков «IsoMattric Redstone Lab» (docs/redstone-lab.md): структура отсека (tests/scenes/builds/isomattric/*.nbt) —
// мир сцены как есть, с данными блок-сущностей (предметы, книга на кафедре, выход компаратора…); игра по очереди нажимает каждый
// рычаг (вкл — через 30 тиков выкл) и кнопку; MF-GameDump записывает, тест сравнивает с ядром тик в тик.
// Запуск: node tools/labscenes.ts [номера отсеков] — пишет tests/scenes/lab-<номер>-<тема>.json
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { stateOf } from '../src/formats/nbt.ts';

const root = new URL('..', import.meta.url).pathname, dir = root + 'tests/scenes/builds/isomattric/';
type T = [number, any]; // [тип NBT, значение]
/** NBT с типами (для SNBT команды data merge: байт, массив чисел и т. п. должны остаться собой) */
function readTyped(buf: ArrayBuffer): T {
  const d = new DataView(buf), td = new TextDecoder(); let p = 0;
  const str = () => { const n = d.getUint16(p); p += 2; const s = td.decode(new Uint8Array(buf, p, n)); p += n; return s; };
  const i32 = () => { const n = d.getInt32(p); p += 4; return n; };
  const pay = (t: number): any => {
    switch (t) {
      case 1: return d.getInt8(p++); case 2: { const v = d.getInt16(p); p += 2; return v; } case 3: return i32();
      case 4: { const v = d.getBigInt64(p); p += 8; return v; } case 5: { const v = d.getFloat32(p); p += 4; return v; } case 6: { const v = d.getFloat64(p); p += 8; return v; }
      case 7: { const n = i32(), a = []; for (let i = 0; i < n; i++) a.push(d.getInt8(p++)); return a; }
      case 8: return str();
      case 9: { const et = d.getUint8(p++), n = i32(), a: T[] = []; for (let i = 0; i < n; i++) a.push([et, pay(et)]); return a; }
      case 10: { const o: Record<string, T> = {}; for (;;) { const tt = d.getUint8(p++); if (!tt) return o; const k = str(); o[k] = [tt, pay(tt)]; } }
      case 11: { const n = i32(), a = []; for (let i = 0; i < n; i++) a.push(i32()); return a; }
      case 12: { const n = i32(), a = []; for (let i = 0; i < n; i++) { a.push(d.getBigInt64(p)); p += 8; } return a; }
      default: throw new Error('nbt ' + t);
    }
  };
  const t = d.getUint8(p++); str(); return [t, pay(t)];
}
const plain = ([t, v]: T): any => t === 10 ? Object.fromEntries(Object.entries(v as Record<string, T>).map(([k, x]) => [k, plain(x)])) : t === 9 ? (v as T[]).map(plain) : typeof v === 'bigint' ? Number(v) : v;
const q = (s: string) => '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
const snbt = ([t, v]: T): string => {
  switch (t) {
    case 1: return v + 'b'; case 2: return v + 's'; case 3: return String(v); case 4: return v + 'L'; case 5: return v + 'f'; case 6: return v + 'd';
    case 7: return '[B;' + v.map((x: number) => x + 'b').join(',') + ']'; case 8: return q(v);
    case 9: return '[' + (v as T[]).map(snbt).join(',') + ']';
    case 10: return '{' + Object.entries(v as Record<string, T>).map(([k, x]) => (/^[A-Za-z0-9_.+-]+$/.test(k) ? k : q(k)) + ':' + snbt(x)).join(',') + '}';
    case 11: return '[I;' + v.join(',') + ']'; case 12: return '[L;' + v.map((x: bigint) => x + 'L').join(',') + ']';
  }
  throw new Error('snbt ' + t);
};
/** что из блок-сущности переносим в сцену: предметы, книгу и страницу, отключённые слоты, выход компаратора, топливо стойки; таблички — нет */
const KEEP = /^(Items|Book|Page|disabled_slots|OutputSignal|Fuel|BrewTime|total_fuel|total_brew_time|speed_multiplier|RecordItem|item|last_interacted_slot)$/;

const want = process.argv.slice(2).map(Number);
for (const f of readdirSync(dir).filter(f => f.endsWith('.nbt'))) {
  const no = parseInt(f.slice(3)); if (want.length && !want.includes(no)) continue;
  const raw = gunzipSync(readFileSync(dir + f)), [, r] = readTyped(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)) as [number, Record<string, T>];
  const pal = (plain(r.palette) as any[]).map(stateOf), size = plain(r.size) as number[], Y = 100;
  const setup: any[] = [[-2, Y - 1, -2, size[0] + 1, Y - 1, size[2] + 1, 'minecraft:stone']], ticking: any[] = [], inputs: [number, number, number, string][] = [];
  for (const b of r.blocks[1] as T[]) {
    const e = b[1] as Record<string, T>, s = pal[plain(e.state)], [x, y, z] = plain(e.pos) as number[];
    if (!s || /^minecraft:(air|cave_air|void_air|structure_void)$/.test(s)) continue;
    const cell: any[] = [x, y + Y, z, s];
    if (e.nbt) { const kept = Object.fromEntries(Object.entries(e.nbt[1] as Record<string, T>).filter(([k, v]) => KEEP.test(k) && !(k === 'Items' && !(v[1] as T[]).length)));
      if (Object.keys(kept).length) cell.push(snbt([10, kept])); }
    (/^minecraft:(hopper|furnace|blast_furnace|smoker|crafter)\b/.test(s) ? ticking : setup).push(cell);
    if (/^minecraft:(lever|[a-z_]+_button)\[/.test(s)) inputs.push([x, y + Y, z, s]);
  }
  ticking.sort((a, b) => a[1] - b[1] || a[2] - b[2] || a[0] - b[0]);
  inputs.sort((a, b) => a[0] - b[0] || a[2] - b[2] || a[1] - b[1]);
  const actions: any[] = []; let t = 10;
  for (const [x, y, z, s] of inputs) { actions.push([t, 'use', x, y, z]); if (s.includes('lever')) actions.push([t + 30, 'use', x, y, z]); t += 45; }
  const name = 'lab-' + f.replace(/\.nbt$/, '').replace(/^bay/, '');
  writeFileSync(root + 'tests/scenes/' + name + '.json', JSON.stringify({ _: `Лаборатория IsoMattric, отсек ${f.replace(/\.nbt$/, '')} (docs/redstone-lab.md): поставлен как есть, по очереди нажаты рычаги (и через 30 тиков выключены) и кнопки`,
    ticks: t + 40, area: [-1, Y - 1, -1, size[0], Y + size[1], size[2]], setup: [...setup, ...ticking], actions }, null, 1) + '\n');
  console.log(name, 'блоков', setup.length + ticking.length - 1, 'нажатий', inputs.length, 'тиков', t + 40);
}
