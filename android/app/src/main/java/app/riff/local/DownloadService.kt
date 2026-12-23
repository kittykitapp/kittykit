package app.riff.local

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.widget.Toast
import org.json.JSONObject
import java.util.concurrent.CancellationException
import kotlin.concurrent.thread

class DownloadService : Service() {
    private class Job(val source: String, val format: String) {
        @Volatile var cancelled = false
        @Volatile var engine: MediaEngine? = null
    }

    // The activity and service share the main thread. Only the worker touches
    // the engine during conversion, apart from cancellation.
    companion object {
        private const val CHANNEL = "downloads"
        private const val NOTIFICATION = 1
        private const val START_ERROR = "Open KittyKat and try again to start the download."
        private var active: Job? = null
        private var saved: MediaEngine.Saved? = null
        var listener: ((JSONObject) -> Unit)? = null
        var snapshot: JSONObject? = null
            private set

        private fun publish(state: JSONObject) {
            snapshot = state
            listener?.invoke(state)
        }

        private fun progress(job: Job, percent: Int, label: String) =
            JSONObject().put("type", "progress").put("format", job.format)
                .put("percent", percent).put("label", label)

        private fun failure(message: String) =
            JSONObject().put("type", "error").put("message", message)

        fun start(context: Context, source: String, format: String) {
            if (active != null) {
                snapshot?.let { listener?.invoke(it) }
                return
            }
            val job = Job(source, format)
            active = job
            saved = null
            val intent = Intent(context, DownloadService::class.java)
            // Keep the read grant alive even if the sharing activity closes.
            if (source.startsWith("content://")) {
                intent.data = Uri.parse(source)
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            try {
                checkNotNull(context.startForegroundService(intent))
            } catch (_: RuntimeException) {
                active = null
                publish(failure(START_ERROR))
                return
            }
            publish(progress(job, -1, "Preparing download"))
        }

        fun cancel() {
            val job = active ?: return
            if (job.cancelled) return
            job.cancelled = true
            publish(progress(job, -1, "Cancelling"))
            job.engine?.cancel()
        }

        fun clear() {
            if (active != null) return
            snapshot = null
            saved = null
        }

        fun open(context: Context) {
            val file = saved ?: return
            val mime = if (snapshot?.optString("format") == "mp3") "audio/mpeg" else "video/mp4"
            val view = Intent(Intent.ACTION_VIEW).setDataAndType(Uri.parse(file.uri), mime)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            try {
                context.startActivity(view)
            } catch (_: RuntimeException) {
                Toast.makeText(context, "Open the file in Downloads.", Toast.LENGTH_LONG).show()
            }
        }
    }

    private val main = Handler(Looper.getMainLooper())
    private val notifications by lazy { checkNotNull(getSystemService(NotificationManager::class.java)) }
    private lateinit var notification: Notification.Builder
    private var lastUpdate = 0L
    private var running: Job? = null

    override fun onBind(intent: Intent?) = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val job = active
        if (job == null) {
            stopSelf(startId)
            return START_NOT_STICKY
        }
        if (running != null) return START_NOT_STICKY
        running = job
        try {
            notifications.createNotificationChannel(
                NotificationChannel(CHANNEL, "Downloads", NotificationManager.IMPORTANCE_LOW)
            )
            val reopen = Intent(this, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            notification = Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle("Saving ${job.format.uppercase()} in KittyKat")
                .setContentText("Preparing download")
                .setContentIntent(PendingIntent.getActivity(this, 0, reopen, PendingIntent.FLAG_IMMUTABLE))
                .setOngoing(true).setOnlyAlertOnce(true).setProgress(100, 0, true)
            startForeground(NOTIFICATION, notification.build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        } catch (_: RuntimeException) {
            finish(job, failure(START_ERROR))
            return START_NOT_STICKY
        }
        thread(name = "RiffDownload") { download(job) }
        return START_NOT_STICKY
    }

    private fun download(job: Job) {
        val state = try {
            if (job.cancelled) throw CancellationException()
            Extractor.prepare(applicationContext)
            val engine = MediaEngine(applicationContext)
            job.engine = engine
            if (job.cancelled) throw CancellationException()
            val file = engine.run(job.source, job.format) { percent, label ->
                main.post { update(job, percent, label) }
            }
            val success = JSONObject().put("type", "success").put("format", job.format)
                .put("name", file.name).put("size", file.size)
            main.post { finish(job, success, file) }
            return
        } catch (_: CancellationException) {
            JSONObject().put("type", "cancelled")
        } catch (e: Exception) {
            when {
                job.cancelled -> JSONObject().put("type", "cancelled")
                job.engine == null -> failure("Couldn’t prepare KittyKat. Check your storage and try again.")
                else -> failure(e.message ?: "Couldn’t save this file. Try again.")
            }
        }
        main.post { finish(job, state) }
    }

    private fun update(job: Job, percent: Int, label: String) {
        if (running !== job || job.cancelled) return
        publish(progress(job, percent, label))
        val now = SystemClock.elapsedRealtime()
        if (now - lastUpdate < 500) return
        lastUpdate = now
        if (notifications.areNotificationsEnabled()) {
            notification.setContentText(label).setProgress(100, percent.coerceIn(0, 100), percent < 0)
            notifications.notify(NOTIFICATION, notification.build())
        }
    }

    private fun finish(job: Job, state: JSONObject, file: MediaEngine.Saved? = null) {
        if (running !== job) return
        running = null
        active = null
        saved = file
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
        publish(state)
    }

    override fun onTimeout(startId: Int, fgsType: Int) {
        cancel()
        running?.let { finish(it, failure("Android stopped this long download. Try a shorter clip.")) }
            ?: stopSelf()
    }

    override fun onDestroy() {
        running?.let {
            cancel()
            finish(it, JSONObject().put("type", "cancelled"))
        }
        super.onDestroy()
    }
}
