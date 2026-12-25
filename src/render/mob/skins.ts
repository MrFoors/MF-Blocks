// Материалы мобов: загрузка слоёв, краснота от удара, краска шерсти и ошейника, белый и мокрый
import * as THREE from 'three';
import * as mc from '../../core/assets/mc.ts';
import { DYES } from '../../core/world/gen/items.ts';
import type { Layer, Skin } from './view.ts';

export type Tpl = { json: any, skin: Skin, dye?: Layer['dye'], over?: number }[];
type Lambert = THREE.MeshLambertMaterial;
const tpls = new Map<string, Promise<Tpl>>(), geos = new Map<any, THREE.BufferGeometry>();
export const lookKey = (layers: Layer[]) => layers.map(l => l.m + ' ' + l.t).join('|');

const ready = new Map<string, ReturnType<typeof make>>();
/** слой грузится один раз: надели броню — тело лошади не ждёт заново */
export function layer(l: Layer) { const k = JSON.stringify(l); let p = ready.get(k); if (!p) { ready.set(k, p = make(l)); p.catch(() => ready.delete(k)); } return p; }
const winds: THREE.Texture[] = [];
/** картинка ветра бежит (breezeWind) */
export const blow = () => { const u = performance.now() / 50 * .02 % 1; for (const t of winds) t.offset.x = u; };
const swirls: THREE.Texture[] = [];
/** сияние брони иссушителя бежит (WitherArmorLayer) */
export const swirl = () => { const t = performance.now() / 50; for (const m of swirls) m.offset.set(Math.cos(t * .02) * 3 % 1, -(t * .01 % 1)); };
async function make(l: Layer) {
  const [json, map] = await Promise.all([fetch(`models/mob/${l.m}.json`).then(r => { if (!r.ok) throw Error('mob ' + l.m); return r.json(); }), mc.texture('entity/' + l.t) as Promise<THREE.Texture>]);
  if (l.wind) { const t = map.clone(); t.wrapS = THREE.RepeatWrapping; t.needsUpdate = true; winds.push(t); const m = new THREE.MeshLambertMaterial({ map: t, alphaTest: .1, transparent: true, depthWrite: false, side: THREE.DoubleSide }); return { json, skin: [m, m] as Skin, dye: l.dye }; }
  if (l.swirl) { const t = map.clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; swirls.push(t); const m = new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(.5, .5, .5), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }); return { json, skin: [m, m] as Skin, dye: l.dye }; }
  if (l.glow) { const m = new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }); return { json, skin: [m, m] as Skin, dye: l.dye, over: l.over }; }
  const base = { map, alphaTest: .1, side: THREE.DoubleSide, transparent: !!l.veil, ...l.bright ? { emissiveMap: map, emissive: new THREE.Color(.6, .6, .6) } : {}, ...l.lift ? { polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -l.lift } : {} };
  const red = new THREE.MeshLambertMaterial({ ...base, color: new THREE.Color(.93, .45, .45), emissive: new THREE.Color(.073, 0, 0) }); // OverlayTexture: 30 % красного (числа — для линейного цвета)
  return { json, skin: [new THREE.MeshLambertMaterial(base), red] as Skin, dye: l.dye, over: l.over };
}
export function load(layers: Layer[]) {
  const k = lookKey(layers); let p = tpls.get(k); if (!p) { tpls.set(k, p = Promise.all(layers.map(layer))); p.catch(() => tpls.delete(k)); } return p;
}
export function geo(polys: number[][]) {
  let g = geos.get(polys); if (g) return g; const pos: number[] = [], uv: number[] = [], nrm: number[] = [], idx: number[] = [];
  for (const q of polys) { const b = pos.length / 3; for (let i = 0; i < 4; i++) { pos.push(q[i * 5], q[i * 5 + 1], q[i * 5 + 2]); uv.push(q[i * 5 + 3], 1 - q[i * 5 + 4]); nrm.push(q[20], q[21], q[22]); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setIndex(idx); geos.set(polys, g); return g;
}
const dyed = new Map<string, Skin>();
/** деталь цвета краски: шерсть — краска × 0.75, белая 0xE6E6E6 (ColorLerper.Type.SHEEP); plain — сама краска (ошейник). Материалы — по одному на цвет */
export function dye(s: Skin, color: string, plain = false): Skin {
  const k = [(s[0] as Lambert).map!.uuid, color, plain].join(); let w = dyed.get(k); if (w) return w;
  const c = new THREE.Color(color === 'white' && !plain ? 0xe6e6e6 : DYES[color + '_dye']?.[0] ?? 0xe6e6e6); if (color !== 'white' && !plain) c.convertLinearToSRGB().multiplyScalar(.75).convertSRGBToLinear();
  w = s.map(m => { const n = (m as Lambert).clone(); n.color.multiply(c); return n; }) as unknown as Skin; dyed.set(k, w); return w;
}
const variant = (color: number, glow: number) => { const all = new Map<Skin, THREE.Material>(); return (s: Skin) => { let m = all.get(s); if (!m) { const c = (s[0] as Lambert).clone(); c.color.setScalar(color); if (glow) c.emissive.setScalar(glow); all.set(s, m = c); } return m; }; };
/** крипер перед взрывом мигает белым (getWhiteOverlayProgress); мокрый волк темнее (getWetShade). ponytail: без плавного высыхания */
export const white = variant(.5, .4), wet = variant(.56, 0);
