// Яйцо дракона (DragonEggBlock.teleport): тронули — прыгает в случайное место рядом, где пусто и есть на чём стоять. Падает — как песок (entity/falling.ts)
export function leap(get: (x: number, y: number, z: number) => string | null | undefined, x: number, y: number, z: number, int: (n: number) => number, /** низ мира */ min = 0): number[] | null {
  for (let i = 0; i < 1000; i++) { const a = x + int(16) - int(16), b = y + int(8) - int(8), c = z + int(16) - int(16); if (b >= min && b < min + 384 && !get(a, b, c) && (b === min || get(a, b - 1, c))) return [a, b, c]; }
  return null;
}
