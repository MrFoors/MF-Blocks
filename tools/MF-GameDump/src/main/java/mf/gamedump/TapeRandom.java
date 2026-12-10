package mf.gamedump;

import com.google.gson.JsonArray;
import net.minecraft.util.RandomSource;
import net.minecraft.world.level.levelgen.PositionalRandomFactory;

/** Случайное в записи сцены (Э7): обёртка над случайными числами игры — отдаёт те же числа и пишет каждое ([вид, число]: i — nextInt,
 *  f — nextFloat, d — nextDouble, b — nextBoolean, l — nextLong, g — nextGaussian). Ядро MF-Blocks в сверке берёт числа отсюда в том же
 *  порядке: если его логика зовёт их так же, как игра, результат совпадёт до блока. */
public final class TapeRandom implements RandomSource {
	private final RandomSource r; public final JsonArray tape = new JsonArray();
	public TapeRandom(RandomSource r) { this.r = r; }
	private void log(String k, Number v) { JsonArray a = new JsonArray(); a.add(k); a.add(v); tape.add(a); }
	@Override public RandomSource fork() { return r.fork(); }
	@Override public PositionalRandomFactory forkPositional() { return r.forkPositional(); }
	@Override public void setSeed(long seed) { r.setSeed(seed); }
	@Override public int nextInt() { int v = r.nextInt(); log("i", v); return v; }
	@Override public int nextInt(int bound) { int v = r.nextInt(bound); log("i", v); return v; }
	@Override public long nextLong() { long v = r.nextLong(); log("l", v); return v; }
	@Override public boolean nextBoolean() { boolean v = r.nextBoolean(); log("b", v ? 1 : 0); return v; }
	@Override public float nextFloat() { float v = r.nextFloat(); log("f", v); return v; }
	@Override public double nextDouble() { double v = r.nextDouble(); log("d", v); return v; }
	@Override public double nextGaussian() { double v = r.nextGaussian(); log("g", v); return v; }
}
