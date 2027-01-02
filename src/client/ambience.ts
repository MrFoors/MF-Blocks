// Фоновые звуки биома (BiomeAmbientSoundsHandler): гул по кругу, редкие добавки и «настроение» — звук из темноты, чем дольше рядом темно, тем скорее. Данные — у биома, пещерные — общие для обычного мира и Края
import { BIOMES, type BiomeInfo, type Hum } from '../core/world/biomes.ts';
import type { Walker } from '../core/player/physics.ts';
import { world } from '../editor/edit.ts';
import { lightNear } from '../render/lightGrid.ts';
import { lit } from '../render/lit.ts';
import { loopSound, sound } from './sound.ts';
import { me } from './item/item.ts';
import { trip } from './gate.ts';
import { gfx } from '../render/gfx.ts';
import { stage } from './music.ts';
import { BOSS, CREATIVE, END, GAME } from './score.ts';
import { mood as boss } from './ui/bossBar.ts';
import { DIM, SOLO, type Dim } from './state.ts';

/** AmbientSounds.LEGACY_CAVE_SETTINGS */ const CAVE: Hum = { more: [], mood: { ev: 'ambient.cave', wait: 6000, span: 8, off: 2 } };
/** гул → громкость 0…40: прежний стихает, пока новый разгорается */ const loops = new Map<string, number>(); let mood = 0;
/** тик игрока */
export function ambience(w: Walker) {
  if (!SOLO) return; const X = w.x + .5, Y = w.y + .5, Z = w.z + .5, h = BIOMES.get(world.biomeAt(Math.floor(X), Math.floor(Y), Math.floor(Z)).replace('minecraft:', ''))?.hum ?? (DIM === 'the_nether' ? null : CAVE), now = h?.loop;
  if (now && !loops.has(now)) loops.set(now, 0); for (const [ev, v] of loops) { const n = Math.min(40, v + (ev === now ? 1 : -1)); if (n < 0) loops.delete(ev); else { loops.set(ev, n); loopSound('hum:' + ev, ev, n / 40, 1); } } if (!h) return;
  for (const [ev, p] of h.more) if (Math.random() < p) sound(ev); const m = h.mood; if (!m || !lit.litOn.value) return; // без света темноты не узнать
  const ri = () => Math.floor(Math.random() * (m.span * 2 + 1)) - m.span, c = [Math.floor(X + ri()), Math.floor(Y + w.eye + ri()), Math.floor(Z + ri())], [sky, blk] = lightNear(c[0], c[1], c[2]); mood -= sky > 0 ? sky / 15 * .001 : (blk - 1) / m.wait;
  if (mood < 1) { mood = Math.max(0, mood); return; } mood = 0; const d = [c[0] + .5 - X, c[1] + .5 - Y - w.eye, c[2] + .5 - Z], l = Math.hypot(...d) || 1, k = (l + m.off) / l; sound(m.ev, 1, 1, [X + d[0] * k - .5, Y + w.eye + d[1] * k - .5, Z + d[2] * k - .5]);
}

// ─── МУЗЫКА (Minecraft.getSituationalMusic) — только в одиночном мире; когда и как играет — score.ts, music.ts ───
const hereIs = (w: Walker) => BIOMES.get(world.biomeAt(Math.floor(w.x + .5), Math.floor(w.y + .5 + w.eye), Math.floor(w.z + .5)).replace('minecraft:', '')); let was: Dim | null = null;
stage.now = () => {
  const w = me.w; if (!w || !SOLO) return null; if (was !== DIM) { if (was) stage.cut(true); was = DIM; } if (DIM === 'the_end' && boss().fog) return BOSS; // туман ближе — только у дракона, как и его музыка
  const t: NonNullable<BiomeInfo['tunes']> = hereIs(w)?.tunes ?? (DIM === 'overworld' ? { default: GAME, creative: CREATIVE } : DIM === 'the_end' ? { default: END } : {}); return w.eyeInWater() && t.underwater || gfx.mode === 'creative' && t.creative || t.default || null;
};
stage.volume = () => me.w && SOLO ? hereIs(me.w)?.quiet ?? 1 : 1;
stage.ready = () => !trip.on;
