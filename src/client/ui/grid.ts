/** Экран в точках интерфейса игры (S — сколько пикселей CSS в точке): целое число точек, ширина чётная, левый край — ровно на точке экрана телефона.
 *  Иначе серединка приходится на полпикселя, и рамки, кнопки и картинки выходят размытыми, а не как в игре */
export function frame(S: number) {
  const D = devicePixelRatio || 1, W = Math.floor(innerWidth / S / 2) * 2, H = Math.floor(innerHeight / S);
  return { W, H, x: Math.round((innerWidth - W * S) / 2 * D) / D };
}
