// что тормозит: самое долгое за секунду по видам работы — в счётчике FPS рядом с ⚡ (scene.ts)
export const prof = new Map<string, number>();
/** полная проверка (deep.ts): сколько всего ушло на каждую работу */ export const sums: { on: Map<string, { n: number, ms: number, max: number }> | null } = { on: null };
export function took(name: string, t0: number) { const d = performance.now() - t0; if (sums.on) { const s = sums.on.get(name) ?? { n: 0, ms: 0, max: 0 }; s.n++; s.ms += d; s.max = Math.max(s.max, d); sums.on.set(name, s); } if (d > (prof.get(name) || 0)) prof.set(name, d); }
export function worst() { let n = '', v = 0; for (const [k, d] of prof) if (d > v) { v = d; n = k; } prof.clear(); return v > 30 ? n + ' ' + Math.round(v) : ''; }
/** темп ядра: мс между его тиками (server/core.ts, keepPace) — в нём же идут по экрану мобы и предметы */
export const beat = { ms: 50 };
