package live.brainadz.loopcue

// LoopCue Android Lite player. One full-screen activity that:
//   - registers with measured capabilities and shows an expiring pairing code + QR
//   - polls the manifest, downloads files (resumable, SHA-256 checked) and switches to a new
//     version atomically once every file is saved
//   - plays offline from the saved manifest, evaluating the schedule on the device
//   - reports delivery states, proof of play and storage, and runs remote commands
// The UI is built in code (no layouts or support libraries) to stay small on 512 MB boxes.

import android.app.Activity
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Typeface
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.VideoView
import com.google.zxing.BarcodeFormat
import com.google.zxing.qrcode.QRCodeWriter
import java.io.ByteArrayOutputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.Executors
import org.json.JSONArray
import org.json.JSONObject

class PlayerActivity : Activity() {
    private val server = BuildConfig.SERVER.trimEnd('/')
    private lateinit var store: Store
    private lateinit var api: Api
    private val ui = Handler(Looper.getMainLooper())
    private val worker = Executors.newSingleThreadExecutor()
    private val reporter = Executors.newSingleThreadExecutor()

    @Volatile private var active: PlayerManifest? = null
    @Volatile private var clockOffset = 0L
    @Volatile private var running = true
    private val cueStates = HashMap<Long, String>()
    private val failures = HashMap<String, Int>()

    // Views
    private lateinit var root: FrameLayout
    private val images = arrayOfNulls<ImageView>(2)
    private var front = 0
    private lateinit var video: VideoView
    private lateinit var pairing: LinearLayout
    private lateinit var pairCode: TextView
    private lateinit var pairQr: ImageView
    private lateinit var idle: TextView
    private lateinit var identify: LinearLayout
    private lateinit var status: TextView

    // Playback
    private val loop = LoopState()
    private var current: Item? = null
    private var currentSponsor = false
    private var currentStart = 0L
    private val nextRunnable = Runnable { showNext() }

