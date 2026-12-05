package live.brainadz.loopcue

// What this device can actually do, measured at start-up and sent at registration, so the
// server prepares content the player can decode (the "Lite" tier on 512 MB / 2 GB boxes).

import android.app.ActivityManager
import android.content.Context
import android.media.MediaCodecList
import android.os.Build
import android.os.StatFs
import android.util.DisplayMetrics
import android.view.WindowManager
import java.util.UUID
import org.json.JSONObject

object Device {
    fun hardwareId(ctx: Context): String {
        val p = ctx.getSharedPreferences("loopcue", Context.MODE_PRIVATE)
        return p.getString("hwid", null) ?: UUID.randomUUID().toString().also { p.edit().putString("hwid", it).apply() }
    }

    private fun maxDecode(mime: String): Int {
        var best = 0
        @Suppress("DEPRECATION")
        for (i in 0 until MediaCodecList.getCodecCount()) {
            @Suppress("DEPRECATION")
            val info = MediaCodecList.getCodecInfoAt(i)
            if (info.isEncoder || mime !in info.supportedTypes) continue
            if (Build.VERSION.SDK_INT >= 21) {
                val v = info.getCapabilitiesForType(mime).videoCapabilities ?: continue
                best = maxOf(best, v.supportedHeights.upper)
            } else best = maxOf(best, 720)
        }
        return best
    }

    fun storageFreeMb(ctx: Context): Long = StatFs(ctx.filesDir.path).let { it.availableBlocksLong * it.blockSizeLong / 1048576 }

    fun describe(ctx: Context, appStorageMb: Long): JSONObject {
        val am = ctx.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        val mem = ActivityManager.MemoryInfo().also { am.getMemoryInfo(it) }
        val dm = DisplayMetrics()
        @Suppress("DEPRECATION")
        (ctx.getSystemService(Context.WINDOW_SERVICE) as WindowManager).defaultDisplay.getRealMetrics(dm)
        val st = StatFs(ctx.filesDir.path)
        val h264 = maxDecode("video/avc")
        val ramMb = mem.totalMem / 1048576
        return JSONObject()
            .put("playerKind", "android")
            .put("model", "${Build.MANUFACTURER} ${Build.MODEL}")
            .put("os", "Android ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})")
            .put("appVersion", BuildConfig.VERSION_NAME)
            .put("hardwareId", hardwareId(ctx))
            .put("resolution", JSONObject().put("w", dm.widthPixels).put("h", dm.heightPixels))
            .put("ramMb", ramMb)
            .put("storageTotalMb", st.blockCountLong * st.blockSizeLong / 1048576)
            .put("storageFreeMb", storageFreeMb(ctx))
            .put("appStorageMb", appStorageMb)
            .put(
                "capabilities",
                JSONObject()
                    .put("video720", h264 >= 720)
                    .put("video1080", h264 >= 1080 && ramMb >= 1500)
                    .put("video4k", h264 >= 2160 && ramMb >= 3000)
                    // One video at a time on Lite hardware; zones use still images.
                    .put("maxVideoStreams", if (ramMb < 1500) 1 else 2)
                    .put("multiZone", true)
                    .put("capture", true)
                    .put("remoteRestart", true),
            )
    }
}
