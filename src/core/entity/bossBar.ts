// Полоска босса (BossEvent, ServerBossEvent): имя, цвет, деления, сколько осталось. Чей босс — тот и говорит, что показать (крючок `bar` у вида моба), а кому видно — решает ядро.

export type BossBar = {
  /** ключ названия из переводов игры */ name: string,
  color: 'pink' | 'blue' | 'red' | 'green' | 'yellow' | 'purple' | 'white',
  /** на сколько частей поделена; нет — сплошная */ notches?: 6 | 10 | 12 | 20,
  /** осталось, 0…1 */ left: number,
  /** сколько разбойников осталось (приписка к названию) */ few?: number,
  /** мир темнеет (setDarkenScreen); туман ближе (setCreateWorldFog) */ dark?: boolean, fog?: boolean,
};
/** полоска моба и докуда она видна: без from — от самого моба вширь (как игра шлёт сущность: clientTrackingRange 10 кусков), с from — шаром вокруг точки (бой с драконом) */
export type Barred = BossBar & { reach?: number, from?: number[] };
export type BarView = BossBar & { id: number };

/** что игрок уже видит: наружу — только перемены */
export class BossBars {
  private seen = new Map<number, string>();
  /** p — игрок (ноги); null — не гуляет, полосок нет */
  take(p: { x: number, y: number, z: number } | null, mobs: Iterable<[{ id: number, x?: number, z?: number, removed?: boolean, name?: string }, Barred | null]>) {
    const set: BarView[] = [], now = new Set<number>();
    if (p) for (const [e, b] of mobs) {
      if (!b || e.removed) continue; const { reach = 160, from, ...bar } = b, c = from ?? [e.x!, p.y, e.z!];
      if ((c[0] - p.x) ** 2 + (c[1] - p.y) ** 2 + (c[2] - p.z) ** 2 > reach * reach) continue;
      now.add(e.id); const v = { id: e.id, ...bar, name: e.name ?? bar.name, left: Math.max(0, Math.min(1, bar.left)) }, j = JSON.stringify(v); if (this.seen.get(e.id) !== j) { this.seen.set(e.id, j); set.push(v); }
    }
    const gone = [...this.seen.keys()].filter(id => !now.has(id)); for (const id of gone) this.seen.delete(id);
    return set.length || gone.length ? { set, gone } : null;
  }
}
