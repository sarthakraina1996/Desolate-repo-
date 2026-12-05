package live.brainadz.loopcue

// Offline schedule evaluation: a line-for-line port of loopcue/shared/schedule.js, so the
// player picks the same content as the studio preview with no network.
//   override > schedule (dayparts) > newest "play now" > evergreen fallback.
// Plain Kotlin (no Android imports) so it is unit-tested on the JVM.

import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale
import java.util.TimeZone

data class Recurrence(val days: List<Int>, val start: String, val end: String)

data class Item(
    val assetId: String,
    val type: String,
    val durationMs: Long,
    val creative: String,
    val cueId: Long = 0,
    val sponsorId: Long? = null,
)

data class Entry(
    val cueId: Long,
    val title: String,
    val mode: String, // override | schedule | now | fallback
    val kind: String = "content", // content | sponsor
    val priority: Int = 0,
    val startsAt: Long? = null,
    val expiresAt: Long? = null,
    val createdAt: Long = 0,
    val recurrence: Recurrence? = null,
    val repeat: Boolean = true,
    val sponsorId: Long? = null,
    val sharePercent: Int = 0,
    val items: List<Item> = emptyList(),
)

data class Resolved(val layer: String, val entry: Entry?, val sponsors: List<Entry>)

class LoopState {
    var entryKey: String? = null
    var index = 0
    var contentMs = 0L
    var sponsorMs = 0L
    var sponsorIndex = 0
}

data class Next(val item: Item?, val sponsor: Boolean = false, val held: Boolean = false)

object Schedule {
    fun parseIso(s: String?): Long? {
        if (s.isNullOrEmpty()) return null
        for (p in listOf("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", "yyyy-MM-dd'T'HH:mm:ss'Z'")) {
            try {
                val f = SimpleDateFormat(p, Locale.US)
                f.timeZone = TimeZone.getTimeZone("UTC")
                return f.parse(s)?.time
            } catch (_: Exception) {
            }
        }
        return null
    }

    private fun hm(s: String): Int {
        val (h, m) = (s.split(":") + "0").map { it.toIntOrNull() ?: 0 }
        return h * 60 + m
    }

    /** Day of week (0 = Sunday) and minutes since midnight in the screen's time zone. */
    fun zoned(nowMs: Long, tz: String): Pair<Int, Int> {
        val c = Calendar.getInstance(TimeZone.getTimeZone(tz))
        c.timeInMillis = nowMs
        return Pair(c.get(Calendar.DAY_OF_WEEK) - 1, c.get(Calendar.HOUR_OF_DAY) * 60 + c.get(Calendar.MINUTE))
    }

    fun inRecurrence(rec: Recurrence?, nowMs: Long, tz: String): Boolean {
        if (rec == null) return false
        val (dow, minutes) = zoned(nowMs, tz)
        val start = hm(rec.start.ifEmpty { "00:00" })
        val end = hm(rec.end.ifEmpty { "24:00" })
        val days = rec.days.ifEmpty { listOf(0, 1, 2, 3, 4, 5, 6) }
        if (start <= end) return dow in days && minutes >= start && minutes < end
        // Overnight window: the evening part belongs to today, the early morning to yesterday.
        if (minutes >= start) return dow in days
        if (minutes < end) return ((dow + 6) % 7) in days
        return false
    }

    fun withinDates(e: Entry, nowMs: Long) = (e.startsAt == null || nowMs >= e.startsAt) && (e.expiresAt == null || nowMs < e.expiresAt)

    private val newestFirst =
        compareByDescending<Entry> { it.priority }.thenByDescending { it.createdAt }.thenByDescending { it.cueId }

    fun resolve(entries: List<Entry>, nowMs: Long, tz: String, fallback: Entry?): Resolved {
        val live = entries.filter { it.kind != "sponsor" && withinDates(it, nowMs) }
        val sponsors = entries.filter { it.kind == "sponsor" && withinDates(it, nowMs) && (it.recurrence == null || inRecurrence(it.recurrence, nowMs, tz)) }
        fun pick(mode: String, extra: (Entry) -> Boolean = { true }) = live.filter { it.mode == mode && extra(it) }.sortedWith(newestFirst).firstOrNull()
        pick("override")?.let { return Resolved("override", it, sponsors) }
        pick("schedule") { inRecurrence(it.recurrence, nowMs, tz) }?.let { return Resolved("schedule", it, sponsors) }
        pick("now")?.let { return Resolved("now", it, sponsors) }
        return Resolved("fallback", fallback, sponsors)
    }

    /** Next item, interleaving sponsor creatives at their booked share of airtime. */
    fun nextItem(r: Resolved, s: LoopState): Next {
        val entry = r.entry
        val items = entry?.items ?: emptyList()
        val key = if (entry != null) "${entry.cueId}:" else "none"
        if (s.entryKey != key) {
            s.entryKey = key
            s.index = 0
        }
        val share = minOf(90, r.sponsors.sumOf { it.sharePercent })
        val total = s.contentMs + s.sponsorMs
        val sponsorItems = r.sponsors.flatMap { e -> e.items.map { it.copy(sponsorId = e.sponsorId, cueId = e.cueId) } }
        if (sponsorItems.isNotEmpty() && share > 0 && total > 0 && s.sponsorMs.toDouble() / total < share / 100.0) {
            val it = sponsorItems[s.sponsorIndex % sponsorItems.size]
            s.sponsorIndex++
            s.sponsorMs += it.durationMs
            return Next(it, sponsor = true)
        }
        if (items.isEmpty()) return Next(null)
        if (s.index >= items.size) {
            if (!entry!!.repeat) {
                val last = items.last()
                s.contentMs += last.durationMs
                return Next(last.copy(cueId = entry.cueId), held = true)
            }
            s.index = 0
        }
        val it = items[s.index++]
        s.contentMs += it.durationMs
        return Next(it.copy(cueId = entry!!.cueId))
    }
}
