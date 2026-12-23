package app.riff.local

import android.app.Activity
import android.content.ClipboardManager
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import android.view.WindowInsets
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.TextView
import android.widget.FrameLayout
import android.widget.Toast
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject
import kotlin.concurrent.thread

class MainActivity : Activity() {
    private lateinit var web: WebView
    private var bridge: JavaScriptReplyProxy? = null
    private var selection: Uri? = null
    private var pending: JSONObject? = null
    private val send: (JSONObject) -> Unit = {
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            bridge?.postMessage(it.toString())
        }
    }

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val assets = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this)).build()
        web = WebView(this)
        web.setBackgroundColor(0xff210739.toInt())
        // Only packaged code runs in this WebView. Never load user-supplied URLs here.
        web.settings.apply {
            javaScriptEnabled = true
            allowFileAccess = false
            allowContentAccess = false
        }
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse =
                assets.shouldInterceptRequest(request.url)
                    ?: WebResourceResponse("text/plain", "utf-8", 403, "Blocked", emptyMap(), null)
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(web, "RiffNative", setOf(ORIGIN)) {
                    _, message, _, mainFrame, reply ->
                if (mainFrame) {
                    val command = runCatching { JSONObject(message.data ?: "") }.getOrNull()
                    if (command != null) handle(command, reply)
                }
            }
        } else {
            setContentView(TextView(this).apply {
                setText(R.string.update_webview)
                gravity = android.view.Gravity.CENTER
            })
            return
        }
        val root = FrameLayout(this)
        root.addView(web)
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            @Suppress("DEPRECATION")
            window.setDecorFitsSystemWindows(false)
            root.setOnApplyWindowInsetsListener { view, insets ->
                val safe = insets.getInsets(WindowInsets.Type.systemBars() or
                    WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom)
                WindowInsets.CONSUMED
            }
        }
        setContentView(root)
        DownloadService.listener = send
        if (state == null || DownloadService.snapshot == null) receive(intent)
        web.loadUrl("$ORIGIN/assets/index.html")
    }

    override fun onNewIntent(newIntent: Intent) {
        super.onNewIntent(newIntent)
        setIntent(newIntent)
        receive(newIntent)
    }

    private fun receive(input: Intent) {
        if (input.action != Intent.ACTION_SEND && input.action != Intent.ACTION_VIEW) return
        if (DownloadService.snapshot?.optString("type") == "progress") {
            Toast.makeText(this, "Finish the current download, then share again.", Toast.LENGTH_LONG).show()
            return
        }
        DownloadService.clear()
        runCatching {
            if (input.action == Intent.ACTION_VIEW) {
                val uri = requireNotNull(input.data)
                require(uri.scheme == "riff-local" && uri.host == "import")
                sharedText(uri.getQueryParameter("url"), uri.getQueryParameter("format"))
            } else {
                val mime = input.type.orEmpty()
                when {
                    mime.startsWith("text/") -> sharedText(listOfNotNull(
                        input.getCharSequenceExtra(Intent.EXTRA_TEXT),
                        input.getStringExtra(Intent.EXTRA_SUBJECT),
                        input.clipData?.getItemAt(0)?.text
                    ).joinToString(" "))
                    mime.startsWith("audio/") || mime.startsWith("video/") -> {
                        @Suppress("DEPRECATION")
                        val file = input.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)
                            ?: input.clipData?.getItemAt(0)?.uri
                        select(file, mime)
                    }
                    else -> problem("Share a video, audio file or link.")
                }
            }
        }.onFailure { problem("This share couldn’t be read. Try pasting a link.") }
    }

    private fun sharedText(text: String?, format: String? = null) {
        require(!text.isNullOrBlank())
        deliver(JSONObject().put("type", "link").put("text", text.take(16384))
            .put("format", format?.takeIf { it == "mp3" || it == "mp4" }))
    }

    private fun select(uri: Uri?, mime: String) {
        if (uri == null || uri.scheme != "content" || uri.authority.isNullOrBlank()) {
            problem("Choose a file from the system file picker.")
            return
        }
        selection = uri
        thread(name = "RiffFileInfo") {
            val name = runCatching {
                contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
                    ?.use { if (it.moveToFirst()) it.getString(0)?.take(256) else null }
            }.getOrNull()
            runOnUiThread {
                if (selection == uri && !isDestroyed) {
                    deliver(JSONObject().put("type", "file").put("name", name ?: "Shared media").put("mime", mime))
                }
            }
        }
    }

    private fun deliver(data: JSONObject) {
        if (bridge == null) pending = data else send(data)
    }

    private fun problem(text: String) {
        deliver(JSONObject().put("type", "error").put("message", text))
    }

    private fun handle(cmd: JSONObject, reply: JavaScriptReplyProxy) {
        when (cmd.optString("action")) {
            "ready" -> {
                bridge = reply
                (pending ?: DownloadService.snapshot)?.let(send)
                pending = null
            }
            "pick" -> {
                val picker = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    type = "*/*"
                    addCategory(Intent.CATEGORY_OPENABLE)
                    putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("audio/*", "video/*"))
                }
                runCatching { startActivityForResult(picker, PICK) }
                    .onFailure { problem("No file picker is available. Share a file to KittyKat instead.") }
            }
            "paste" -> {
                val text = runCatching {
                    getSystemService(ClipboardManager::class.java)?.primaryClip?.getItemAt(0)?.text
                }.getOrNull()
                if (text.isNullOrBlank()) problem("Copy a video link first, then tap Paste.")
                else sharedText(text.toString())
            }
            "convert" -> {
                val source = if (cmd.optBoolean("file")) selection?.toString()
                    else cmd.optString("url").takeIf { it.startsWith("https://") && it.length <= 16384 }
                val format = cmd.optString("format")
                if (source == null || format !in setOf("mp4", "mp3")) {
                    problem("Select a file or enter a public HTTPS link.")
                } else DownloadService.start(this, source, format)
            }
            "cancel" -> DownloadService.cancel()
            "open" -> DownloadService.open(this)
            "clear" -> DownloadService.clear()
        }
    }

    @Deprecated("Uses the platform file picker")
    override fun onActivityResult(request: Int, result: Int, data: Intent?) {
        super.onActivityResult(request, result, data)
        if (request == PICK && result == RESULT_OK) {
            val uri = data?.data
            val type = runCatching { uri?.let(contentResolver::getType) }.getOrNull()
            select(uri, type.orEmpty())
        }
    }

    override fun onDestroy() {
        if (DownloadService.listener === send) DownloadService.listener = null
        bridge = null
        if (::web.isInitialized) web.destroy()
        super.onDestroy()
    }

    companion object {
        private const val PICK = 1
        private const val ORIGIN = "https://appassets.androidplatform.net"
    }
}
