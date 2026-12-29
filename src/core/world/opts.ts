// Что выбрано во вкладке «Мир» при создании (WorldOptions, WorldPreset): хранится у мира (SoloWorld.opts), доходит до Endless.load. Нет поля — обычный мир с постройками
export const TYPES = ['normal', 'flat', 'large_biomes', 'amplified', 'single_biome'] as const;
export type WorldOpts = { /** тип мира */ type?: (typeof TYPES)[number], /** создавать постройки */ structures?: boolean, /** сундук с припасами у точки появления */ bonus?: boolean };
/** что генерация уже умеет: есть здесь — кнопка живая, нет — серая. Включить новое — дописать строку: 'type:flat', 'structures:false', 'bonus:true' */
export const CAN = new Set<string>(['type:normal', 'structures:true', 'bonus:false']);