    private fun now() = System.currentTimeMillis() + clockOffset

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON or WindowManager.LayoutParams.FLAG_FULLSCREEN)
        store = Store(this)
        api = Api(server, store.token)
        buildUi()
        active = store.loadActive()
        if (active != null) startPlayback()
        worker.execute { mainLoop() }
        reporter.execute { reportLoop() }
        ui.postDelayed(watchdog, 5000)
    }

    override fun onResume() {
        super.onResume()
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
    }

    override fun onDestroy() {
        running = false
        finishCurrent()
        worker.shutdownNow()
        reporter.shutdownNow()
        super.onDestroy()
    }

    // ---------- UI ----------
    private fun text(size: Float, color: Int, bold: Boolean = false) = TextView(this).apply {
        textSize = size
        setTextColor(color)
        gravity = Gravity.CENTER
        if (bold) typeface = Typeface.DEFAULT_BOLD
    }

    private fun buildUi() {
        val navy = Color.parseColor("#14214D")
        root = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
        for (i in 0..1) images[i] = ImageView(this).apply {
            scaleType = ImageView.ScaleType.FIT_CENTER
            alpha = 0f
            root.addView(this, FrameLayout.LayoutParams(-1, -1))
        }
        video = VideoView(this).apply { visibility = View.GONE }
        root.addView(video, FrameLayout.LayoutParams(-1, -1, Gravity.CENTER))

        pairing = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.WHITE)
            visibility = View.GONE
            addView(text(26f, Color.parseColor("#233E85"), true).apply { text = "BrainADZ Live · LoopCue" })
            addView(text(16f, Color.parseColor("#5B6B8F")).apply { text = "Pair this screen" })
        }
        val row = LinearLayout(this).apply { gravity = Gravity.CENTER; setPadding(0, 32, 0, 0) }
        pairQr = ImageView(this)
        row.addView(pairQr, LinearLayout.LayoutParams(320, 320))
        val col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(48, 0, 0, 0) }
        pairCode = text(72f, navy, true).apply { letterSpacing = 0.15f }
        col.addView(pairCode)
        col.addView(text(16f, Color.parseColor("#33415F")).apply { text = "1. Open LoopCue on your phone → Screens → Pair\n2. Scan the QR code, or type the code" })
        row.addView(col)
        pairing.addView(row)
        root.addView(pairing, FrameLayout.LayoutParams(-1, -1))

        idle = text(22f, navy, true).apply { setBackgroundColor(Color.WHITE); visibility = View.GONE }
        root.addView(idle, FrameLayout.LayoutParams(-1, -1))

        identify = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#EB14214D"))
            visibility = View.GONE
        }
        root.addView(identify, FrameLayout.LayoutParams(-1, -1))

        status = text(11f, Color.WHITE).apply {
            setBackgroundColor(Color.parseColor("#8C000000"))
            setPadding(16, 6, 16, 6)
            text = "Offline · playing saved content"
            visibility = View.GONE
        }
        root.addView(status, FrameLayout.LayoutParams(-2, -2, Gravity.BOTTOM or Gravity.END).apply { setMargins(0, 0, 16, 16) })
        setContentView(root)
    }

    private fun qr(text: String, size: Int = 512): Bitmap {
        val m = QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, size, size)
        val px = IntArray(size * size) { if (m[it % size, it / size]) Color.BLACK else Color.WHITE }
        return Bitmap.createBitmap(px, size, size, Bitmap.Config.RGB_565)
    }

    private fun setOnline(v: Boolean) = ui.post { status.visibility = if (!v && active != null) View.VISIBLE else View.GONE }

    // ---------- network loop ----------
    private fun mainLoop() {
        while (running) {
            try {
                if (api.token == null) register()
                if (!checkPairing()) {
                    Thread.sleep(3000)
                    continue
                }
                val wait = syncOnce()
                setOnline(true)
                Thread.sleep(maxOf(5, wait) * 1000L)
            } catch (e: ApiException) {
                if (e.status == 401) {
                    store.token = null
                    api.token = null
                }
                Thread.sleep(10000)
            } catch (e: InterruptedException) {
                return
            } catch (e: Exception) {
                setOnline(false)
                Thread.sleep(15000)
            }
        }
    }

    private fun register() {
        val (code, body) = api.json("/register", "POST", Device.describe(this, store.usedMb()))
        if (code != 200) throw ApiException(code, "register failed")
        api.token = JSONObject(body).getString("token")
        store.token = api.token
    }

    private var shownCode: String? = null
    private fun checkPairing(): Boolean {
        if (active != null) return true
        val (_, body) = api.json("/pairing")
        val j = JSONObject(body)
        if (j.optBoolean("paired")) {
            ui.post { pairing.visibility = View.GONE }
            return true
        }
        val code = j.getString("code")
        if (code != shownCode) {
            shownCode = code
            val bmp = qr(j.optString("url", "$server/pair?code=$code"))
            ui.post {
                pairCode.text = code
                pairQr.setImageBitmap(bmp)
                pairing.visibility = View.VISIBLE
            }
        }
        return false
    }

    private fun syncOnce(): Int {
        val have = active?.version ?: ""
        val (code, body) = api.json("/manifest?have=$have")
        if (code == 409) {
            // Unpaired in the studio: forget saved content and show a pairing code again.
            store.clearActive()
            active = null
            shownCode = null
            ui.post { stopPlayback() }
            return 1
        }
        if (code != 200) throw ApiException(code, "manifest $code")
        val j = JSONObject(body)
        Schedule.parseIso(j.optString("serverTime"))?.let { clockOffset = it - System.currentTimeMillis() }
        val command = if (j.isNull("command")) null else j.optString("command", null)
        if (j.optBoolean("unchanged")) {
            command?.let { runCommand(it, active) }
            return j.optInt("pollSeconds", 20)
        }
        val m = PlayerManifest.parse(body)
        command?.let { runCommand(it, m) }
        if (m.version != active?.version) download(m)
        return m.pollSeconds
    }

    private fun download(m: PlayerManifest) {
        val missing = m.assets.filter { !store.has(it) }
        val total = missing.sumOf { it.bytes }
        val newCues = m.entries.map { it.cueId }.filter { cueStates[it] != "saved" && cueStates[it] != "playing" }
        if (active == null) ui.post { showIdle("Getting content ready… ${mb(total)}") }
        if (missing.isNotEmpty()) sendCueStates(newCues.map { JSONObject().put("cueId", it).put("state", "downloading").put("bytesTotal", total).put("bytesDone", 0) })
        var done = 0L
        var lastReport = 0L
        for (a in missing) {
            try {
                api.download(a, store.part(a.id), store.asset(a.id)) { n ->
                    if (System.currentTimeMillis() - lastReport > 5000) {
                        lastReport = System.currentTimeMillis()
                        val pct = if (total > 0) (done + n) * 100 / total else 100
                        sendCueStates(newCues.map { JSONObject().put("cueId", it).put("state", "downloading").put("detail", "Downloading $pct%").put("bytesTotal", total).put("bytesDone", done + n) })
                    }
                }
                done += a.bytes
                failures.remove(a.id)
            } catch (e: Exception) {
                val n = (failures[a.id] ?: 0) + 1
                failures[a.id] = n
                if (n >= 3 || e.message == "checksum mismatch") {
                    val cues = m.entries.filter { en -> en.items.any { it.assetId == a.id } }.map { it.cueId }
                    sendCueStates(cues.map { JSONObject().put("cueId", it).put("state", "failed").put("detail", if (e.message == "checksum mismatch") "A file failed its integrity check; retrying" else "Download keeps failing: ${e.message}") })
                }
                throw e // retried on the next sync; the .part file is kept for resuming
            }
        }
        // Every file is saved: switch versions in one step.
        store.activate(m)
        active = m
        store.collectGarbage(m)
        sendCueStates(m.entries.map { it.cueId }.filter { cueStates[it] != "playing" }.map { JSONObject().put("cueId", it).put("state", "saved") })
        ui.post {
            loop.entryKey = null
            idle.visibility = View.GONE
            startPlayback()
        }
    }

    private fun mb(b: Long) = if (b > 1048576) String.format(Locale.US, "%.1f MB", b / 1048576.0) else "${maxOf(1, b / 1024)} KB"

    // ---------- reports ----------
    private fun sendCueStates(list: List<JSONObject>) {
        if (list.isEmpty()) return
        list.forEach { cueStates[it.getLong("cueId")] = it.getString("state") }
        try {
            api.json("/report", "POST", JSONObject().put("cues", JSONArray(list)))
        } catch (_: Exception) {
            setOnline(false)
        }
    }

    private fun reportLoop() {
        while (running) {
            try {
                Thread.sleep(30000)
                if (api.token == null) continue
                val playback = store.pendingPlayback()
                val cur = current
                val body = JSONObject()
                    .put("activeVersion", active?.version)
                    .put("cacheReady", active != null)
                    .put("cacheNote", if (active == null) "Nothing saved yet" else JSONObject.NULL)
                    .put("cachedAssets", JSONArray(store.assets.list()?.toList() ?: emptyList<String>()))
                    .put("storageFreeMb", Device.storageFreeMb(this))
                    .put("appStorageMb", store.usedMb())
                    .put("playback", playback)
                if (cur != null) body.put("lastPlayback", JSONObject().put("creative", cur.creative).put("cueId", cur.cueId).put("at", iso(currentStart)))
                val (code, _) = api.json("/report", "POST", body)
                if (code == 200) {
                    store.ackPlayback((0 until playback.length()).map { playback.getJSONObject(it).getString("key") }.toSet())
                    setOnline(true)
                }
            } catch (e: InterruptedException) {
                return
            } catch (_: Exception) {
                setOnline(false)
            }
        }
    }

    private fun iso(ms: Long) = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply { timeZone = TimeZone.getTimeZone("UTC") }.format(Date(ms))

    // ---------- playback (main thread) ----------
    private fun startPlayback() {
        ui.removeCallbacks(nextRunnable)
        showNext()
    }

    private fun stopPlayback() {
        ui.removeCallbacks(nextRunnable)
        current = null
        video.stopPlayback()
        video.visibility = View.GONE
        images.forEach { it?.alpha = 0f; it?.setImageDrawable(null) }
    }

    // Switch promptly when an override starts or ends, or a daypart begins, even offline.
    private val watchdog = object : Runnable {
        override fun run() {
            val m = active
            if (m != null && current != null && !currentSponsor) {
                val r = Schedule.resolve(m.entries, now(), m.timezone, m.fallback)
                val key = if (r.entry != null) "${r.entry.cueId}:" else "none"
                if (key != loop.entryKey) startPlayback()
            }
            ui.postDelayed(this, 5000)
        }
    }

    private fun showIdle(msg: String) {
        idle.text = msg
        idle.visibility = View.VISIBLE
    }

    private fun showNext() {
        val m = active ?: return
        finishCurrent()
        val r = Schedule.resolve(m.entries, now(), m.timezone, m.fallback)
        val n = Schedule.nextItem(r, loop)
        val item = n.item
        if (item == null) {
            showIdle(m.screenName)
            ui.postDelayed(nextRunnable, 10000)
            return
        }
        idle.visibility = View.GONE
        val file = store.asset(item.assetId)
        if (!file.exists()) {
            // A file went missing: force a fresh download on the next sync.
            active = m.copy(version = "repair")
            ui.postDelayed(nextRunnable, 2000)
            return
        }
        if (item.type == "video") {
            video.visibility = View.VISIBLE
            video.setVideoPath(file.path)
            video.setOnPreparedListener { it.setVolume(0f, 0f) }
            video.setOnCompletionListener { showNext() }
            video.setOnErrorListener { _, _, _ -> showNext(); true }
            video.start()
            images.forEach { it?.animate()?.alpha(0f)?.setDuration(300) }
        } else {
            val bmp = decode(file.path, m.width, m.height)
            val back = images[1 - front]!!
            val old = images[front]!!
            back.setImageBitmap(bmp)
            back.animate().alpha(1f).setDuration(600).start()
            old.animate().alpha(0f).setDuration(600).withEndAction { old.setImageDrawable(null) }.start()
            front = 1 - front
            if (video.visibility == View.VISIBLE) {
                video.stopPlayback()
                video.visibility = View.GONE
            }
        }
        current = item
        currentSponsor = n.sponsor
        currentStart = now()
        if (item.cueId > 0 && cueStates[item.cueId] != "playing") {
            val id = item.cueId
            worker.execute { sendCueStates(listOf(JSONObject().put("cueId", id).put("state", "playing"))) }
        }
        if (item.type != "video") ui.postDelayed(nextRunnable, item.durationMs)
        else ui.postDelayed(nextRunnable, item.durationMs + 2000) // safety if completion never fires
    }

    // Decode at screen size in RGB_565: a 1080p frame takes ~4 MB instead of ~8 MB.
    private fun decode(path: String, w: Int, h: Int): Bitmap? {
        val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(path, o)
        var s = 1
        while (o.outWidth / (s * 2) >= w && o.outHeight / (s * 2) >= h) s *= 2
        return BitmapFactory.decodeFile(path, BitmapFactory.Options().apply { inSampleSize = s; inPreferredConfig = Bitmap.Config.RGB_565 })
    }

    /** One proof-of-play event per finished showing. */
    private fun finishCurrent() {
        val it = current ?: return
        val dur = now() - currentStart
        if (dur > 500) {
            store.queuePlayback(
                JSONObject()
                    .put("key", "$currentStart-${it.assetId}")
                    .put("cueId", if (it.cueId > 0) it.cueId else JSONObject.NULL)
                    .put("sponsorId", it.sponsorId ?: JSONObject.NULL)
                    .put("creative", it.creative)
                    .put("startedAt", iso(currentStart))
                    .put("durationMs", dur),
            )
        }
        current = null
    }

    // ---------- remote commands ----------
    private fun runCommand(cmd: String, m: PlayerManifest?) {
        when (cmd) {
            "identify" -> {
                val name = m?.screenName ?: ""
                val code = m?.screenCode ?: ""
                val bmp = qr("$server/s/$code", 400)
                ui.post {
                    identify.removeAllViews()
                    identify.addView(text(40f, Color.WHITE, true).apply { text = name })
                    identify.addView(text(52f, Color.WHITE, true).apply { text = code; letterSpacing = 0.15f })
                    identify.addView(ImageView(this).apply { setImageBitmap(bmp) }, LinearLayout.LayoutParams(300, 300))
                    identify.addView(text(16f, Color.WHITE).apply { text = "Scan with the LoopCue phone app to publish to this screen" })
                    identify.visibility = View.VISIBLE
                    ui.postDelayed({ identify.visibility = View.GONE }, 30000)
                }
            }
            "restart" -> ui.post {
                startActivity(Intent(this, PlayerActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))
                Runtime.getRuntime().exit(0)
            }
            "resync" -> {
                // Re-verify every saved file; anything damaged is downloaded again.
                m?.assets?.forEach { a -> val f = store.asset(a.id); if (f.exists() && Api.sha256(f) != a.sha256) f.delete() }
                active = active?.copy(version = "resync")
            }
            "capture" -> ui.post { capture() }
        }
    }

    // Draws the current picture (images; video surfaces show as the last still) to a JPEG.
    private fun capture() {
        val w = root.width.coerceAtLeast(1)
        val h = root.height.coerceAtLeast(1)
        val scale = minOf(1f, 1280f / maxOf(w, h))
        val bmp = Bitmap.createBitmap((w * scale).toInt(), (h * scale).toInt(), Bitmap.Config.RGB_565)
        val c = Canvas(bmp)
        c.scale(scale, scale)
        root.draw(c)
        val out = ByteArrayOutputStream()
        bmp.compress(Bitmap.CompressFormat.JPEG, 82, out)
        bmp.recycle()
        val bytes = out.toByteArray()
        val at = iso(now())
        worker.execute { runCatching { api.upload("/capture", bytes, "image/jpeg", mapOf("X-Captured-At" to at)) } }
    }
}
