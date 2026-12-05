package live.brainadz.loopcue

// Everything the player keeps on disk:
//   files/assets/<id>        downloaded, checksum-verified files
//   files/parts/<id>.part    partial downloads, resumed with HTTP Range
//   files/manifest.json      the ACTIVE manifest; replaced by an atomic rename only after
//                            every file of the new version is saved
//   files/playback.jsonl     proof-of-play queue, bounded, flushed on each report

import android.content.Context
import java.io.File
import org.json.JSONArray
import org.json.JSONObject

class Store(ctx: Context) {
    private val root = ctx.filesDir
    val assets = File(root, "assets").apply { mkdirs() }
    val parts = File(root, "parts").apply { mkdirs() }
    private val manifestFile = File(root, "manifest.json")
    private val queueFile = File(root, "playback.jsonl")
    private val prefs = ctx.getSharedPreferences("loopcue", Context.MODE_PRIVATE)

    var token: String?
        get() = prefs.getString("token", null)
        set(v) = prefs.edit().putString("token", v).apply()

    fun asset(id: String) = File(assets, id)
    fun part(id: String) = File(parts, "$id.part")
    fun has(a: Asset) = asset(a.id).let { it.exists() && it.length() == a.bytes }

    fun loadActive(): PlayerManifest? = try {
        if (manifestFile.exists()) PlayerManifest.parse(manifestFile.readText()) else null
    } catch (_: Exception) {
        null
    }

    /** Atomic version switch: write a temp file, then rename over the active manifest. */
    fun activate(m: PlayerManifest) {
        val tmp = File(root, "manifest.json.tmp")
        tmp.writeText(m.raw)
        if (!tmp.renameTo(manifestFile)) {
            manifestFile.delete()
            tmp.renameTo(manifestFile)
        }
    }

    fun clearActive() {
        manifestFile.delete()
    }

    /** Deletes files no longer used by the active manifest, keeping storage within budget. */
    fun collectGarbage(m: PlayerManifest) {
        val keep = m.assets.map { it.id }.toSet()
        assets.listFiles()?.forEach { if (it.name !in keep) it.delete() }
        parts.listFiles()?.forEach { if (it.name.removeSuffix(".part") !in keep) it.delete() }
    }

    fun usedMb(): Long = (assets.listFiles()?.sumOf { it.length() } ?: 0L) / 1048576

    @Synchronized
    fun queuePlayback(e: JSONObject) {
        queueFile.appendText(e.toString() + "\n")
        // Bounded: keep the newest 2000 events if the screen stays offline for days.
        if (queueFile.length() > 600_000) {
            val lines = queueFile.readLines().takeLast(2000)
            queueFile.writeText(lines.joinToString("\n", postfix = "\n"))
        }
    }

    @Synchronized
    fun pendingPlayback(max: Int = 500): JSONArray {
        val a = JSONArray()
        if (!queueFile.exists()) return a
        queueFile.readLines().take(max).forEach { if (it.isNotBlank()) a.put(JSONObject(it)) }
        return a
    }

    @Synchronized
    fun ackPlayback(keys: Set<String>) {
        if (!queueFile.exists()) return
        val rest = queueFile.readLines().filter { it.isNotBlank() && JSONObject(it).optString("key") !in keys }
        queueFile.writeText(if (rest.isEmpty()) "" else rest.joinToString("\n", postfix = "\n"))
    }
}
