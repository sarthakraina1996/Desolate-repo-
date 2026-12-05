package live.brainadz.loopcue

// Player API client (see loopcue/server/routes/player.js). Plain HttpURLConnection: no
// networking library, to keep memory low on 512 MB devices.

import java.io.File
import java.io.FileOutputStream
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import org.json.JSONObject

class ApiException(val status: Int, message: String) : Exception(message)

class Api(private val base: String, var token: String?) {
    private fun open(path: String, method: String = "GET"): HttpURLConnection {
        val c = URL(base + "/api/player" + path).openConnection() as HttpURLConnection
        c.requestMethod = method
        c.connectTimeout = 15000
        c.readTimeout = 30000
        token?.let { c.setRequestProperty("Authorization", "Bearer $it") }
        return c
    }

    fun json(path: String, method: String = "GET", body: JSONObject? = null): Pair<Int, String> {
        val c = open(path, method)
        try {
            if (body != null) {
                c.doOutput = true
                c.setRequestProperty("Content-Type", "application/json")
                c.outputStream.use { it.write(body.toString().toByteArray()) }
            }
            val code = c.responseCode
            val text = (if (code < 400) c.inputStream else c.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
            if (code == 401) throw ApiException(401, "Unknown player")
            return Pair(code, text)
        } finally {
            c.disconnect()
        }
    }

    fun upload(path: String, bytes: ByteArray, type: String, headers: Map<String, String> = emptyMap()) {
        val c = open(path, "POST")
        try {
            c.doOutput = true
            c.setRequestProperty("Content-Type", type)
            headers.forEach { (k, v) -> c.setRequestProperty(k, v) }
            c.outputStream.use { it.write(bytes) }
            c.responseCode
        } finally {
            c.disconnect()
        }
    }

    /**
     * Downloads one asset into [part], resuming from its current length with a Range request,
     * then checks the SHA-256 and atomically renames it to [dest]. A bad checksum deletes the
     * partial file so the next attempt starts clean.
     */
    fun download(asset: Asset, part: File, dest: File, onProgress: (Long) -> Unit) {
        var have = if (part.exists()) part.length() else 0L
        if (have >= asset.bytes) {
            part.delete()
            have = 0
        }
        val c = open("/assets/" + asset.id)
        if (have > 0) c.setRequestProperty("Range", "bytes=$have-")
        try {
            val code = c.responseCode
            if (code == 200 && have > 0) {
                // Server ignored the range: start over.
                part.delete()
                have = 0
            } else if (code != 200 && code != 206) throw ApiException(code, "HTTP $code")
            val expected = c.getHeaderField("X-Content-SHA256") ?: asset.sha256
            FileOutputStream(part, have > 0).use { out ->
                c.inputStream.use { input ->
                    val buf = ByteArray(64 * 1024)
                    var done = have
                    while (true) {
                        val n = input.read(buf)
                        if (n < 0) break
                        out.write(buf, 0, n)
                        done += n
                        onProgress(done)
                    }
                }
            }
            if (sha256(part) != expected) {
                part.delete()
                throw ApiException(0, "checksum mismatch")
            }
            if (!part.renameTo(dest)) throw ApiException(0, "could not save file")
        } finally {
            c.disconnect()
        }
    }

    companion object {
        fun sha256(f: File): String {
            val md = MessageDigest.getInstance("SHA-256")
            RandomAccessFile(f, "r").use { raf ->
                val buf = ByteArray(64 * 1024)
                while (true) {
                    val n = raf.read(buf)
                    if (n < 0) break
                    md.update(buf, 0, n)
                }
            }
            return md.digest().joinToString("") { "%02x".format(it) }
        }
    }
}
