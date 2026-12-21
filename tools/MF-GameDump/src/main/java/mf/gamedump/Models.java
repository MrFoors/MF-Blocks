package mf.gamedump;

import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.IdentityHashMap;
import java.util.Map;

// Модели сущностей без запуска игры (для Actions): LayerDefinitions.createRoots() → запечь каждый слой → тот же вид, что layers в models.json мода.
// gradle dumpModels -Pout=<файл>. Нужна только геометрия: окна, мир и видеокарта не нужны.
public class Models {
	public static void main(String[] args) throws Exception {
		JsonArray errors = new JsonArray();
		try { Class.forName("net.minecraft.SharedConstants").getMethod("tryDetectVersion").invoke(null); } catch (Throwable e) { errors.add("version: " + e); }
		try { Class.forName("net.minecraft.server.Bootstrap").getMethod("bootStrap").invoke(null); } catch (Throwable e) { errors.add("bootstrap: " + e); }
		JsonObject layers = new JsonObject();
		Map<?, ?> roots = (Map<?, ?>) Class.forName("net.minecraft.client.model.geom.LayerDefinitions").getMethod("createRoots").invoke(null);
		for (Map.Entry<?, ?> en : roots.entrySet()) {
			try { layers.add(String.valueOf(en.getKey()), MFGameDump.ser(MFGameDump.call(en.getValue(), "bakeRoot"), new IdentityHashMap<>(), 0)); }
			catch (Throwable e) { errors.add("layer " + en.getKey() + ": " + e); }
		}
		JsonObject out = new JsonObject(); out.add("layers", layers); out.add("errors", errors);
		Files.writeString(Path.of(args[0]), new GsonBuilder().disableHtmlEscaping().create().toJson(out));
		System.out.println("MF-GameDump models: " + layers.size() + " layers, " + errors.size() + " errors");
		System.exit(0); // Bootstrap оставляет потоки
	}
}
