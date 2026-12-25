// Яйцо дракона (DragonEggBlock.teleport): тронули — прыгает в случайное место рядом, где пусто и есть на чём стоять. Падает — как песок (entity/falling.ts)
export function leap(get: (x: number, y: number, z: number) => string | null | undefined, x: number, y: number, z: number, int: (n: number) => number): number[] | null {
  for (let i = 0; i < 1000; i++) { const a = x + int(16) - int(16), b = y + int(8) - int(8), c = z + int(16) - int(16); if (b >= 0 && !get(a, b, c) && (b === 0 || get(a, b - 1, c))) return [a, b, c]; }
  return null;
}
