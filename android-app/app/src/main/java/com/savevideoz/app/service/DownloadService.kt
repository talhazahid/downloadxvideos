package com.savevideoz.app.service

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.ClipData
import android.content.pm.PackageManager
import android.webkit.MimeTypeMap
import android.os.Build
import android.os.Environment
import android.os.IBinder
import android.os.SystemClock
import android.provider.MediaStore
import android.util.Log
import androidx.core.app.NotificationCompat
import com.savevideoz.app.BuildConfig
import com.savevideoz.app.data.api.VideoApiService
import com.savevideoz.app.util.DownloadLimits
import com.savevideoz.app.util.ErrorMessageUtils
import com.savevideoz.app.util.toShareableUri
import com.savevideoz.app.util.UrlUtils
import dagger.hilt.android.AndroidEntryPoint
import kotlinx.coroutines.*
import okhttp3.ResponseBody
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.util.concurrent.atomic.AtomicBoolean
import javax.inject.Inject
import kotlin.math.roundToInt

@AndroidEntryPoint
class DownloadService : Service() {

    @Inject
    lateinit var apiService: VideoApiService

    private val serviceScope = CoroutineScope(Dispatchers.IO + SupervisorJob())
    private val logTag = "SaveVideozDownload"
    private val notificationManager by lazy {
        getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    }

    @Volatile
    private var activeDownloadId: String? = null

    @Volatile
    private var activeOutputUri: android.net.Uri? = null

    @Volatile
    private var activeOutputFile: File? = null

    @Volatile
    private var activeInputStream: InputStream? = null

    @Volatile
    private var activeOutputStream: OutputStream? = null

    @Volatile
    private var activeResponseBody: ResponseBody? = null

    private val cancelRequested = AtomicBoolean(false)

