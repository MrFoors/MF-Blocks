// Имя над мобом (NameTag: EntityRenderer, SubmitNodeCollection): белым на тёмной подложке, на полблока выше макушки, всегда лицом к камере.
// В игре его видно, только когда моб под прицелом (MobRenderer.shouldShowName); в редакторе прицела нет — видно у всех
import * as THREE from 'three';

const S = 4, PX = .025; // точек картинки на пиксель шрифта; пиксель шрифта в блоках
export function label(name: string, height: number) {
  const c = document.createElement('canvas'), g = c.getContext('2d')!, font = `${8 * S}px 'MF Minecraft', 'Pixelify Sans', monospace`; g.font = font;
  const w = Math.ceil(g.measureText(name).width / S) + 2; c.width = w * S; c.height = 10 * S; g.font = font; g.textBaseline = 'alphabetic'; g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#fff'; g.fillText(name, S, 8 * S);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.magFilter = THREE.NearestFilter; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false })); // ponytail: сквозь стены не просвечивает
  s.scale.set(w * PX, 10 * PX, 1); s.position.y = height + .5 - 4 * PX; s.renderOrder = 3; return s;
}
export const drop = (s: THREE.Sprite) => { s.removeFromParent(); s.material.map?.dispose(); s.material.dispose(); };
/** вверх ногами (LivingEntityRenderer.isUpsideDownName) */
export const flips = (name?: string) => name === 'Dinnerbone' || name === 'Grumm';
