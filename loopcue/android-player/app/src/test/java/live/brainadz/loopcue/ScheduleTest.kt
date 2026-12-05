package live.brainadz.loopcue

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ScheduleTest {
    private val tz = "Asia/Kolkata"
    private fun at(iso: String) = Schedule.parseIso(iso)!!
    private fun item(id: String) = Item(id, "image", 10000, id)

    private val now = Entry(1, "All-day menu", "now", createdAt = at("2026-12-01T00:00:00.000Z"), items = listOf(item("a")))
    private val breakfast = Entry(2, "Breakfast", "schedule", recurrence = Recurrence(listOf(0, 1, 2, 3, 4, 5, 6), "07:00", "11:00"), items = listOf(item("b")))
    private val fallback = Entry(0, "Evergreen", "fallback", items = listOf(item("f")))

    @Test
    fun daypartBeatsPlayNow() {
        // 08:00 IST = 02:30 UTC
        val r = Schedule.resolve(listOf(now, breakfast), at("2026-12-05T02:30:00.000Z"), tz, fallback)
        assertEquals("schedule", r.layer)
        assertEquals(2L, r.entry!!.cueId)
        // 12:00 IST: breakfast is over, the play-now menu is back.
        assertEquals("now", Schedule.resolve(listOf(now, breakfast), at("2026-12-05T06:30:00.000Z"), tz, fallback).layer)
    }

    @Test
    fun overrideEndsAndScheduleResumes() {
        val o = Entry(3, "Iced latte ₹180", "override", startsAt = at("2026-12-05T02:00:00.000Z"), expiresAt = at("2026-12-05T03:00:00.000Z"), items = listOf(item("o")))
        assertEquals("override", Schedule.resolve(listOf(now, breakfast, o), at("2026-12-05T02:30:00.000Z"), tz, fallback).layer)
        // After it expires the breakfast daypart valid at that moment applies again.
        assertEquals(2L, Schedule.resolve(listOf(now, breakfast, o), at("2026-12-05T03:00:00.000Z"), tz, fallback).entry!!.cueId)
    }

    @Test
    fun overnightWindowAndFallback() {
        val late = Recurrence(listOf(5), "22:00", "02:00") // Friday night
        // Saturday 01:00 IST belongs to Friday's window.
        assertTrue(Schedule.inRecurrence(late, at("2026-12-04T19:30:00.000Z"), tz))
        assertFalse(Schedule.inRecurrence(late, at("2026-12-05T21:00:00.000Z"), tz))
        assertEquals("fallback", Schedule.resolve(emptyList(), at("2026-12-05T02:30:00.000Z"), tz, fallback).layer)
        assertNull(Schedule.resolve(emptyList(), 0, tz, null).entry)
    }

    @Test
    fun sponsorsTakeTheirShare() {
        val sp = Entry(9, "Sponsor", "now", kind = "sponsor", sponsorId = 4, sharePercent = 25, items = listOf(item("s")))
        val r = Schedule.resolve(listOf(now, sp), at("2026-12-05T06:30:00.000Z"), tz, fallback)
        val st = LoopState()
        val shown = (1..40).map { Schedule.nextItem(r, st).item!!.assetId }
        val share = shown.count { it == "s" } / 40.0
        assertTrue("sponsor share was $share", share in 0.2..0.3)
    }

    @Test
    fun parsesServerManifest() {
        val m = PlayerManifest.parse(
            """{"version":"abc","screen":{"name":"CP Counter","code":"CPM101","timezone":"Asia/Kolkata","width":1920,"height":1080},"pollSeconds":20,
            "entries":[{"cueId":7,"title":"Lunch","mode":"schedule","kind":"content","priority":0,"startsAt":"2026-12-01T00:00:00.000Z","expiresAt":null,
            "recurrence":{"days":[1,2,3],"start":"12:00","end":"15:30"},"createdAt":"2026-12-01T00:00:00.000Z","repeat":true,"sponsorId":null,"sharePercent":0,
            "items":[{"assetId":"r1","type":"image","durationMs":12000,"creative":"Lunch menu"}]}],
            "fallback":null,"assets":[{"id":"r1","type":"image","bytes":75000,"sha256":"00","url":"/api/player/assets/r1"}]}""",
        )
        assertEquals("CPM101", m.screenCode)
        assertEquals(listOf(1, 2, 3), m.entries[0].recurrence!!.days)
        assertNull(m.entries[0].expiresAt)
        assertEquals(75000L, m.totalBytes)
    }
}
