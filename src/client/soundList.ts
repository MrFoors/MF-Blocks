// Какие файлы у звука (sounds.json, WeighedSoundEvents) — отдельно от самого звука: главному меню нужна только музыка
import * as mc from '../core/assets/mc.ts';

export type Snd = { name: string, volume: number, pitch: number, far: number };
/** варианты события с весами (WeighedSoundEvents); «event» — ссылка на другое событие */
export async function sounds(ev: string, depth = 0): Promise<[Snd, number][]> {
  const l = (await mc.soundIndex())[ev]?.sounds ?? [], out: [Snd, number][] = [];
  for (const e of l) { const o = typeof e === 'string' ? { name: e } : e, v = o.volume ?? 1, p = o.pitch ?? 1, w = o.weight ?? 1, name = o.name.replace(/^minecraft:/, '');
    if (o.type === 'event') { const sub = depth < 4 ? await sounds(name, depth + 1) : [], all = sub.reduce((a, s) => a + s[1], 0); for (const [s, sw] of sub) out.push([{ ...s, volume: s.volume * v, pitch: s.pitch * p }, w * sw / all]); }
    else out.push([{ name, volume: v, pitch: p, far: o.attenuation_distance ?? 16 }, w]); }
  return out;
}
/** один из вариантов — по весу */
export const pick = (l: [Snd, number][]) => { let r = Math.random() * l.reduce((a, s) => a + s[1], 0); return (l.find(e => (r -= e[1]) < 0) ?? l[0])[0]; };
