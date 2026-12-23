package app.riff.local

import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.Environment
import android.provider.MediaStore
import android.provider.OpenableColumns
import com.yausername.ffmpeg.FFmpeg
import com.yausername.youtubedl_android.YoutubeDL
import com.yausername.youtubedl_android.YoutubeDLException
import com.yausername.youtubedl_android.YoutubeDLRequest
import okhttp3.Call
import okhttp3.Dns
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.io.BufferedReader
import java.io.File
import java.io.InputStream
import java.io.OutputStream
import java.net.InetAddress
import java.net.Proxy
import java.net.UnknownHostException
import java.util.UUID
import java.util.concurrent.CancellationException

/** One worker per export. The caller grants access to a picked/shared content URI. */
class MediaEngine(context: Context) {
    data class Saved(val name: String, val uri: String, val size: Long)
    private data class Media(val file: File, val title: String)
    private class Problem(message: String) : Exception(message)

    private val app = context.applicationContext
    private val resolver = app.contentResolver
    private val work = File(app.cacheDir, "riff-${UUID.randomUUID()}")
    private lateinit var report: (Int, String) -> Unit
    @Volatile private var cancelled = false
    @Volatile private var request: Call? = null
    @Volatile private var process: Process? = null
    @Volatile private var downloader: Thread? = null

    fun cancel() {
        cancelled = true
        request?.cancel()
        process?.destroyForcibly()
        // YoutubeDL.execute catches InterruptedException and destroys its subprocess.
        downloader?.interrupt()
    }

    private fun checkActive() {
        if (cancelled || Thread.currentThread().isInterrupted) throw CancellationException()
    }

    fun run(source: String, format: String, progress: (Int, String) -> Unit): Saved {
        require(format == "mp3" || format == "mp4") { "Choose MP3 or MP4." }
        report = progress
        try {
            checkActive()
            progress(-1, "Preparing converter")
            if (!work.mkdir()) throw Problem("Free some storage and try again.")
            // Native FFmpeg also links shared libraries from the Python package.
            YoutubeDL.init(app)
            FFmpeg.init(app)
            checkActive()
            val local = source.startsWith("content://")
            val media = if (local) {
                readLocal(Uri.parse(source))
            } else {
                fetch(source.toHttpUrlOrNull() ?: throw Problem("Enter an HTTPS video link."), format)
            }
            checkActive()
            val output = convert(media.file, format, if (local) 0 else 30)
            media.file.delete()
            checkActive()
            return publish(output, media.title)
        } catch (e: Exception) {
            checkActive()
            when {
                e is Problem || e is CancellationException -> throw e
                e is InterruptedException -> throw CancellationException()
                e is SecurityException -> throw Problem("Access expired. Share or select the file again.")
                e.message?.contains("ENOSPC") == true -> throw Problem("Free some storage and try again.")
                else -> throw Problem("Couldn’t process this media. Check your storage and try another file.")
            }
        } finally {
            work.deleteRecursively()
        }
    }

    private fun displayName(uri: Uri): String? = runCatching {
        resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
            ?.use { if (it.moveToFirst()) it.getString(0) else null }
    }.getOrNull()

    private fun readLocal(uri: Uri): Media {
        report(-1, "Opening file")
        val file = File(work, "source")
        val input = resolver.openInputStream(uri) ?: throw Problem("Select the file again.")
        input.use { file.outputStream().use { out -> copy(input, out) } }
        return Media(file, displayName(uri)?.substringBeforeLast('.') ?: "KittyKat")
    }

    private fun copy(input: InputStream, output: OutputStream, total: Long = -1) {
        val buffer = ByteArray(128 * 1024)
        var written = 0L
        var last = -1
        while (true) {
            checkActive()
            val count = input.read(buffer)
            if (count < 0) break
            output.write(buffer, 0, count)
            written += count
            if (total > 0) {
                val percent = (written * 30 / total).toInt().coerceIn(0, 30)
                if (percent != last) report(percent, "Downloading media")
                last = percent
            }
        }
        if (written == 0L || (total > 0 && written != total)) throw Problem("The file is empty or incomplete.")
    }

