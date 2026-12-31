// Трава, цветы и веточки листвы вдали не выключаются разом, а растворяются: у каждого растения своё расстояние (от NEAR до FAR — по месту в мире),
// последние FADE блоков до него оно тает точками. В игре растения видны до края мира, у Sodium — тоже: своё, ради телефона.
// Кого уже не видно, тех видеокарте не отправляем: в клетке растения лежат от самых стойких, берём начало (cull.ts, thin)

export const NEAR = 48, FAR = 112, FADE = 8, TWIG = 32, /** ближе — пышных веточек блока нет: они у самых глаз */ LUSH_NEAR = 1.75;
/** ДОКУДА ВИДНА ПЫШНАЯ ЛИСТВА, и вторая плоскость её блока — дальше крест не отличить от одной. На телефоне ближе: почти вся цена — в листве от 10 до 22 блоков. Redmi 2026-12-31, чёткость 240 %, над кронами: 22 и 22 — +5,3 мс на кадр,
 *  22 и 10 — +2,8, 14 и 7 — +1,2; под деревьями +5,8, +5,8 и +4,2 */
export const [LUSH, LUSH_BOTH] = globalThis.matchMedia?.('(pointer:coarse)').matches ? [14, 7] : [22, 10];
/** 0…15: насколько растение стойкое — исчезает на NEAR + (h + 1) / 16 пути до FAR. По столбцу: у высокой травы обе половины исчезают вместе */
export function hardy(x: number, z: number) { let u = Math.imul(x, 73856093) ^ Math.imul(z, 83492791); u ^= u >>> 13; u = Math.imul(u, 1274126177); return (u ^ u >>> 16) & 15; }
/** что прореживать понемногу: растения. Факелы, рельсы, провод, таблички — все вместе, у самого FAR: по ним видно постройку и механизм */
export const WEED = /(^|:|_)(grass|fern|tulip|daisy|dandelion|poppy|orchid|allium|bluet|cornflower|lily_of_the_valley|wither_rose|torchflower|sunflower|lilac|peony|pitcher_plant|eyeblossom|bush|pink_petals|wildflowers|leaf_litter|sprouts|roots|seagrass|kelp|kelp_plant|mushroom|fungus)$/;
/** 0 — растворять, 1 — видно всё (настройка «Трава и цветы: показывать», снимок постройки) */
export const thinAll = { value: 0 };
const NOISE = `
if (vThin < 1. && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) >= vThin) discard;
#include <alphatest_fragment>`;
const patch = (s: any, at: string) => { s.uniforms.thinAll = thinAll;
  s.vertexShader = 'uniform float thinAll; varying float vThin;\n' + s.vertexShader.replace('#include <project_vertex>', at + '\n#include <project_vertex>'); // не begin_vertex: у кусков его уже заменила распаковка (texarr.ts)
  s.fragmentShader = 'varying float vThin;\n' + s.fragmentShader.replace('#include <alphatest_fragment>', NOISE); };
/** трава, цветы, факелы — в общей сетке куска; стойкость (0…15 — hardy, 15 и у тех, кого не прореживаем) лежит у вершины в старших битах vc.w */
export const thinDeco = (s: any) => { patch(s, `vThin = max(thinAll, clamp((mix(${NEAR}., ${FAR}., (floor(vc.w / 16.) + 1.) / 16.) - distance((modelMatrix * vec4(transformed, 1.)).xyz, cameraPosition)) / ${FADE}., 0., 1.));`);
  // растаявшее целиком — за дальнюю плоскость: видеокарта отбросит грань до точек. Только глубина, место на экране прежнее: если за границей лишь часть углов, остаток грани не исказится
  s.vertexShader = s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>\nif (thinAll < .5 && distance((modelMatrix * vec4(transformed, 1.)).xyz, cameraPosition) > ${NEAR}. + ${(FAR - NEAR) / 16}. * (floor(vc.w / 16.) + 1.) + .5) gl_Position.z = 2. * gl_Position.w;`); };
/** веточки листвы (массив текстур): тают все вместе, полосой перед TWIG */
export const thinTwig = (s: any) => patch(s, `vThin = clamp((${TWIG}. - distance((modelMatrix * vec4(transformed, 1.)).xyz, cameraPosition)) / 12., 0., 1.);`);
