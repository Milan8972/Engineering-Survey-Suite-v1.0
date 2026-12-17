package com.engineeringsurveysuite.app

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ContentValues
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.webkit.WebViewAssetLoader
import java.io.ByteArrayInputStream
import java.io.File
import java.io.FileOutputStream
import java.io.IOException

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private var filePathCallback: ValueCallback<Array<Uri>>? = null

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val callback = filePathCallback
        filePathCallback = null
        if (callback == null) return@registerForActivityResult

        val uris = mutableListOf<Uri>()
        if (result.resultCode == Activity.RESULT_OK) {
            val data = result.data
            if (data != null) {
                val clipData = data.clipData
                if (clipData != null && clipData.itemCount > 0) {
                    for (i in 0 until clipData.itemCount) {
                        clipData.getItemAt(i).uri?.let { uris.add(it) }
                    }
                } else {
                    data.data?.let { uris.add(it) }
                }
            }
        }
        callback.onReceiveValue(uris.toTypedArray())
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        webView = WebView(this).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(0xFF061833.toInt())
        }
        setContentView(webView)

        val assetLoader = WebViewAssetLoader.Builder()
            .setDomain(APP_ASSET_HOST)
            .addPathHandler("/", BundledWebPathHandler())
            .build()

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = false
            allowContentAccess = true
            useWideViewPort = true
            loadWithOverviewMode = true
            setSupportZoom(true)
            builtInZoomControls = true
            displayZoomControls = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            mediaPlaybackRequiresUserGesture = false
        }

        webView.addJavascriptInterface(AndroidDownloadBridge(), "AndroidDownloadBridge")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? {
                return assetLoader.shouldInterceptRequest(request.url)
            }

            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest
            ): Boolean {
                val uri = request.url
                val host = uri.host ?: ""
                if (uri.scheme == "https" && host == APP_ASSET_HOST) {
                    return false
                }
                return try {
                    startActivity(Intent(Intent.ACTION_VIEW, uri))
                    true
                } catch (_: Exception) {
                    true
                }
            }

            override fun onPageFinished(view: WebView, url: String) {
                super.onPageFinished(view, url)
                val patchScript = """
                    (function() {
                      if (window.__essAndroidPatched) return;
                      window.__essAndroidPatched = true;
                      var origRevoke = window.URL && window.URL.revokeObjectURL;
                      if (typeof origRevoke === 'function') {
                        window.URL.revokeObjectURL = function(u) {
                          setTimeout(function() { origRevoke.call(window.URL, u); }, 2500);
                        };
                      }
                    })();
                """.trimIndent()
                view.evaluateJavascript(patchScript, null)
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView,
                filePathCallback: ValueCallback<Array<Uri>>,
                fileChooserParams: FileChooserParams
            ): Boolean {
                this@MainActivity.filePathCallback?.onReceiveValue(emptyArray())
                this@MainActivity.filePathCallback = filePathCallback

                val allowMultiple = fileChooserParams.mode == FileChooserParams.MODE_OPEN_MULTIPLE
                val intent = Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "*/*"
                    putExtra(Intent.EXTRA_ALLOW_MULTIPLE, allowMultiple)
                }
                return try {
                    fileChooserLauncher.launch(Intent.createChooser(intent, "Select Survey / CAD / Excel File"))
                    true
                } catch (_: Exception) {
                    this@MainActivity.filePathCallback = null
                    false
                }
            }
        }

        webView.setDownloadListener { url, _, contentDisposition, mimeType, _ ->
            val guessedName = sanitizeFileName(
                URLUtil.guessFileName(url, contentDisposition, mimeType)
                    .ifBlank { "survey-export.dat" }
            )
            val resolvedMime = mimeType?.takeIf { it.isNotBlank() } ?: "application/octet-stream"

            if (url.startsWith("data:", ignoreCase = true)) {
                saveDataUri(url, guessedName, resolvedMime)
            } else if (url.startsWith("blob:", ignoreCase = true)) {
                val safeUrl = url.replace("'", "\\'")
                val safeName = guessedName.replace("'", "\\'")
                val safeMime = resolvedMime.replace("'", "\\'")
                val js = """
                    (function() {
                      fetch('$safeUrl')
                        .then(function(r) { return r.blob(); })
                        .then(function(blob) {
                          var reader = new FileReader();
                          reader.onloadend = function() {
                            if (window.AndroidDownloadBridge && reader.result) {
                              window.AndroidDownloadBridge.saveBase64File('$safeName', blob.type || '$safeMime', reader.result);
                            }
                          };
                          reader.readAsDataURL(blob);
                        })
                        .catch(function() {
                          if (window.AndroidDownloadBridge) {
                            window.AndroidDownloadBridge.notifyDownloadError('$safeName');
                          }
                        });
                    })();
                """.trimIndent()
                webView.evaluateJavascript(js, null)
            } else {
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                } catch (_: Exception) {
                    Toast.makeText(this, "Unable to open download link.", Toast.LENGTH_SHORT).show()
                }
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState)
        } else {
            webView.loadUrl("https://$APP_ASSET_HOST/index.html")
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onDestroy() {
        filePathCallback?.onReceiveValue(emptyArray())
        filePathCallback = null
        webView.destroy()
        super.onDestroy()
    }

    private fun saveDataUri(dataUri: String, fileName: String, fallbackMime: String) {
        val commaIndex = dataUri.indexOf(',')
        if (commaIndex <= 0) {
            Toast.makeText(this, "Unsupported export payload.", Toast.LENGTH_SHORT).show()
            return
        }
        val header = dataUri.substring(5, commaIndex)
        val payload = dataUri.substring(commaIndex + 1)
        val mime = header.substringBefore(';').ifBlank { fallbackMime }
        val bytes = if (header.contains(";base64", ignoreCase = true)) {
            Base64.decode(payload, Base64.DEFAULT)
        } else {
            Uri.decode(payload).toByteArray(Charsets.UTF_8)
        }
        writeBytesToDownloads(fileName, mime, bytes)
    }

    private fun writeBytesToDownloads(fileName: String, mimeType: String, bytes: ByteArray) {
        val cleanName = sanitizeFileName(fileName)
        runOnUiThread {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    val values = ContentValues().apply {
                        put(MediaStore.Downloads.DISPLAY_NAME, cleanName)
                        put(MediaStore.Downloads.MIME_TYPE, mimeType)
                        put(MediaStore.Downloads.IS_PENDING, 1)
                    }
                    val resolver = contentResolver
                    val itemUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                    if (itemUri != null) {
                        resolver.openOutputStream(itemUri)?.use { out ->
                            out.write(bytes)
                        }
                        values.clear()
                        values.put(MediaStore.Downloads.IS_PENDING, 0)
                        resolver.update(itemUri, values, null, null)
                        Toast.makeText(this, "Saved to Downloads: $cleanName", Toast.LENGTH_LONG).show()
                        return@runOnUiThread
                    }
                }
                @Suppress("DEPRECATION")
                val targetDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
                    ?: getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS)
                    ?: filesDir
                if (!targetDir.exists()) targetDir.mkdirs()
                val outFile = File(targetDir, cleanName)
                FileOutputStream(outFile).use { it.write(bytes) }
                Toast.makeText(this, "Saved: ${outFile.absolutePath}", Toast.LENGTH_LONG).show()
            } catch (ex: Exception) {
                val fallbackFile = File(getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: filesDir, cleanName)
                try {
                    fallbackFile.parentFile?.mkdirs()
                    FileOutputStream(fallbackFile).use { it.write(bytes) }
                    Toast.makeText(this, "Saved to app Downloads: $cleanName", Toast.LENGTH_LONG).show()
                } catch (_: Exception) {
                    Toast.makeText(this, "Export failed: ${ex.message}", Toast.LENGTH_LONG).show()
                }
            }
        }
    }

    private fun sanitizeFileName(raw: String): String {
        val cleaned = raw.trim().replace(Regex("[^A-Za-z0-9._-]"), "_")
        return if (cleaned.isBlank()) "survey-export.dat" else cleaned
    }

    inner class AndroidDownloadBridge {
        @JavascriptInterface
        fun saveBase64File(fileName: String, mimeType: String, dataUrlOrBase64: String) {
            val base64Part = if (dataUrlOrBase64.contains(",")) {
                dataUrlOrBase64.substringAfter(",")
            } else {
                dataUrlOrBase64
            }
            val bytes = Base64.decode(base64Part, Base64.DEFAULT)
            writeBytesToDownloads(fileName, mimeType.ifBlank { "application/octet-stream" }, bytes)
        }

        @JavascriptInterface
        fun notifyDownloadError(fileName: String) {
            runOnUiThread {
                Toast.makeText(this@MainActivity, "Failed to export $fileName", Toast.LENGTH_SHORT).show()
            }
        }
    }

    private inner class BundledWebPathHandler : WebViewAssetLoader.PathHandler {
        override fun handle(path: String): WebResourceResponse? {
            val normalized = path.trimStart('/').ifBlank { "index.html" }
            val candidate = if (assetExists("www/$normalized")) normalized else "index.html"
            return try {
                val input = assets.open("www/$candidate")
                val headers = mapOf("Cache-Control" to "no-cache")
                WebResourceResponse(guessMimeType(candidate), "utf-8", 200, "OK", headers, input)
            } catch (_: IOException) {
                val fallback = "<html><body style='background:#061833;color:#e2e8f0;font-family:sans-serif;padding:24px;'><h2>Engineering Survey Suite</h2><p>Web bundle missing from assets/www/.</p></body></html>"
                WebResourceResponse("text/html", "utf-8", 404, "Not Found", emptyMap(), ByteArrayInputStream(fallback.toByteArray()))
            }
        }

        private fun assetExists(assetPath: String): Boolean {
            return try {
                assets.open(assetPath).use { true }
            } catch (_: IOException) {
                false
            }
        }

        private fun guessMimeType(filePath: String): String {
            return when (filePath.substringAfterLast('.', "").lowercase()) {
                "html", "htm" -> "text/html"
                "js", "mjs" -> "application/javascript"
                "css" -> "text/css"
                "json" -> "application/json"
                "svg" -> "image/svg+xml"
                "png" -> "image/png"
                "jpg", "jpeg" -> "image/jpeg"
                "webp" -> "image/webp"
                "ico" -> "image/x-icon"
                "woff2" -> "font/woff2"
                "woff" -> "font/woff"
                "ttf" -> "font/ttf"
                "txt" -> "text/plain"
                else -> "application/octet-stream"
            }
        }
    }

    companion object {
        private const val APP_ASSET_HOST = "appassets.androidplatform.net"
    }
}