    private fun fetch(start: HttpUrl, format: String): Media {
        report(-1, "Reading link")
        var url = start
        // Inspect each hop, including the short /share/ links generated by Instagram.
        repeat(6) {
            checkActive()
            if (!url.isHttps || url.username.isNotEmpty() || url.password.isNotEmpty()) {
                throw Problem("Use a public HTTPS link without credentials.")
            }
            postUrl(url)?.let { return downloadPost(it, format) }
            val call = http.newCall(Request.Builder().url(url).build())
            request = call
            try {
                checkActive()
                call.execute().use { response ->
                    if (response.isRedirect) {
                        url = response.header("Location")?.let { url.resolve(it) }
                            ?: throw Problem("This link is no longer available.")
                        return@repeat
                    }
                    val body = response.body
                    if (!response.isSuccessful || body == null) {
                        throw Problem("The source declined the download. Try a public link or a file.")
                    }
                    val mime = body.contentType()
                    if (mime?.type !in setOf("video", "audio") &&
                        !(mime?.type == "application" && mime.subtype in setOf("octet-stream", "ogg", "mp4"))) {
                        throw Problem("Use a public YouTube or Instagram post, or a direct audio or video link.")
                    }
                    val file = File(work, "source")
                    report(-1, "Downloading media")
                    file.outputStream().use { copy(body.byteStream(), it, body.contentLength()) }
                    return Media(file, url.pathSegments.last().substringBeforeLast('.'))
                }
            } catch (_: java.io.IOException) {
                throw Problem("Couldn’t download the file. Check the link, connection and available storage.")
            } finally {
                request = null
            }
        }
        throw Problem("Too many redirects. Try the original post link.")
    }

    // Only canonical single-post URLs reach the extractor. Strip tracking and playlist parameters.
    private fun postUrl(url: HttpUrl): String? {
        val path = url.pathSegments
        val host = url.host.removePrefix("www.").removePrefix("m.")
        if (host in setOf("instagram.com", "instagr.am")) {
            if (path.first() == "share") return null
            val post = Regex("""/(p|tv|reels?)/([A-Za-z0-9_-]+)/?$""").find(url.encodedPath)
                ?: throw Problem("Share a single Instagram post or Reel.")
            return "https://www.instagram.com${post.value}"
        }
        val id = when (host) {
            "youtu.be" -> path.first()
            "youtube.com", "music.youtube.com", "youtube-nocookie.com" -> when (path.first()) {
                "watch" -> url.queryParameter("v")
                "shorts", "embed", "live", "v" -> path.getOrNull(1)
                else -> null
            }
            else -> return null
        }
        if (id == null || !id.matches(Regex("[A-Za-z0-9_-]{11}"))) {
            throw Problem("Share a single YouTube video or Short.")
        }
        return "https://www.youtube.com/watch?v=$id"
    }

