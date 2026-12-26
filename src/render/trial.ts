// Испытания: предмет крутится в хранилище (VaultRenderer), висит над головой в зловещем испытании (OminousItemSpawnerRenderer), частицы и звуки событий (LevelEventHandler 3011…3021).
// ponytail: предмет – одной штукой, сколько бы их ни было
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';
import { isVault } from '../core/world/block/entity/trial.ts';
import type { Item } from '../core/entity/items.ts';
import { world } from '../editor/edit.ts';
import { sound, tri } from '../client/sound.ts';
import { st } from '../client/state.ts';
import { walker } from '../client/walk.ts';
import { dropObj } from './ents.ts';
import { particle } from './particles.ts';
import { cam, frameHooks, scene, wake } from './scene.ts';

type Show = { x: number, y: number, z: number, look: string, linked: boolean, spin: number, /** висящий: сколько тиков живёт и всего */ age: number, life: number, o: THREE.Group };
const vaults = new Map<string, Show>(), hung: Show[] = [], D = Math.PI / 180, r = Math.random, gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const kept = new Map<string, Promise<THREE.Group>>(), nameOf = (it: Item) => mc.fromComp(it.id.replace('minecraft:', ''), (it.components ?? null) as any), model = (n: string) => { let p = kept.get(n); if (!p) kept.set(n, p = dropObj(n)); return p; };
const make = (x: number, y: number, z: number): Show => { const o = new THREE.Group(); o.position.set(x, y, z); return { x, y, z, look: '', linked: false, spin: 0, age: 0, life: 0, o }; };
function dress(s: Show, it: Item | null) { const n = it ? nameOf(it) : ''; if (n === s.look) return; s.look = n; if (!n) { s.o.clear(); s.o.removeFromParent(); wake(); return; } model(n).then(m => { if (s.look !== n) return; s.o.clear(); const q = m.clone(); q.position.y -= m.userData.lift ?? 0; s.o.add(q); /* без подъёма над полом, как у брошенных */ if (!s.o.parent) scene.add(s.o); wake(); }).catch(mc.noteErr); }
const near = (s: { x: number, y: number, z: number }, d: number) => (s.x - cam.position.x) ** 2 + (s.y - cam.position.y) ** 2 + (s.z - cam.position.z) ** 2 < d * d;
/** нити от замочной скважины к игроку (emitConnectionParticlesForPlayer) */
function link(s: Show) {
  const w = walker, f = /facing=(\w+)/.exec(world.get(`${s.x},${s.y},${s.z}`) ?? '')?.[1]; if (!w || !f) return; const from = [s.x + .5 + (f === 'east' ? .5 : f === 'west' ? -.5 : 0), s.y + 1.75, s.z + .5 + (f === 'south' ? .5 : f === 'north' ? -.5 : 0)], d = [w.x + .5 - from[0], w.y + .5 + .9 - from[1], w.z + .5 - from[2]];
  for (let i = 2 + Math.floor(r() * 4); i > 0; i--) particle('link', from[0], from[1], from[2], d[0] + r() - .5, d[1] + r() - .5, d[2] + r() - .5);
}
const cage = (x: number, y: number, z: number): [number, number, number] => [x + .1 + r() * .8, y + .25 + r() * .5, z + .1 + r() * .8];
/** события ядра */
export function trialFx(f: ['trial', number, number, number, number, number] | ['hang', number, number, number, Item, number] | ['vault', number, number, number, Item | null, boolean]) {
  const [t, a, b, c] = f; if (t === 'vault') { const k = `${a},${b},${c}`; let s = vaults.get(k); if (!s) { if (!f[4] && !f[5]) return; s = make(a, b - .1, c); s.y = b; vaults.set(k, s); } s.linked = f[5]; dress(s, f[4]); wake(); return; }
  if (t === 'hang') { const s = make(a - .5, b - .5, c - .5); s.life = f[5]; hung.push(s); dress(s, f[4]); return; }
  const [, ev, x, y, z, n] = f, at: [number, number, number] = [x + .5, y + .5, z + .5], say = (e: string, v = 1) => sound('block.' + e, v, 1 + tri() * .2, at), flame = n ? 'soul_fire_flame' : 'flame' as const, tiny = n ? 'soul_fire_flame' : 'small_flame' as const;
  if (ev === 3011 || ev === 3012 || ev === 3021) { if (ev !== 3011) say(ev === 3012 ? 'trial_spawner.spawn_mob' : 'trial_spawner.spawn_item'); for (let i = 0; i < 20; i++) { const q = at.map(v => v + (r() - .5) * 2) as typeof at; particle('smoke', ...q); particle(flame, ...q); } }
  else if (ev === 3013 || ev === 3019 || ev === 3020) { say(ev === 3020 ? 'trial_spawner.ominous_activate' : 'trial_spawner.detect_player', ev === 3020 && !n ? .3 : 1); const m = ev === 3020 ? 0 : n; for (let i = 0; i < 30 + Math.min(m, 10) * 5; i++) particle(ev === 3013 ? 'detect' : 'detect_omen', x + .5 + (2 * r() - 1) * .65, y + .1 + r() * .8, z + .5 + (2 * r() - 1) * .65);
    if (ev === 3020) for (let i = 0; i < 20; i++) { const q = at.map(v => v + (r() - .5) * 2) as typeof at, v = [gauss() * .02, gauss() * .02, gauss() * .02] as const; particle('omen', ...q, ...v); particle('soul_fire_flame', ...q, ...v); } }
  else if (ev === 3014 || ev === 3017) { if (ev === 3014) say('trial_spawner.eject_item'); for (let i = 0; i < 20; i++) { const q = [x, y, z].map(v => v + .4 + r() * .2) as typeof at, v = [gauss() * .02, gauss() * .02, gauss() * .02]; particle('small_flame', ...q, v[0], v[1], v[2] * .25); particle('smoke', ...q, v[0], v[1], v[2]); } }
  else if (ev === 3015) { say('vault.activate'); const s = vaults.get(`${x},${y},${z}`); if (s?.linked) link(s); for (let i = 0; i < 20; i++) { const q = cage(x, y, z); particle('smoke', ...q); particle(tiny, ...q); } }
  else if (ev === 3016) { say('vault.deactivate'); for (let i = 0; i < 20; i++) particle(tiny, ...[x, y, z].map(v => v + .4 + r() * .2) as typeof at, gauss() * .02, gauss() * .02, gauss() * .02); }
}
let last = 0, n = 0;
frameHooks.push(now => {
  if (!vaults.size && !hung.length) return false; if (now - last > 1000) last = now - 50; let live = false;
  while (now - last >= 50) { last += 50; n++;
    for (const [k, s] of vaults) { const b = world.get(k); if (!isVault(b)) { dress(s, null); vaults.delete(k); continue; } if (!near(s, 32)) continue; s.spin = (s.spin + 10) % 360; if (n % 20 === 0 && s.linked) link(s); // VaultBlockEntity.Client.tick
      if (r() <= .5) { const q = cage(s.x, s.y, s.z); particle('smoke', ...q); if (s.look) particle(b!.includes('ominous=true') ? 'soul_fire_flame' : 'small_flame', ...q); } if (s.look && r() <= .02) sound('block.vault.ambient', r() * .25 + .75, r() + .5, [s.x + .5, s.y + .5, s.z + .5]); }
    for (let i = hung.length; i-- > 0;) { const s = hung[i]; if (++s.age >= s.life) { dress(s, null); hung.splice(i, 1); live = true; continue; } if (n % 5 === 0) for (let j = 1 + Math.floor(r() * 3); j > 0; j--) particle('hang', s.x + .5, s.y + .5, s.z + .5, .4 * (gauss() - gauss()), .4 * (gauss() - gauss()), .4 * (gauss() - gauss())); }
  }
  const t = (now - last) / 50;
  for (const s of vaults.values()) if (s.look) { s.o.visible = s.y <= st.cutY && near(s, 64); s.o.rotation.y = (s.spin + 10 * t) * D; live ||= s.o.visible; }
  for (const s of hung) { const q = s.age + t; s.o.scale.setScalar(Math.max(.001, Math.min(1, q / 50))); s.o.rotation.y = q * 40 * D; live = true; } return live;
});
