package live.brainadz.loopcue

// Parses the server manifest (GET /api/player/manifest) into schedule entries.
// Uses org.json, which ships with Android (and is a test dependency on the JVM).

import org.json.JSONArray
import org.json.JSONObject

data class Asset(val id: String, val type: String, val bytes: Long, val sha256: String, val url: String)

data class PlayerManifest(
    val version: String,
    val screenName: String,
    val screenCode: String,
    val timezone: String,
    val width: Int,
    val height: Int,
    val pollSeconds: Int,
    val entries: List<Entry>,
    val fallback: Entry?,
    val assets: List<Asset>,
    val raw: String,
) {
    val totalBytes get() = assets.sumOf { it.bytes }

    companion object {
        fun parse(text: String): PlayerManifest {
            val j = JSONObject(text)
            val s = j.getJSONObject("screen")
            return PlayerManifest(
                version = j.getString("version"),
                screenName = s.optString("name"),
                screenCode = s.optString("code"),
                timezone = s.optString("timezone", "Asia/Kolkata"),
                width = s.optInt("width", 1920),
                height = s.optInt("height", 1080),
                pollSeconds = j.optInt("pollSeconds", 20),
                entries = j.optJSONArray("entries").objects().map(::entry),
                fallback = j.optJSONObject("fallback")?.let(::entry),
                assets = j.optJSONArray("assets").objects().map {
                    Asset(it.getString("id"), it.optString("type", "image"), it.optLong("bytes"), it.optString("sha256"), it.optString("url"))
                },
                raw = text,
            )
        }

        private fun JSONArray?.objects(): List<JSONObject> = if (this == null) emptyList() else (0 until length()).map { getJSONObject(it) }

        private fun JSONObject.str(k: String): String? = if (isNull(k) || !has(k)) null else getString(k)

        private fun entry(e: JSONObject): Entry {
            val rec = e.optJSONObject("recurrence")?.let { r ->
                val d = r.optJSONArray("days")
                Recurrence(if (d == null) emptyList() else (0 until d.length()).map { d.getInt(it) }, r.optString("start", "00:00"), r.optString("end", "24:00"))
            }
            return Entry(
                cueId = e.optLong("cueId"),
                title = e.optString("title"),
                mode = e.optString("mode", "now"),
                kind = e.optString("kind", "content"),
                priority = e.optInt("priority"),
                startsAt = Schedule.parseIso(e.str("startsAt")),
                expiresAt = Schedule.parseIso(e.str("expiresAt")),
                createdAt = Schedule.parseIso(e.str("createdAt")) ?: 0,
                recurrence = rec,
                repeat = e.optBoolean("repeat", true),
                sponsorId = if (e.isNull("sponsorId") || !e.has("sponsorId")) null else e.getLong("sponsorId"),
                sharePercent = e.optInt("sharePercent"),
                items = e.optJSONArray("items").objects().map {
                    Item(it.getString("assetId"), it.optString("type", "image"), it.optLong("durationMs", 10000), it.optString("creative", "Untitled"))
                },
            )
        }
    }
}
