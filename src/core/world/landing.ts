// На что упал (Block.fallOn): кровать смягчает вдвое, сено и мёд — урон × 0.2, слизь и рыхлый снег — без урона, острие сталагмита — (высота + 2.5) × 2
/** урон от падения с высоты d на блок s; tip — на острие */
export function fallDamage(d: number, s: string | null | undefined, /** безопасная высота (SAFE_FALL_DISTANCE) */ safe = 3): { dmg: number, tip: boolean } {
  const n = (s ?? '').replace(/^minecraft:|\[.*$/g, ''), tip = n === 'pointed_dripstone' && /vertical_direction=up/.test(s!) && /thickness=tip[,\]]/.test(s!);
  const [dist, mod] = tip ? [d + 2.5, 2] : /_bed$/.test(n) && n !== 'straw_bed' || n === 'shelf_mushroom' ? [d * .5, 1] : n === 'hay_block' || n === 'honey_block' ? [d, .2] : n === 'slime_block' || n === 'powder_snow' ? [d, 0] : [d, 1];
  return { dmg: Math.max(0, Math.floor((dist + 1e-6 - safe) * mod)), tip };
}