    companion object {
        const val CHANNEL_ID = "download_channel"
        const val CHANNEL_ID_COMPLETE = "download_complete_channel"
        const val NOTIFICATION_ID = 1001
        const val ACTION_START_DOWNLOAD = "com.savevideoz.app.START_DOWNLOAD"
        const val ACTION_CANCEL_DOWNLOAD = "com.savevideoz.app.CANCEL_DOWNLOAD"
        const val ACTION_DOWNLOAD_STARTED = "com.savevideoz.app.DOWNLOAD_STARTED"
        const val ACTION_DOWNLOAD_PROGRESS = "com.savevideoz.app.DOWNLOAD_PROGRESS"
        const val ACTION_DOWNLOAD_COMPLETED = "com.savevideoz.app.DOWNLOAD_COMPLETED"
        const val ACTION_DOWNLOAD_FAILED = "com.savevideoz.app.DOWNLOAD_FAILED"
        const val ACTION_DOWNLOAD_CANCELED = "com.savevideoz.app.DOWNLOAD_CANCELED"
        const val EXTRA_URL = "extra_url"
        const val EXTRA_FORMAT_ID = "extra_format_id"
        const val EXTRA_QUALITY = "extra_quality"
        const val EXTRA_DIRECT_URL = "extra_direct_url"
        const val EXTRA_DOWNLOAD_ID = "extra_download_id"
        const val EXTRA_FILENAME = "extra_filename"
        const val EXTRA_TITLE = "extra_title"
        const val EXTRA_PROGRESS = "extra_progress"
        const val EXTRA_BYTES_DOWNLOADED = "extra_bytes_downloaded"
        const val EXTRA_TOTAL_BYTES = "extra_total_bytes"
        const val EXTRA_PHASE = "extra_phase"
        const val EXTRA_FILE_PATH = "extra_file_path"
        const val EXTRA_ERROR = "extra_error"

        const val PHASE_PREPARING = "preparing"
        const val PHASE_DOWNLOADING = "downloading"

        fun startDownload(
            context: Context,
            url: String,
            formatId: String? = null,
            quality: String? = null,
            directUrl: String? = null
        ) {
            val intent = Intent(context, DownloadService::class.java).apply {
                action = ACTION_START_DOWNLOAD
                putExtra(EXTRA_URL, url)
                putExtra(EXTRA_FORMAT_ID, formatId)
                putExtra(EXTRA_QUALITY, quality)
                putExtra(EXTRA_DIRECT_URL, directUrl)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }

        fun cancelDownload(context: Context) {
            val intent = Intent(context, DownloadService::class.java).apply {
                action = ACTION_CANCEL_DOWNLOAD
            }
            context.startService(intent)
        }
    }

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START_DOWNLOAD -> {
                val url = intent.getStringExtra(EXTRA_URL) ?: return START_NOT_STICKY
                val formatId = intent.getStringExtra(EXTRA_FORMAT_ID)
                val quality = intent.getStringExtra(EXTRA_QUALITY)
                val directUrl = intent.getStringExtra(EXTRA_DIRECT_URL)
                cancelRequested.set(false)
                startForeground(NOTIFICATION_ID, createNotification("Starting download...", -1))
                startDownload(url, formatId, quality, directUrl)
            }
            ACTION_CANCEL_DOWNLOAD -> {
                cancelRequested.set(true)
                runCatching { activeInputStream?.close() }
                runCatching { activeResponseBody?.close() }
                runCatching { activeOutputStream?.close() }
                serviceScope.coroutineContext.cancelChildren()
                runCatching { cleanupPartialDownload() }
                sendStatusBroadcast(ACTION_DOWNLOAD_CANCELED) {
                    putExtra(EXTRA_DOWNLOAD_ID, activeDownloadId)
                    putExtra(EXTRA_ERROR, "Download canceled")
                }
                stopForeground(STOP_FOREGROUND_REMOVE)
                notificationManager.cancel(NOTIFICATION_ID)
                stopSelf()
            }
        }
        return START_NOT_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun startDownload(
        url: String,
        formatId: String?,
        quality: String?,
        directUrl: String?
    ) {
        serviceScope.launch {
            try {
                val resolvedUrl = resolveShareUrl(url)
                val directCandidate = directUrl?.takeIf { it.isNotBlank() }
                val isTwitter = UrlUtils.isTwitterUrl(resolvedUrl)

                if (directCandidate != null && directCandidate.startsWith("http", ignoreCase = true)) {
                    startDirectDownload(
                        fileUrl = directCandidate,
                        titleHint = null
                    )
                    return@launch
                }

                if (!isTwitter) {
                    val message = "Only public X/Twitter links are supported."
                    showErrorNotification(message)
                    sendErrorBroadcast(message, null)
                    return@launch
                }

                val message = ErrorMessageUtils.xUnavailableMessage()
                showErrorNotification(message)
                sendErrorBroadcast(message, null)
            } catch (e: CancellationException) {
                runCatching { cleanupPartialDownload() }
                sendStatusBroadcast(ACTION_DOWNLOAD_CANCELED) {
                    putExtra(EXTRA_DOWNLOAD_ID, activeDownloadId)
                    putExtra(EXTRA_ERROR, "Download canceled")
                }
            } catch (e: Exception) {
                Log.w(logTag, "Download failed", e)
                runCatching { cleanupPartialDownload() }
                showErrorNotification(e.message ?: "Download failed")
                sendErrorBroadcast(e.message ?: "Download failed", null)
            } finally {
                clearActiveDownload()
                stopForeground(STOP_FOREGROUND_REMOVE)
                notificationManager.cancel(NOTIFICATION_ID)
                stopSelf()
            }
        }
    }

