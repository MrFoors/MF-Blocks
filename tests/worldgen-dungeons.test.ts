// Подземелья и всё подземное вместе (docs/worldgen.md, шаг Б) против записи игры
import { compare } from './worldgenData.ts';

compare('rooms', ['monster_room']);
compare('under', ['ore', 'geode', 'monster_room']);
