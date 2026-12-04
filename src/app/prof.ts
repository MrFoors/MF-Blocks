// что тормозит: самое долгое за секунду по видам работы — в счётчике FPS рядом с ⚡ (scene.ts)
export const prof = new Map<string, number>();
export function took(name: string, t0: number) { const d = performance.now() - t0; if (d > (prof.get(name) || 0)) prof.set(name, d); }
export function worst() { let n = '', v = 0; for (const [k, d] of prof) if (d > v) { v = d; n = k; } prof.clear(); return v > 30 ? n + ' ' + Math.round(v) : ''; }