    private suspend fun startDirectDownload(
        fileUrl: String,
        titleHint: String?,
        filenameOverride: String? = null,
        expectedSizeBytes: Long? = null
    ) {
        val downloadId = activeDownloadId ?: java.util.UUID.randomUUID().toString().also { activeDownloadId = it }
        val filename = filenameOverride ?: sanitizeFilename(titleHint ?: "video_${System.currentTimeMillis()}.mp4").let {
            if (it.lowercase().endsWith(".mp4")) it else "$it.mp4"
        }

        val preflightTotalBytes = expectedSizeBytes?.takeIf { it > 0L }
        preflightTotalBytes?.let { bytes ->
            if (bytes > DownloadLimits.MAX_FILE_SIZE_BYTES) {
                throw IllegalStateException(DownloadLimits.sizeExceededMessage())
            }
        }
        val preflightProgress = if (preflightTotalBytes != null) 0f else -1f
        updateNotification("Downloading...", if (preflightProgress >= 0f) 0 else -1)
        sendStatusBroadcast(ACTION_DOWNLOAD_PROGRESS) {
            putExtra(EXTRA_DOWNLOAD_ID, downloadId)
            putExtra(EXTRA_PROGRESS, preflightProgress)
            preflightTotalBytes?.let { putExtra(EXTRA_TOTAL_BYTES, it) }
            putExtra(EXTRA_PHASE, PHASE_DOWNLOADING)
        }

        val fileResponse = apiService.downloadFileByUrl(fileUrl)
        if (!fileResponse.isSuccessful || fileResponse.body() == null) {
            throw IllegalStateException("Direct download failed (HTTP ${fileResponse.code()})")
        }

        val body = fileResponse.body()!!
        activeResponseBody = body
        val mimeType = guessMimeType(filename)
        val effectiveTotalBytes = listOfNotNull(
            body.contentLength().takeIf { it > 0L },
            preflightTotalBytes
        ).maxOrNull()

        effectiveTotalBytes?.let { bytes ->
            if (bytes > DownloadLimits.MAX_FILE_SIZE_BYTES) {
                runCatching { body.close() }
                throw IllegalStateException(DownloadLimits.sizeExceededMessage())
            }
        }

        val initialProgress = if (effectiveTotalBytes != null) 0f else -1f
        updateNotification("Downloading...", if (initialProgress >= 0f) 0 else -1)
        sendStatusBroadcast(ACTION_DOWNLOAD_PROGRESS) {
            putExtra(EXTRA_DOWNLOAD_ID, downloadId)
            putExtra(EXTRA_PROGRESS, initialProgress)
            effectiveTotalBytes?.let { putExtra(EXTRA_TOTAL_BYTES, it) }
            putExtra(EXTRA_PHASE, PHASE_DOWNLOADING)
        }

        val savedPath = saveToDownloads(
            downloadId = downloadId,
            filename = sanitizeFilename(filename),
            body = body,
            totalBytes = effectiveTotalBytes
        )

        showCompletionNotification(filename, savedPath, mimeType)
        sendStatusBroadcast(ACTION_DOWNLOAD_COMPLETED) {
            putExtra(EXTRA_DOWNLOAD_ID, downloadId)
            putExtra(EXTRA_FILENAME, filename)
            putExtra(EXTRA_TITLE, titleHint ?: filename)
            putExtra(EXTRA_FILE_PATH, savedPath)
        }
    }

    private suspend fun resolveShareUrl(url: String): String {
        val normalized = UrlUtils.normalizeVideoUrl(url) ?: url.trim()
        if (!UrlUtils.shouldResolveShareUrl(normalized)) {
            return UrlUtils.cleanShareUrl(normalized)
        }

        val head = runCatching { apiService.headByUrl(normalized) }.getOrNull()
        val resolved = head?.raw()?.request?.url?.toString().orEmpty().ifBlank { normalized }
        if (resolved != normalized) return UrlUtils.cleanShareUrl(resolved)

        val isBilibiliShort = UrlUtils.extractHost(normalized)?.let { UrlUtils.isBilibiliShortHost(it) } == true
        if (isBilibiliShort) {
            val range = runCatching {
                val resp = apiService.downloadFileByUrlRange(normalized, "bytes=0-0")
                resp.body()?.close()
                resp.raw().request.url.toString()
            }.getOrNull()

            return UrlUtils.cleanShareUrl(range ?: normalized)
        }

        return UrlUtils.cleanShareUrl(normalized)
    }


    private fun sanitizeFilename(filename: String): String {
        // Remove or replace characters that might cause issues
        return filename
            .replace(Regex("[<>:\"/\\\\|?*]"), "_")
            .take(200) // Limit length
            .ifBlank { "video_${System.currentTimeMillis()}.mp4" }
    }