    private fun downloadPost(url: String, format: String): Media {
        val name = File(work, "title.txt")
        val selector = if (format == "mp3") "ba/b" else "bv[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/bv+ba/b/bv"
        val options = YoutubeDLRequest(url)
            .addOption("--ignore-config")
            .addOption("--no-plugin-dirs")
            .addOption("--no-remote-components")
            .addOption("--no-playlist")
            .addOption("--playlist-items", "1")
            .addOption("--match-filters", "!is_live")
            .addOption("--socket-timeout", 20)
            .addOption("--retries", 2)
            .addOption("--fragment-retries", 2)
            .addOption("--abort-on-unavailable-fragments")
            .addOption("--format", selector)
            .addOption("--format-sort", "res:1080,vcodec:h264,acodec:m4a")
            .addOption("--output", File(work, "source.%(ext)s").path)
            .addOption("--newline")
            .addOption("--progress-delta", "0.5")
            .addOption("--no-simulate")
            .addCommands(listOf("--print-to-file", "after_move:%(title).100s", name.path))
        report(-1, "Finding media")
        downloader = Thread.currentThread()
        try {
            checkActive()
            // Separate video and audio streams each get their own 0–100% progress.
            var stage = 0
            var last = -1
            YoutubeDL.execute(options, null, false) { percent, _, line ->
                if (cancelled) return@execute
                if (line.startsWith("[download] Destination:")) {
                    stage++
                } else if (line.startsWith("[download]") && percent >= 0) {
                    val offset = if (stage > 1) 15 else 0
                    val overall = offset + (percent * (if (format == "mp3") 0.30 else 0.15)).toInt()
                    if (overall > last) report(overall.coerceAtMost(30), "Downloading media")
                    last = maxOf(last, overall)
                } else if (line.startsWith("[Merger]")) {
                    report(30, "Combining video and audio")
                }
            }
        } catch (e: YoutubeDLException) {
            val message = e.message.orEmpty()
            throw Problem(when {
                "No space left" in message -> "Free some storage and try again."
                "timed out" in message || "resolve" in message -> "Couldn’t reach the source. Check your connection."
                else -> "The source didn’t provide a downloadable video. Try a public post or select a file."
            })
        } finally {
            downloader = null
        }
        val file = work.listFiles()?.singleOrNull { it.name.matches(Regex("""source\.[A-Za-z0-9]+""")) }
        if (file == null || !name.isFile) throw Problem("No video found. Try a recorded public post.")
        return Media(file, name.readText().trim())
    }

    private fun convert(input: File, format: String, start: Int): File {
        report(start, "Reading media")
        val output = File(work, "result.$format")
        // Feed local bytes only. Exclude playlist and network-capable input protocols.
        val source = listOf(
            "-v", "error", "-protocol_whitelist", "file",
            "-format_whitelist", "mov,mp4,matroska,webm,avi,flv,mpeg,mpegts,asf,ogg,mp3,aac,wav,flac,amr,aiff",
            "-i", input.path
        )
        val probe = native("ffprobe", source + listOf(
            "-show_entries", "stream=codec_type,codec_name,pix_fmt:stream_disposition=attached_pic:format=duration",
            "-of", "json"
        )) { JSONObject(it.readText()) }
        val tracks = probe.getJSONArray("streams")
        fun track(type: String): JSONObject? = (0 until tracks.length()).asSequence()
            .map { tracks.getJSONObject(it) }
            .firstOrNull { it.optString("codec_type") == type && it.optJSONObject("disposition")?.optInt("attached_pic") != 1 }

        val audio = track("audio")?.optString("codec_name")
        val encoding = if (format == "mp3") {
            if (audio == null) throw Problem("This file has no audio track. Choose another file.")
            val args = if (audio == "mp3") listOf("-c:a", "copy")
                else listOf("-c:a", "libmp3lame", "-b:a", "192k", "-ac", "2")
            listOf("-map", "0:a:0") + args
        } else {
            val video = track("video") ?: throw Problem("This file has no video track. Choose MP3 for audio.")
            val compatible = video.optString("codec_name") == "h264" && video.optString("pix_fmt") == "yuv420p"
            val videoArgs = if (compatible) listOf("-c:v", "copy") else listOf(
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-pix_fmt", "yuv420p",
                "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2", "-threads", "4"
            )
            val audioArgs = if (audio == "aac") listOf("-c:a", "copy")
                else listOf("-c:a", "aac", "-b:a", "192k", "-ac", "2")
            listOf("-map", "0:V:0", "-map", "0:a:0?", "-movflags", "+faststart") + videoArgs + audioArgs
        }
        val label = "Creating ${format.uppercase()}"
        val durationUs = (probe.optJSONObject("format")?.optDouble("duration") ?: 0.0) * 1_000_000
        var last = if (durationUs > 0) start else -1
        report(last, label)
        val args = listOf("-nostdin", "-nostats", "-progress", "pipe:1") + source + encoding +
            listOf("-map_metadata", "-1", "-abort_on", "empty_output", output.path)
        native("ffmpeg", args) { reader ->
            reader.forEachLine { line ->
                if (durationUs > 0 && line.startsWith("out_time_us=")) {
                    val elapsed = line.substringAfter('=').toLongOrNull() ?: return@forEachLine
                    val percent = start + ((elapsed / durationUs).coerceIn(0.0, 1.0) * (98 - start)).toInt()
                    if (percent > last) report(percent, label)
                    last = maxOf(last, percent)
                }
            }
        }
        if (output.length() == 0L) throw Problem("No media was produced. Try a different video.")
        return output
    }

