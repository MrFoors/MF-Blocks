// Что выбрано во вкладке «Мир» при создании (WorldOptions, WorldPreset): хранится у мира (SoloWorld.opts), доходит до Endless.load. Нет поля — обычный мир с постройками
export const TYPES = ['normal', 'flat', 'large_biomes', 'amplified', 'single_biome'] as const;
export type WorldOpts = { /** тип мира */ type?: (typeof TYPES)[number], /** создавать постройки */ structures?: boolean, /** сундук с припасами у точки появления */ bonus?: boolean, /** «один биом»: какой; нет — равнина */ biome?: string, /** суперплоский: «Настроить»; нет — Classic Flat */ flat?: Flat };
/** слои снизу вверх: блок и толщина; lakes — озёра лавы, features — украшения биома, sets — какие наборы построек (structure_set) */
export type Flat = { layers: [string, number][], biome: string, lakes?: boolean, features?: boolean, sets: string[] };
/** что генерация уже умеет: есть здесь — кнопка живая, нет — серая. Включить новое — дописать строку: 'type:flat', 'structures:false', 'bonus:true' */
export const CAN = new Set<string>([...TYPES.map(t => 'type:' + t), 'structures:true', 'structures:false', 'bonus:true', 'bonus:false']);
