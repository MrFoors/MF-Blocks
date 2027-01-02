package mf.gamedump;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import net.minecraft.core.BlockPos;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.entity.TheEndGatewayBlockEntity;
import net.minecraft.world.phys.Vec3;

/** Врата главного острова: игра сама ищет дальний остров, ставит там вторые врата и выбирает место для игрока. Землю создаёт настоящую, блоков мира в записи нет */
class WorldgenGates {
	static JsonArray at(BlockPos p) { JsonArray a = new JsonArray(); a.add(p.getX()); a.add(p.getY()); a.add(p.getZ()); return a; }
	static JsonObject run(ServerLevel level) throws Exception {
		var exit = TheEndGatewayBlockEntity.class.getDeclaredField("exitPortal"); exit.setAccessible(true); JsonArray all = new JsonArray();
		for (int i = 0; i < 20; i++) { double a = 2 * (-Math.PI + Math.PI / 20 * i); BlockPos p = new BlockPos((int) Math.floor(96 * Math.cos(a)), 75, (int) Math.floor(96 * Math.sin(a)));
			level.setBlock(p, Blocks.END_GATEWAY.defaultBlockState(), 2); TheEndGatewayBlockEntity e = (TheEndGatewayBlockEntity) level.getBlockEntity(p); Vec3 to = e.getPortalPosition(level, p); BlockPos x = (BlockPos) exit.get(e);
			JsonObject o = new JsonObject(); o.add("gate", at(p)); o.add("exit", at(x)); JsonArray t = new JsonArray(); t.add(to.x); t.add(to.y); t.add(to.z); o.add("to", t); o.addProperty("under", WorldgenDump.str(level.getBlockState(BlockPos.containing(to).below())));
			TheEndGatewayBlockEntity far = (TheEndGatewayBlockEntity) level.getBlockEntity(x); o.add("back", at((BlockPos) exit.get(far))); Vec3 home = far.getPortalPosition(level, x); JsonArray h = new JsonArray(); h.add(home.x); h.add(home.y); h.add(home.z); o.add("home", h);
			int stones = 0; for (BlockPos q : BlockPos.betweenClosed(x.offset(-8, -24, -8), x.offset(8, -4, 8))) if (level.getBlockState(q).is(Blocks.END_STONE)) stones++; o.addProperty("stones", stones); all.add(o); }
		JsonObject out = new JsonObject(); out.addProperty("seed", String.valueOf(level.getSeed())); out.add("gates", all); return out;
	}
}
