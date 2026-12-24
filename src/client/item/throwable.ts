// Бросок: заряд ветра, снежок, яйцо, пузырёк опыта, жемчуг (ThrowableItemProjectile). Куда попал, считает ядро
import { sendThrow } from '../../editor/edit.ts';
import { spend } from '../inv.ts';
import { sound } from '../sound.ts';
import { aimed, held, me, moved, type Item } from './item.ts';

const send = () => {
  const w = me.w!, n = /egg$/.test(held()) ? 'egg' : held(); sound(`entity.${n}.throw`, .5, .4 / (Math.random() * .4 + .8)); sendThrow({ what: n, ...aimed(w), move: moved(w), onGround: w.onGround }); spend();
};
export const throwable: Item = { use: send };
let at = 0; // перезарядка 1 с (use_cooldown)
export const pearl: Item = { use: () => { if (performance.now() - at < 1000) return; at = performance.now(); send(); } };
let gust = 0; // заряд ветра — раз в полсекунды
export const wind: Item = { use: () => { if (performance.now() - gust < 500) return; gust = performance.now(); send(); } };