    private fun guessMimeType(filename: String): String {
        val ext = filename.substringAfterLast('.', "").lowercase().trim()
        if (ext.isBlank()) return "video/*"

        return when (ext) {
            "mp3" -> "audio/mpeg"
            "m4a" -> "audio/mp4"
            "mp4" -> "video/mp4"
            "mkv" -> "video/x-matroska"
            "webm" -> "video/webm"
            else -> MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext) ?: "video/*"
        }
    }

    private suspend fun resolveTotalBytes(url: String, fallbackBytes: Long?): Long? {
        val candidates = ArrayList<Long>(3)
        if (fallbackBytes != null && fallbackBytes > 0L) candidates.add(fallbackBytes)

        // Try HEAD
        runCatching {
            val head = apiService.headByUrl(url)
            val len = head.headers()["Content-Length"]?.toLongOrNull()
            if (len != null && len > 0L) candidates.add(len)
        }

        // Try Range request (0-0) to parse Content-Range: bytes 0-0/12345
        runCatching {
            val rangeResp = apiService.downloadFileByUrlRange(url, "bytes=0-0")
            val contentRange = rangeResp.headers()["Content-Range"].orEmpty()
            val total = Regex("/(\\d+)$").find(contentRange)?.groupValues?.getOrNull(1)?.toLongOrNull()
            if (total != null && total > 0L) candidates.add(total)
            rangeResp.body()?.close()
        }

        return candidates.maxOrNull()
    }


    private fun saveToDownloads(
        downloadId: String,
        filename: String,
        body: ResponseBody,
        totalBytes: Long?
    ): String {
        val safeFilename = filename
        val contentLength = body.contentLength()
        val expectedLength = listOf(contentLength, totalBytes ?: -1L)
            .filter { it > 0L }
            .maxOrNull()
            ?: -1L
        Log.d(logTag, "Download: contentLength=$contentLength, totalBytes=$totalBytes, using=$expectedLength")

        val mimeType = guessMimeType(safeFilename)

        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val contentValues = ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, safeFilename)
                put(MediaStore.MediaColumns.MIME_TYPE, mimeType)
                put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/SaveVideoz")
            }

            val uri = contentResolver.insert(
                MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                contentValues
            ) ?: throw Exception("Failed to create file")
            activeOutputUri = uri

            contentResolver.openOutputStream(uri)?.use { output ->
                activeOutputStream = output
                body.byteStream().use { input ->
                    activeInputStream = input
                    copyWithProgress(downloadId, input, output, expectedLength)
                }
            } ?: throw Exception("Failed to open output stream")

            uri.toString()
        } else {
            val downloadsDir = File(
                Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                "SaveVideoz"
            )
            if (!downloadsDir.exists()) {
                downloadsDir.mkdirs()
            }

            val file = File(downloadsDir, safeFilename)
            activeOutputFile = file
            FileOutputStream(file).use { output ->
                activeOutputStream = output
                body.byteStream().use { input ->
                    activeInputStream = input
                    copyWithProgress(downloadId, input, output, expectedLength)
                }
            }

            file.absolutePath
        }
    }

    private fun copyWithProgress(
        downloadId: String,
        input: InputStream,
        output: OutputStream,
        contentLength: Long
    ) {
        val buffer = ByteArray(64 * 1024)
        val maxBytes = DownloadLimits.MAX_FILE_SIZE_BYTES
        val limitMessage = DownloadLimits.sizeExceededMessage()
        var bytesCopied = 0L
        var lastPercent = -1
        var lastOverall = -1f
        var lastUpdateTime = 0L

        while (true) {
            if (cancelRequested.get() || !serviceScope.coroutineContext.isActive) {
                throw CancellationException("Download canceled")
            }
            val read = input.read(buffer)
            if (read == -1) break
            output.write(buffer, 0, read)
            bytesCopied += read
            if (bytesCopied > maxBytes) {
                throw IllegalStateException(limitMessage)
            }

            if (contentLength > 0L) {
                val raw = (bytesCopied.toDouble() / contentLength.toDouble()).coerceIn(0.0, 1.0).toFloat()
                val overall = raw.coerceIn(0f, 1f)
                val percentRaw = (overall * 100f).roundToInt().coerceIn(0, 100)
                val percent = if (percentRaw >= 100) 99 else percentRaw
                val overallCapped = if (overall >= 1f) 0.99f else overall
                val now = SystemClock.elapsedRealtime()
                val shouldEmit = (lastUpdateTime == 0L) ||
                    (now - lastUpdateTime >= 50) ||
                    (overallCapped - lastOverall >= 0.002f) ||
                    (percent != lastPercent)
                if (shouldEmit) {
                    updateNotification("Downloading...", percent)
                    sendStatusBroadcast(ACTION_DOWNLOAD_PROGRESS) {
                        putExtra(EXTRA_DOWNLOAD_ID, downloadId)
                        putExtra(EXTRA_PROGRESS, overallCapped)
                        putExtra(EXTRA_BYTES_DOWNLOADED, bytesCopied)
                        putExtra(EXTRA_TOTAL_BYTES, contentLength)
                        putExtra(EXTRA_PHASE, PHASE_DOWNLOADING)
                    }
                    lastPercent = percent
                    lastOverall = overallCapped
                    lastUpdateTime = now
                }
            } else {
                val now = SystemClock.elapsedRealtime()
                val shouldEmit = lastUpdateTime == 0L || now - lastUpdateTime >= 300
                if (shouldEmit) {
                    updateNotification("Downloading...", -1)
                    sendStatusBroadcast(ACTION_DOWNLOAD_PROGRESS) {
                        putExtra(EXTRA_DOWNLOAD_ID, downloadId)
                        putExtra(EXTRA_PROGRESS, -1f)
                        putExtra(EXTRA_BYTES_DOWNLOADED, bytesCopied)
                        putExtra(EXTRA_PHASE, PHASE_DOWNLOADING)
                    }
                    lastUpdateTime = now
                }
            }
        }

        if (contentLength > 0L && lastOverall < 1f) {
            updateNotification("Downloading...", 100)
            sendStatusBroadcast(ACTION_DOWNLOAD_PROGRESS) {
                putExtra(EXTRA_DOWNLOAD_ID, downloadId)
                putExtra(EXTRA_PROGRESS, 1f)
                putExtra(EXTRA_BYTES_DOWNLOADED, contentLength)
                putExtra(EXTRA_TOTAL_BYTES, contentLength)
                putExtra(EXTRA_PHASE, PHASE_DOWNLOADING)
            }
        }
    }

    private fun cleanupPartialDownload() {
        activeOutputUri?.let { uri ->
            runCatching { contentResolver.delete(uri, null, null) }
        }
        activeOutputFile?.let { file ->
            runCatching { if (file.exists()) file.delete() }
        }
    }

    private fun clearActiveDownload() {
        activeDownloadId = null
        activeOutputUri = null
        activeOutputFile = null
        activeInputStream = null
        activeOutputStream = null
        activeResponseBody = null
        cancelRequested.set(false)
    }


    private fun sendStatusBroadcast(action: String, builder: Intent.() -> Unit) {
        val intent = Intent(action).apply {
            setPackage(packageName)
            builder()
        }
        if (BuildConfig.DEBUG) {
            when (action) {
                ACTION_DOWNLOAD_PROGRESS -> {
                    val progress = intent.getFloatExtra(EXTRA_PROGRESS, Float.NaN)
                    val phase = intent.getStringExtra(EXTRA_PHASE)
                    val bytes = if (intent.hasExtra(EXTRA_BYTES_DOWNLOADED)) intent.getLongExtra(EXTRA_BYTES_DOWNLOADED, -1L) else -1L
                    val total = if (intent.hasExtra(EXTRA_TOTAL_BYTES)) intent.getLongExtra(EXTRA_TOTAL_BYTES, -1L) else -1L
                    Log.d(logTag, "UI broadcast: phase=$phase progress=$progress bytes=$bytes total=$total")
                }
                ACTION_DOWNLOAD_STARTED -> Log.d(logTag, "UI broadcast: started id=${intent.getStringExtra(EXTRA_DOWNLOAD_ID)}")
                ACTION_DOWNLOAD_COMPLETED -> Log.d(logTag, "UI broadcast: completed id=${intent.getStringExtra(EXTRA_DOWNLOAD_ID)}")
                ACTION_DOWNLOAD_FAILED -> Log.d(logTag, "UI broadcast: failed id=${intent.getStringExtra(EXTRA_DOWNLOAD_ID)} err=${intent.getStringExtra(EXTRA_ERROR)}")
            }
        }
        sendBroadcast(intent)
    }

    private fun sendErrorBroadcast(message: String, downloadId: String?, httpCode: Int? = null) {
        val userMessage = ErrorMessageUtils.userFacingError(message, httpCode)
        sendStatusBroadcast(ACTION_DOWNLOAD_FAILED) {
            putExtra(EXTRA_DOWNLOAD_ID, downloadId)
            putExtra(EXTRA_ERROR, userMessage)
        }
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            // Progress channel (low priority, no sound)
            val progressChannel = NotificationChannel(
                CHANNEL_ID,
                "Video Downloads",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Shows download progress"
                setShowBadge(false)
            }
            notificationManager.createNotificationChannel(progressChannel)

            // Completion channel (high priority with sound and vibration)
            val completeChannel = NotificationChannel(
                CHANNEL_ID_COMPLETE,
                "Download Complete",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Notifies when downloads finish"
                enableVibration(true)
                vibrationPattern = longArrayOf(0, 250, 100, 250)
                setShowBadge(true)
            }
            notificationManager.createNotificationChannel(completeChannel)
        }
    }

    private fun createNotification(text: String, progress: Int): android.app.Notification {
        val cancelIntent = Intent(this, DownloadService::class.java).apply {
            action = ACTION_CANCEL_DOWNLOAD
        }
        val cancelPendingIntent = PendingIntent.getService(
            this, 0, cancelIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val builder = NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("SaveVideoz")
            .setContentText(text)
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setOngoing(true)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Cancel", cancelPendingIntent)

        if (progress >= 0) builder.setProgress(100, progress.coerceIn(0, 100), false)
        else builder.setProgress(100, 0, true)

        return builder.build()
    }

    private fun updateNotification(text: String, progress: Int) {
        notificationManager.notify(NOTIFICATION_ID, createNotification(text, progress))
    }

    private fun createOpenFilePendingIntent(
        uriOrPath: String,
        mimeType: String
    ): PendingIntent {
        val uri = toShareableUri(uriOrPath)
        val openIntent = Intent(Intent.ACTION_VIEW)
            .setDataAndType(uri, mimeType)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        openIntent.clipData = ClipData.newUri(contentResolver, "download", uri)

        return PendingIntent.getActivity(
            this,
            uriOrPath.hashCode(),
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun canPostNotifications(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        } else {
            true
        }
    }

    private fun showCompletionNotification(filename: String, uriOrPath: String, mimeType: String) {
        if (!canPostNotifications()) return

        val openPendingIntent = createOpenFilePendingIntent(uriOrPath, mimeType)

        val notification = NotificationCompat.Builder(this, CHANNEL_ID_COMPLETE)
            .setContentTitle("Download Complete!")
            .setContentText(filename)
            .setStyle(NotificationCompat.BigTextStyle()
                .bigText(filename)
                .setBigContentTitle("Video Downloaded Successfully"))
            .setSmallIcon(android.R.drawable.stat_sys_download_done)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setAutoCancel(true)
            .setContentIntent(openPendingIntent)
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .build()

        notificationManager.notify(NOTIFICATION_ID + 1, notification)
    }

    private fun showErrorNotification(error: String, httpCode: Int? = null) {
        if (!canPostNotifications()) return

        val userMessage = ErrorMessageUtils.userFacingError(error, httpCode)
        val notification = NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("Download Failed")
            .setContentText(userMessage)
            .setSmallIcon(android.R.drawable.stat_notify_error)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)
            .build()

        notificationManager.notify(NOTIFICATION_ID + 2, notification)
    }

    override fun onDestroy() {
        super.onDestroy()
        serviceScope.cancel()
    }
}