    private fun <T> native(tool: String, args: List<String>, read: (BufferedReader) -> T): T {
        checkActive()
        val executable = File(app.applicationInfo.nativeLibraryDir, "lib$tool.so")
        val packages = File(app.noBackupFilesDir, "${YoutubeDL.baseName}/packages")
        val command = ProcessBuilder(listOf(executable.path) + args).directory(work)
        command.environment()["LD_LIBRARY_PATH"] = "$packages/python/usr/lib:$packages/ffmpeg/usr/lib"
        command.environment()["TMPDIR"] = work.path
        val errors = File(work, "errors.txt")
        val child = command.redirectError(errors).start()
        process = child
        try {
            checkActive()
            val result = child.inputStream.bufferedReader().use(read)
            if (child.waitFor() != 0) throw Problem("Couldn’t convert this file. Check the file and available storage.")
            return result
        } finally {
            process = null
            if (child.isAlive) child.destroyForcibly()
        }
    }

    private fun publish(output: File, title: String): Saved {
        report(99, "Saving to Downloads")
        val stem = title.replace(Regex("""[\p{C}\\/:*?"<>|]"""), " ").take(64).trim(' ', '.').ifBlank { "KittyKat" }
        val name = "$stem.${output.extension}"
        val values = ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, name)
            put(MediaStore.MediaColumns.MIME_TYPE, if (output.extension == "mp3") "audio/mpeg" else "video/mp4")
            put(MediaStore.MediaColumns.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/Riff")
            put(MediaStore.MediaColumns.IS_PENDING, 1)
        }
        val collection = MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
        val uri = resolver.insert(collection, values) ?: throw Problem("Couldn’t create a file in Downloads.")
        try {
            val destination = resolver.openOutputStream(uri) ?: throw Problem("Couldn’t open the new file.")
            destination.use { output.inputStream().use { input -> copy(input, destination) } }
            checkActive()
            values.clear()
            values.put(MediaStore.MediaColumns.IS_PENDING, 0)
            if (resolver.update(uri, values, null, null) != 1) throw Problem("Couldn’t save to Downloads.")
            return Saved(displayName(uri) ?: name, uri.toString(), output.length())
        } catch (e: Exception) {
            runCatching { resolver.delete(uri, null, null) }
            throw e
        }
    }

    private companion object {
        // Filter the addresses actually used to connect, including on redirects.
        val http = OkHttpClient.Builder().followRedirects(false).proxy(Proxy.NO_PROXY)
            .dns(object : Dns {
                override fun lookup(hostname: String): List<InetAddress> {
                    val addresses = Dns.SYSTEM.lookup(hostname).filterNot {
                        it.isLoopbackAddress || it.isSiteLocalAddress || it.isAnyLocalAddress ||
                            it.isLinkLocalAddress || it.isMulticastAddress ||
                            (it.address.size == 16 && (it.address[0].toInt() and 0xfe) == 0xfc)
                    }
                    if (addresses.isEmpty()) throw UnknownHostException()
                    return addresses
                }
            }).build()
    }
}
