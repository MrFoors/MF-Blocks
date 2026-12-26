// Хранилище (VaultBlockEntity, VaultState): игрок рядом – просыпается и показывает, что внутри; ключ испытаний открывает его, вещи вылетают по одной. Каждому игроку – один раз
import type { BlockEntities } from '../../blockEntities.ts';
import type { Dice } from '../../../entity/spawnRules.ts';
import { put, same, type Box, type Item, type Part } from './box.ts';
import { bare, keyOf, type TrialEnv, type Vault } from './trial.ts';

type State = 'inactive' | 'active' | 'unlocking' | 'ejecting';
type Own = { got: boolean, items: Item[], need: number, /** до этого тика состояние не меняется */ until: number, failed: number, show: Item | null, linked: boolean, told: string, /** столько тиков делать нечего */ nap: number };
const load = (r: BlockEntities, p: Part): Own => { const d = r.env.data(p.k) as Vault | undefined, items = [...d?.items_to_eject ?? []]; return { got: !!d?.rewarded, items, need: items.length, until: 0, failed: -1e9, show: null, linked: false, told: '', nap: 0 }; };
function save(r: BlockEntities, p: Part, o: Own) {
  const { rewarded: _, items_to_eject: _a, ...d } = (r.env.data(p.k) ?? {}) as Vault, n: Vault = { ...d, ...(o.got ? { rewarded: 1 } : {}), ...(o.items.length ? { items_to_eject: [...o.items] } : {}) }; r.env.setData(p.k, Object.keys(n).length ? n as any : null);
}
const last = (o: Own) => o.items.at(-1) ?? null, stateOf = (s: string) => /vault_state=(\w+)/.exec(s)![1] as State;
/** cycleDisplayItemFromLootTable: что показать – одна из вещей, которые могли бы выпасть */
function cycle(env: TrialEnv, p: Part, o: Own, d: Vault | undefined, roll: () => Dice) { if (!keyOf(d).id) { o.show = null; return; } const l = env.loot(d?.config?.override_loot_table_to_display ?? d?.config?.loot_table ?? 'chests/trial_chambers/reward', p.x, p.y, p.z); o.show = l.length ? l[roll().int(l.length)] : null; }
/** setVaultState: блок, потом что бывает на выходе и на входе */
function turn(r: BlockEntities, p: Part, s: string, to: State, o: Own, roll: () => Dice) {
  const env = r.env.trial!, { x, y, z } = p, omen = s.includes('ominous=true') ? 1 : 0, say = (ev: string) => env.sound(x + .5, y + .5, z + .5, 'vault.' + ev); r.env.place(x, y, z, put(s, 'vault_state', to)); if (stateOf(s) === 'ejecting') say('close_shutter');
  if (to === 'inactive') { o.show = null; env.event(3016, x, y, z, omen); } else if (to === 'active') { if (!o.show) cycle(env, p, o, r.env.data(p.k) as Vault | undefined, roll); env.event(3015, x, y, z, omen); } else say(to === 'unlocking' ? 'insert_item' : 'open_shutter');
}
const look = (env: TrialEnv, p: Part, o: Own) => { const k = JSON.stringify([o.show, o.linked]); if (k !== o.told) { o.told = k; env.show(p.x, p.y, p.z, o.show, o.linked); } };
/** tryInsertKey: нажали предметом */
export function insertKey(r: BlockEntities, p: Part, s: string, it: Item) {
  const env = r.env.trial, o = r.entry(p.k)?.own as Own | undefined; if (!env || !o || stateOf(s) !== 'active') return; const d = r.env.data(p.k) as Vault | undefined, key = keyOf(d), now = r.env.time(), c = d?.config; if (!key.id) return;
  const wrong = !same({ ...it, id: bare(it.id) }, { ...key, components: undefined }) || it.count < key.count; if (wrong || o.got) { if (now >= o.failed + 15) { env.sound(p.x + .5, p.y + .5, p.z + .5, 'vault.' + (wrong ? 'insert_item_fail' : 'reject_rewarded_player')); o.failed = now; } return; }
  const l = env.loot(c?.loot_table ?? 'chests/trial_chambers/reward', p.x, p.y, p.z); if (!l.length) return; let dice: Dice | undefined;
  o.nap = 0; o.items = l; o.need = l.length; o.show = last(o); o.until = now + 14; turn(r, p, s, 'unlocking', o, () => dice ??= env.dice(p.x, p.y, p.z)); o.got = true; o.linked = false; look(env, p, o); save(r, p, o);
}
export const vault: Box = {
  load, busy: () => true, idle: h => (h.own as Own).nap > 0 && !!(h.own as Own).nap--, data: (r, p) => { const h = r.entry(p.k); if (h) h.own = load(r, p); }, gone: (r, p) => { r.env.trial?.show(p.x, p.y, p.z, null, false); },
  tick: (r, p, s, h) => {
    const env = r.env.trial, o = h.own as Own; if (!env) return; const now = r.env.time(), state = stateOf(s), d = r.env.data(p.k) as Vault | undefined, c = d?.config, { x, y, z } = p; let dice: Dice | undefined; const roll = () => dice ??= env.dice(x, y, z);
    if (now % 20 === 0 && state === 'active') cycle(env, p, o, d, roll);
    if (now >= o.until) {
      const people = (range: number): State => { o.linked = !o.got && env.here(x, y, z, range, false, true); o.until = now + 20; return o.linked ? 'active' : 'inactive'; }; let to = state; // updateStateForConnectedPlayers
      if (state === 'inactive') to = people(c?.activation_range ?? 4); else if (state === 'active') to = people(c?.deactivation_range ?? 4.5); else if (state === 'unlocking') { o.until = now + 20; to = 'ejecting'; }
      else if (!o.items.length) { o.need = 0; to = people(c?.deactivation_range ?? 4.5); }
      else { const part = o.need === 1 ? 1 : 1 - (o.items.length - 1) / (o.need - 1), it = o.items.pop()!; r.env.spawnItem(x, y, z, [0, 1, 0], it, 2); env.event(3017, x, y, z, 0); env.sound(x + .5, y + .5, z + .5, 'vault.eject_item', 1, .8 + .4 * part); o.show = last(o); o.until = now + 20; save(r, p, o); }
      if (to !== state) turn(r, p, s, to, o, roll);
    }
    look(env, p, o); if (/=inactive/.test(r.env.get(x, y, z) ?? '') && o.until > now) o.nap = o.until - now - 1;
  },
};
