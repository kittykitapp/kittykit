package app.riff.local

import android.content.Context
import android.util.AtomicFile
import com.yausername.youtubedl_android.YoutubeDL
import java.io.File

object Extractor {
    private var prepared = false

    // The library otherwise reuses the previous install's script indefinitely.
    // Stage the verified bundled version once per process, before YoutubeDL.init.
    @Synchronized
    fun prepare(context: Context) {
        if (prepared) return
        val base = File(context.noBackupFilesDir, YoutubeDL.baseName)
        val directory = File(base, YoutubeDL.ytdlpDirName)
        directory.mkdirs()
        val binary = AtomicFile(File(directory, YoutubeDL.ytdlpBin))
        val stream = binary.startWrite()
        try {
            context.resources.openRawResource(R.raw.ytdlp).use { it.copyTo(stream) }
            binary.finishWrite(stream)
            prepared = true
        } catch (failure: Exception) {
            binary.failWrite(stream)
            throw failure
        }
    }
}
