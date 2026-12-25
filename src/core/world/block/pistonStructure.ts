// Что сдвинет поршень и что сломает (PistonStructureResolver, PistonBaseBlock.isPushable)
import { hasEntity, pushReaction } from '../push.ts';
import type { Redstone } from '../redstone.ts';
import { D, DIRS, K, OPP, type Dir } from './block.ts';

/** можно ли толкнуть блок s на высоте y в сторону dir; destroy — можно ли сломать; conn — откуда тянут */
export function pushable(r: Redstone, s: string | undefined, y: number, dir: Dir, destroy: boolean, conn: Dir) {
  if (y < r.min) return false; if (!s) return true; if (dir === 'down' && y === r.min) return false; const i = r.of(s)!;
  if (i.n === 'piston' || i.n === 'sticky_piston') return i.p.extended !== 'true';
  const re = pushReaction(i.n); if (re === 'block') return false; if (re === 'destroy') return destroy; if (re === 'push_only') return dir === conn; return !hasEntity(i.n);
}
const glue = (r: Redstone, s: string | undefined) => { const n = r.of(s)?.n; return n === 'slime_block' || n === 'honey_block' ? n : ''; };
const sticky = (r: Redstone, s: string | undefined) => !!glue(r, s);
/** слизь и мёд друг к другу не липнут */
const stick = (r: Redstone, a: string | undefined, b: string | undefined) => { const x = glue(r, a), y = glue(r, b); return !!(x || y) && !(x && y && x !== y); };
/** null — не может */
export function resolve(r: Redstone, px: number, py: number, pz: number, f: Dir, extending: boolean): { push: number[][], destroy: number[][], dir: Dir } | null {
  const dir = extending ? f : OPP[f], back = OPP[dir], dv = D[dir], bv = D[back], pk = K(px, py, pz);
  const start = extending ? [px + D[f][0], py + D[f][1], pz + D[f][2]] : [px + 2 * D[f][0], py + 2 * D[f][1], pz + 2 * D[f][2]];
  const push: number[][] = [], destroy: number[][] = [];
  const at = (c: number[]) => r.get(c[0], c[1], c[2]), key = (c: number[]) => K(c[0], c[1], c[2]), add = (c: number[]) => { push.push(c); };
  const indexOf = (c: number[]) => { const k = key(c); for (let i = 0; i < push.length; i++) if (key(push[i]) === k) return i; return -1; };
  const line = (st: number[], d: Dir): boolean => {
    let ns = at(st);
    if (!ns) return true;
    if (!pushable(r, ns, st[1], dir, false, d)) return true;
    if (key(st) === pk) return true;
    if (indexOf(st) >= 0) return true;
    let count = 1; if (count + push.length > 12) return false;
    while (sticky(r, ns)) {
      const c = [st[0] + bv[0] * count, st[1] + bv[1] * count, st[2] + bv[2] * count], prev = ns; ns = at(c);
      if (!ns || !stick(r, prev, ns) || !pushable(r, ns, c[1], dir, false, back) || key(c) === pk) break;
      if (++count + push.length > 12) return false;
    }
    let added = 0;
    for (let i = count - 1; i >= 0; i--) { add([st[0] + bv[0] * i, st[1] + bv[1] * i, st[2] + bv[2] * i]); added++; }
    for (let i = 1; ; i++) {
      const c = [st[0] + dv[0] * i, st[1] + dv[1] * i, st[2] + dv[2] * i], col = indexOf(c);
      if (col > -1) {
        const head = push.slice(0, col), last = push.slice(push.length - added), mid = push.slice(col, push.length - added); push.length = 0; push.push(...head, ...last, ...mid);
        for (let j = 0; j <= col + added; j++) if (sticky(r, at(push[j])) && !branch(push[j])) return false;
        return true;
      }
      ns = at(c); if (!ns) return true;
      if (!pushable(r, ns, c[1], dir, true, dir) || key(c) === pk) return false;
      if (pushReaction(r.of(ns)!.n) === 'destroy') { destroy.push(c); return true; }
      if (push.length >= 12) return false;
      add(c); added++;
    }
  };
  const branch = (c: number[]): boolean => {
    const from = at(c);
    for (const d of DIRS) { if (D[d][0] * dv[0] + D[d][1] * dv[1] + D[d][2] * dv[2] !== 0 || (d === dir || d === back)) continue;
      const n = [c[0] + D[d][0], c[1] + D[d][1], c[2] + D[d][2]]; if (stick(r, at(n), from) && !line(n, d)) return false; }
    return true;
  };
  const first = at(start);
  if (!pushable(r, first, start[1], dir, false, f)) { if (extending && first && pushReaction(r.of(first)!.n) === 'destroy') { destroy.push(start); return { push, destroy, dir }; } return null; }
  if (!line(start, dir)) return null;
  for (let i = 0; i < push.length; i++) if (sticky(r, at(push[i])) && !branch(push[i])) return null;
  return { push, destroy, dir };
}
