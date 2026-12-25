// Маяк (BeaconBlockEntity): каждый тик проверяет до десяти блоков над собой (луч, цвет от стёкол), раз в 80 тиков — пирамиду под собой, и раздаёт игрокам эффекты.
// Данные клетки — как в файле игры: primary_effect, secondary_effect. Уровень и луч игра не читает из файла, а считает заново — у нас так же
import type { BlockEntities } from '../../blockEntities.ts';
import { DYES } from '../../gen/items.ts';
import { info } from '../../game.ts';
import type { Box, Part } from './box.ts';

export type Lamp = { primary_effect?: string, secondary_effect?: string };
/** кусок луча: цвет и высота */ export type Ray = { color: number, high: number };
/** что даёт ядро: верх столбца (первая пустая клетка над всеми), дно мира, раздать эффект игрокам в коробке, луч или уровень сменились, звук */
export type LampEnv = { roof: (x: number, z: number) => number, floor: () => number, bless: (box: number[], id: string, ticks: number, amp: number) => void, shine: (x: number, y: number, z: number, levels: number, rays: Ray[]) => void, sound: (x: number, y: number, z: number, ev: string) => void };
export type Own = { levels: number, rays: Ray[], check: Ray[], y: number, sent: string };
/** эффекты по уровням пирамиды (BEACON_EFFECTS) */
export const POWERS = [['speed', 'haste'], ['resistance', 'jump_boost'], ['strength'], ['regeneration']];
export const PAYS = /^minecraft:(netherite_ingot|emerald|diamond|gold_ingot|iron_ingot)$/, isLamp = (s: string | null | undefined) => /^minecraft:beacon(\[|$)/.test(s ?? '');
const BASE = /^minecraft:(netherite|emerald|diamond|gold|iron)_block$/, need = (id: string | undefined) => { if (!id) return 0; const i = POWERS.findIndex(l => l.includes(id)); return i < 0 ? Infinity : i + 1; };
/** validateEffects */
export const fair = (a: string | undefined, b: string | undefined, levels: number) => !(b && levels < 4) && need(a) <= levels && need(b) <= levels && need(a) < 4 && (!b || need(b) >= 4 || a === b);
const bare = (id: string | undefined) => { const n = id?.replace(/^minecraft:/, ''); return n && need(n) < Infinity ? n : undefined; };
export const powers = (d: Lamp | null | undefined): [string | undefined, string | undefined] => [bare(d?.primary_effect), bare(d?.secondary_effect)];
export const lampData = (a: string | undefined, b: string | undefined): Lamp | null => a || b ? { ...(a ? { primary_effect: 'minecraft:' + a } : {}), ...(b ? { secondary_effect: 'minecraft:' + b } : {}) } : null;

/** BeaconBeamBlock: сам маяк — белый, цветное стекло и панели */
const tint = (s: string) => { if (isLamp(s)) return DYES.white_dye[0]; const c = /^minecraft:(\w+)_stained_glass(_pane)?(\[|$)/.exec(s)?.[1]; return c ? DYES[c + '_dye']?.[0] : undefined; };
const mix = (a: number, b: number) => [16, 8, 0].reduce((n, q) => n | (a >> q & 255) + (b >> q & 255) >> 1 << q, 0);
/** updateBase */
function pyramid(r: BlockEntities, p: Part, floor: number) {
  for (let n = 1; n <= 4; n++) { if (p.y - n < floor) return n - 1; for (let x = p.x - n; x <= p.x + n; x++) for (let z = p.z - n; z <= p.z + n; z++) if (!BASE.test(r.env.get(x, p.y - n, z) ?? '')) return n - 1; } return 4;
}
const tell = (r: BlockEntities, p: Part, o: Own) => { const rays = o.levels ? o.rays : [], k = o.levels + JSON.stringify(rays); if (k !== o.sent) { o.sent = k; r.env.lamp!.shine(p.x, p.y, p.z, o.levels, rays); } };
export const beacon: Box = {
  load: (): Own => ({ levels: 0, rays: [], check: [], y: -Infinity, sent: '0[]' }), busy: () => true,
  gone: (r, p, own) => { const e = r.env.lamp; if (!e) return; e.sound(p.x, p.y, p.z, 'deactivate'); if ((own as Own).sent !== '0[]') e.shine(p.x, p.y, p.z, 0, []); },
  tick: (r, p, _s, h) => {
    const env = r.env.lamp, o = h.own as Own; if (!env) return; let y = o.y + 1; if (o.y < p.y) { y = p.y; o.check = []; o.y = p.y - 1; }
    let last: Ray | undefined = o.check.at(-1); const roof = env.roof(p.x, p.z), was = o.levels;
    for (let i = 0; i < 10 && y <= roof; i++) {
      const s = r.env.get(p.x, y, p.z), c = s ? tint(s) : undefined;
      if (c !== undefined) {
        if (o.check.length <= 1) o.check.push(last = { color: c, high: 1 }); else if (last) { if (c === last.color) last.high++; else o.check.push(last = { color: mix(last.color, c), high: 1 }); }
      } else { if (!last || s && (info(s)?.light ?? 0) >> 4 >= 15 && s !== 'minecraft:bedrock') { o.check = []; o.y = roof; break; } last.high++; }
      y++; o.y++;
    }
    if (r.env.time() % 80 === 0) {
      if (o.rays.length) o.levels = pyramid(r, p, env.floor());
      if (o.levels > 0 && o.rays.length) { const n = o.levels, d = n * 10 + 10, [a, b] = powers(r.env.data(p.k) as Lamp | undefined), long = (9 + n * 2) * 20, box = [p.x - d, p.y - d, p.z - d, p.x + 1 + d, p.y + 1 + d + 384, p.z + 1 + d];
        if (a) { env.bless(box, a, long, n >= 4 && a === b ? 1 : 0); if (n >= 4 && b && b !== a) env.bless(box, b, long, 0); } env.sound(p.x, p.y, p.z, 'ambient'); }
    }
    if (o.y >= roof) { o.y = -Infinity; o.rays = o.check; if (!was && o.levels) env.sound(p.x, p.y, p.z, 'activate'); else if (was && !o.levels) env.sound(p.x, p.y, p.z, 'deactivate'); }
    tell(r, p, o); return true;
  },
};
/** как записыватель сцен: «уровень|цвет:высота,…|первый|второй» */
export const lampKey = (o: Own | undefined, d: Lamp | null | undefined) => { const [a, b] = powers(d), s = `${o?.levels ?? 0}|${(o?.rays ?? []).map(q => q.color + ':' + q.high).join()}|${a ?? ''}|${b ?? ''}`; return s === '0|||' ? '' : s; };
