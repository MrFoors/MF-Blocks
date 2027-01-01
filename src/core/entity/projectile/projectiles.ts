// Снаряды и шарики опыта мира: кто как тикает. Новый снаряд — свой файл рядом; брошенное рукой — ещё и строчка в throwable.ts
import type { Ent } from '../base.ts';
import { award, hurtOrb, oneOrb, tickOrb, type Orb } from '../experienceOrb.ts';
import { cloud, tickCloud, type Cloud } from './areaEffectCloud.ts';
import { mobShot, tickArrow, type Arrow } from './arrow.ts';
import { eye, tickEye, type Eye } from './eyeOfEnder.ts';
import { fangs, tickFangs, type Fangs } from './evokerFangs.ts';
import { cast, reel, tickHook, type Hook } from './fishingHook.ts';
import { spew } from './llamaSpit.ts';
import { launch, tickRocket, type Rocket } from './fireworkRocket.ts';
import { Shots } from './projectile.ts';
import { dispense, mobThrow, shootFrom, volley } from './shoot.ts';
import { bullet, burst, tickBullet, type Bullet } from './shulkerBullet.ts';
import { spit } from './smallFireball.ts';
import { lob } from './splashPotion.ts';
import type { Thrown } from './throw.ts';
import { puff } from './windCharge.ts';
import { tickThrown } from './throwable.ts';

type Rest<F> = F extends (w: Shots, ...a: infer A) => infer R ? (...a: A) => R : never;
export class Projectiles extends Shots {
  tick(e: Ent) { if ((e as Bullet).what === 'shulker_bullet') tickBullet(this, e as Bullet); else if ((e as Fangs).what === 'evoker_fangs') tickFangs(this, e as Fangs); else if ((e as Cloud).what === 'area_effect_cloud') tickCloud(this, e as Cloud); else if ((e as Rocket).what === 'firework_rocket') tickRocket(this, e as Rocket); else if ((e as Eye).what === 'ender_eye') tickEye(this, e as Eye); else if (e.kind === 'bottle') tickThrown(this, e as Thrown); else if (e.kind === 'arrow') tickArrow(this, e as Arrow); else if (e.kind === 'hook') tickHook(this, e as Hook); else tickOrb(this, e as Orb); }
  hurt(e: Ent, d: number) { if (e.kind === 'xp') hurtOrb(this, e, d); } // снаряды не ранятся (Projectile.hurtServer — false)
  dispense: Rest<typeof dispense> = (...a) => dispense(this, ...a);
  volley: Rest<typeof volley> = (...a) => volley(this, ...a);
  shootFrom: Rest<typeof shootFrom> = (...a) => shootFrom(this, ...a);
  mobShot: Rest<typeof mobShot> = (...a) => mobShot(this, ...a);
  mobThrow: Rest<typeof mobThrow> = (...a) => mobThrow(this, ...a);
  cloud: Rest<typeof cloud> = (...a) => cloud(this, ...a);
  spit: Rest<typeof spit> = (...a) => spit(this, ...a);
  puff: Rest<typeof puff> = (...a) => puff(this, ...a);
  spew: Rest<typeof spew> = (...a) => spew(this, ...a);
  fangs: Rest<typeof fangs> = (...a) => fangs(this, ...a);
  burst: Rest<typeof burst> = (...a) => burst(this, ...a);
  bullet: Rest<typeof bullet> = (...a) => bullet(this, ...a);
  launch: Rest<typeof launch> = (...a) => launch(this, ...a);
  eye: Rest<typeof eye> = (...a) => eye(this, ...a);
  lob: Rest<typeof lob> = (...a) => lob(this, ...a);
  cast: Rest<typeof cast> = (...a) => cast(this, ...a);
  reel: Rest<typeof reel> = (...a) => reel(this, ...a);
  one: Rest<typeof oneOrb> = (...a) => oneOrb(this, ...a);
  award: Rest<typeof award> = (...a) => award(this, ...a);
}
