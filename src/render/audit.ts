// СВЕРКА ЗЕМЛИ. Дважды видели (Redmi, компьютер пользователя, 2026-12-31): рядом с игроком большой кусок земли не нарисован — вода и трава на месте, а под ними небо; само не проходит, повторить не вышло.
// Поэтому игра проверяет себя сама: куски вокруг игрока, по одному, раз в три минуты — всё ли собранное в кадре, верно ли собрано (поток собирает ещё раз), дошло ли до видеокарты, рисуется ли видимое. Не сошлось — чинит тут же и запоминает, что именно (отчёт «проверить» и список ошибок)
import { noteErr } from '../core/assets/mc.ts';
import { world } from '../editor/edit.ts';
import { st } from '../client/state.ts';
import { making } from '../client/tiles.ts';
import { amiss, chunkDist, chunkMeshes, lands, recheck, undone } from './chunks.ts';
import { unhide } from './cull.ts';
import { verify } from './ground.ts';
import { bench } from './scene.ts';

const NEAR = 64, AGAIN = 180000, at = new Map<number, number>(), found = { hidden: 0, gpu: 0, n: 0 };
/** строка для отчёта */ export const auditText = () => `сверено кусков ${found.n}` + (amiss.lost + amiss.wrong + found.hidden + found.gpu ? `, ИСПРАВЛЕНО: клеток не было в кадре ${amiss.lost}, собраны неверно ${amiss.wrong}, сеток не рисовалось ${found.hidden}, не дошло до видеокарты ${found.gpu}` : ', всё сошлось');
let was = ''; const tell = () => { const t = auditText(), k = t.slice(t.indexOf(',')); if (t.includes('ИСПР') && k !== was) { was = k; noteErr('земля: ' + k.slice(2)); } };
function step() {
  tell(); if (!world.endless || document.hidden || st.paused || bench.on || bench.fed || undone() || making()) return; const now = performance.now(); let best = -1, d = NEAR; for (const k of chunkMeshes.keys()) if (now - (at.get(k) ?? -Infinity) > AGAIN) { const c = chunkDist(k); if (c < d) { d = c; best = k; } }
  if (best < 0 || !recheck(best)) return; at.set(best, now); found.n++; found.hidden += unhide(best); verify(lands.get(best) ?? [], n => { found.gpu += n; }); if (at.size > 500) at.clear();
}
/** сверить всё ещё раз (проверка) */ export const again = () => at.clear();
setInterval(step, 400);
