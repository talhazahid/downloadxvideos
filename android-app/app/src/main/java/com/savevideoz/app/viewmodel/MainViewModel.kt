package com.savevideoz.app.viewmodel

import android.app.Application
import android.content.ContentUris
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.savevideoz.app.data.model.*
import com.savevideoz.app.data.repository.Result
import com.savevideoz.app.data.repository.VideoRepository
import com.savevideoz.app.service.DownloadService
import com.savevideoz.app.service.DownloadService.Companion.EXTRA_BYTES_DOWNLOADED
import com.savevideoz.app.service.DownloadService.Companion.EXTRA_TOTAL_BYTES
import android.util.Log
import com.savevideoz.app.BuildConfig
import com.savevideoz.app.util.UrlUtils
import com.savevideoz.app.util.DownloadEventBus
import com.savevideoz.app.util.DownloadLimits
import com.savevideoz.app.util.DiscordWebhookNotifier
import com.savevideoz.app.util.DurationUtils
import com.savevideoz.app.util.ErrorMessageUtils
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import javax.inject.Inject

data class UiState(
    val urlInput: String = "",
    val isLoading: Boolean = false,
    val videoInfo: VideoInfoResponse? = null,
    val downloadProgress: Float = 0f,
    val downloadBytesDownloaded: Long? = null,
    val downloadTotalBytes: Long? = null,
    val downloadPhase: DownloadPhase = DownloadPhase.IDLE,
    val downloadStatus: DownloadStatus = DownloadStatus.PENDING,
    val currentDownloadId: String? = null,
    val error: String? = null,
    val successMessage: String? = null,
    val detectedPlatform: Platform? = null,
    val recentDownloads: List<DownloadItem> = emptyList(),
    val downloadedFiles: List<DownloadedFile> = emptyList()
)

enum class DownloadPhase {
    IDLE,
    PREPARING,
    DOWNLOADING
}

@HiltViewModel
class MainViewModel @Inject constructor(
    application: Application,
    private val repository: VideoRepository
) : AndroidViewModel(application) {

    private val maxTwitchSeconds = 5L * 60L

    private val _uiState = MutableStateFlow(UiState())
    val uiState: StateFlow<UiState> = _uiState.asStateFlow()

    init {
        startHealthMonitor()
        refreshDownloads()
        observeDownloadEvents()
    }

    private fun startHealthMonitor() {
        // No backend health checks required for on-device downloads.
    }

    override fun onCleared() {
        super.onCleared()
    }

    private fun observeDownloadEvents() {
        viewModelScope.launch {
            DownloadEventBus.latest.value?.let { handleDownloadIntent(it) }
            DownloadEventBus.events.collect { handleDownloadIntent(it) }
        }
    }

    private fun handleDownloadIntent(intent: android.content.Intent) {
        when (intent.action) {
            DownloadService.ACTION_DOWNLOAD_STARTED -> {
                onServiceDownloadStarted(intent.getStringExtra(DownloadService.EXTRA_DOWNLOAD_ID))
            }
            DownloadService.ACTION_DOWNLOAD_PROGRESS -> {
                val downloadId = intent.getStringExtra(DownloadService.EXTRA_DOWNLOAD_ID)
                val progress = intent.getFloatExtra(DownloadService.EXTRA_PROGRESS, -1f)
                val phase = when (intent.getStringExtra(DownloadService.EXTRA_PHASE)) {
                    DownloadService.PHASE_PREPARING -> DownloadPhase.PREPARING
                    DownloadService.PHASE_DOWNLOADING -> DownloadPhase.DOWNLOADING
                    else -> null
                }
                val bytesDownloaded = if (intent.hasExtra(EXTRA_BYTES_DOWNLOADED)) {
                    intent.getLongExtra(EXTRA_BYTES_DOWNLOADED, 0L)
                } else null
                val totalBytes = if (intent.hasExtra(EXTRA_TOTAL_BYTES)) {
                    intent.getLongExtra(EXTRA_TOTAL_BYTES, 0L).takeIf { it > 0L }
                } else null
                if (BuildConfig.DEBUG) {
                    Log.d("SaveVideozUI", "VM progress phase=$phase progress=$progress bytes=$bytesDownloaded total=$totalBytes id=$downloadId")
                }
                onServiceDownloadProgress(downloadId, progress, bytesDownloaded, totalBytes, phase)
            }
            DownloadService.ACTION_DOWNLOAD_COMPLETED -> {
                onServiceDownloadCompleted(
                    downloadId = intent.getStringExtra(DownloadService.EXTRA_DOWNLOAD_ID),
                    filename = intent.getStringExtra(DownloadService.EXTRA_FILENAME),
                    title = intent.getStringExtra(DownloadService.EXTRA_TITLE),
                    filePath = intent.getStringExtra(DownloadService.EXTRA_FILE_PATH)
                )
            }
            DownloadService.ACTION_DOWNLOAD_FAILED -> {
                val downloadId = intent.getStringExtra(DownloadService.EXTRA_DOWNLOAD_ID)
                val message = intent.getStringExtra(DownloadService.EXTRA_ERROR) ?: "Download failed"
                onServiceDownloadFailed(downloadId, message)
            }
            DownloadService.ACTION_DOWNLOAD_CANCELED -> {
                val downloadId = intent.getStringExtra(DownloadService.EXTRA_DOWNLOAD_ID)
                val message = intent.getStringExtra(DownloadService.EXTRA_ERROR) ?: "Download canceled"
                onServiceDownloadCanceled(downloadId, message)
            }
        }
    }

    fun updateUrl(url: String) {
        val normalized = UrlUtils.normalizeVideoUrl(url) ?: url
        val platform = Platform.fromUrl(normalized)
        _uiState.update {
            it.copy(
                urlInput = url,
                detectedPlatform = platform,
                error = null
            )
        }
    }

    fun clearUrl() {
        _uiState.update {
            it.copy(
                urlInput = "",
                videoInfo = null,
                detectedPlatform = null,
                error = null,
                downloadProgress = 0f,
                downloadBytesDownloaded = null,
                downloadTotalBytes = null,
                downloadPhase = DownloadPhase.IDLE,
                downloadStatus = DownloadStatus.PENDING
            )
        }
    }

    fun fetchVideoInfo() {
        val input = _uiState.value.urlInput
        val url = UrlUtils.normalizeVideoUrl(input)
        if (url.isNullOrBlank()) {
            _uiState.update { it.copy(error = "Please enter a video URL") }
            return
        }

        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null) }

            when (val result = repository.getVideoInfo(url)) {
                is Result.Success -> {
                    val durationError = durationPolicyError(
                        platform = Platform.fromUrl(url) ?: _uiState.value.detectedPlatform,
                        duration = result.data.duration
                    )
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            videoInfo = result.data,
                            error = durationError
                        )
                    }
                }
                is Result.Error -> {
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            error = ErrorMessageUtils.userFacingError(result.message, result.code)
                        )
                    }
                }
                is Result.Loading -> {}
            }
        }
    }

    fun downloadVideo() {
        val input = _uiState.value.urlInput
        val url = UrlUtils.normalizeVideoUrl(input)
        if (url.isNullOrBlank()) {
            _uiState.update { it.copy(error = "Please enter a video URL") }
            return
        }

        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null, successMessage = null) }
            when (val result = repository.getVideoInfo(url)) {
                is Result.Success -> {
                    val platform = Platform.fromUrl(url) ?: _uiState.value.detectedPlatform
                    val durationError = durationPolicyError(platform, result.data.duration)
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            videoInfo = result.data,
                            detectedPlatform = platform,
                            error = durationError
                        )
                    }
                    if (durationError == null) startDownload()
                }
                is Result.Error -> {
                    notifyDiscordFailure(
                        error = result.message,
                        stage = "info",
                        url = url,
                        platform = Platform.fromUrl(url) ?: _uiState.value.detectedPlatform
                    )
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            error = ErrorMessageUtils.userFacingError(result.message, result.code)
                        )
                    }
                }
                is Result.Loading -> Unit
            }
        }
    }

    fun startDownload() {
        val input = _uiState.value.urlInput
        val url = UrlUtils.normalizeVideoUrl(input)
        if (url.isNullOrBlank()) {
            _uiState.update { it.copy(error = "Please enter a video URL") }
            return
        }

        durationPolicyError(
            platform = Platform.fromUrl(url) ?: _uiState.value.detectedPlatform,
            duration = _uiState.value.videoInfo?.duration
        )?.let { message ->
            _uiState.update { it.copy(isLoading = false, error = message) }
            return
        }

        val formats = _uiState.value.videoInfo?.formats.orEmpty()
        val selection = selectDownloadTarget(formats)
        selection.estimatedSizeBytes?.let { sizeBytes ->
            if (sizeBytes > DownloadLimits.MAX_FILE_SIZE_BYTES) {
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        downloadStatus = DownloadStatus.PENDING,
                        downloadProgress = 0f,
                        downloadBytesDownloaded = null,
                        downloadTotalBytes = null,
                        downloadPhase = DownloadPhase.IDLE,
                        error = DownloadLimits.sizeExceededMessage(),
                        successMessage = null
                    )
                }
                return
            }
        }
        val platform = Platform.fromUrl(url) ?: _uiState.value.detectedPlatform
        val directUrl = if (platform == Platform.INSTAGRAM) null else selection.directUrl
        if (directUrl.isNullOrBlank()) {
            val userMessage = ErrorMessageUtils.xUnavailableMessage()
            notifyDiscordFailure(
                error = userMessage,
                stage = "prepare",
                url = url,
                platform = platform
            )
            _uiState.update {
                it.copy(
                    isLoading = false,
                    downloadStatus = DownloadStatus.PENDING,
                    downloadProgress = 0f,
                    downloadBytesDownloaded = null,
                    downloadTotalBytes = null,
                    downloadPhase = DownloadPhase.IDLE,
                    error = userMessage,
                    successMessage = null
                )
            }
            return
        }

        _uiState.update {
            it.copy(
                isLoading = false,
                downloadStatus = DownloadStatus.DOWNLOADING,
                downloadProgress = -1f,
                downloadBytesDownloaded = null,
                downloadTotalBytes = null,
                downloadPhase = DownloadPhase.PREPARING,
                error = null,
                successMessage = null
            )
        }

        DownloadService.startDownload(
            getApplication(),
            url = url,
            formatId = selection.formatId,
            quality = null,
            directUrl = directUrl
        )
    }

    fun cancelDownload() {
        DownloadService.cancelDownload(getApplication())
        onServiceDownloadCanceled(_uiState.value.currentDownloadId, "Download canceled")
    }

    fun onServiceDownloadStarted(downloadId: String?) {
        _uiState.update { it.copy(currentDownloadId = downloadId) }
    }

    fun onServiceDownloadProgress(
        downloadId: String?,
        progress: Float,
        bytesDownloaded: Long?,
        totalBytes: Long?,
        phase: DownloadPhase?
    ) {
        val currentId = _uiState.value.currentDownloadId
        if (currentId != null && downloadId != null && currentId != downloadId) return

        val normalized = if (progress < 0f) -1f else progress.coerceIn(0f, 1f)
        _uiState.update {
            it.copy(
                downloadStatus = DownloadStatus.DOWNLOADING,
                downloadProgress = normalized,
                downloadBytesDownloaded = bytesDownloaded ?: it.downloadBytesDownloaded,
                downloadTotalBytes = totalBytes ?: it.downloadTotalBytes,
                downloadPhase = phase ?: it.downloadPhase
            )
        }
    }

    fun onServiceDownloadCompleted(downloadId: String?, filename: String?, title: String?, filePath: String?) {
        val currentId = _uiState.value.currentDownloadId
        if (currentId != null && downloadId != null && currentId != downloadId) return

        val downloadItem = DownloadItem(
            id = downloadId ?: System.currentTimeMillis().toString(),
            title = title ?: _uiState.value.videoInfo?.title ?: filename ?: "Downloaded Video",
            thumbnail = _uiState.value.videoInfo?.thumbnail,
            platform = _uiState.value.detectedPlatform,
            filePath = filePath,
            fileSize = null,
            downloadedAt = System.currentTimeMillis(),
            status = DownloadStatus.COMPLETED
        )

        _uiState.update {
            it.copy(
                downloadStatus = DownloadStatus.COMPLETED,
                downloadProgress = 1f,
                downloadBytesDownloaded = it.downloadTotalBytes ?: it.downloadBytesDownloaded,
                downloadPhase = DownloadPhase.IDLE,
                successMessage = "Video saved to Downloads!",
                recentDownloads = listOf(downloadItem) + it.recentDownloads.take(9)
            )
        }

        refreshDownloads()
    }

    fun onServiceDownloadFailed(downloadId: String?, message: String) {
        val currentId = _uiState.value.currentDownloadId
        if (currentId != null && downloadId != null && currentId != downloadId) return

        if (message.equals("Download canceled", ignoreCase = true)) {
            onServiceDownloadCanceled(downloadId, message)
            return
        }

        _uiState.update {
            it.copy(
                downloadStatus = DownloadStatus.FAILED,
                downloadPhase = DownloadPhase.IDLE,
                error = ErrorMessageUtils.userFacingError(message)
            )
        }
        notifyDiscordFailure(
            error = message,
            stage = "download",
            url = _uiState.value.urlInput,
            platform = _uiState.value.detectedPlatform
        )
    }

    fun onServiceDownloadCanceled(downloadId: String?, message: String) {
        val currentId = _uiState.value.currentDownloadId
        if (currentId != null && downloadId != null && currentId != downloadId) return

        _uiState.update {
            it.copy(
                downloadProgress = 0f,
                downloadBytesDownloaded = null,
                downloadTotalBytes = null,
                downloadPhase = DownloadPhase.IDLE,
                downloadStatus = DownloadStatus.PENDING,
                currentDownloadId = null,
                successMessage = message
            )
        }
    }

    fun clearError() {
        _uiState.update { it.copy(error = null) }
    }

    fun clearSuccessMessage() {
        _uiState.update { it.copy(successMessage = null) }
    }

    private data class DownloadSelection(
        val formatId: String?,
        val directUrl: String?,
        val estimatedSizeBytes: Long?
    )

    private fun selectDownloadTarget(formats: List<VideoFormat>): DownloadSelection {
        if (formats.isEmpty()) return DownloadSelection(null, null, null)

        val combined = formats.firstOrNull { format ->
            isVideoFormat(format) && hasAudio(format)
        }
        val videoFormat = combined ?: formats.firstOrNull { isVideoFormat(it) }
        val formatId = videoFormat?.formatId
        val directUrl = combined?.directUrl?.takeIf { it.startsWith("http", ignoreCase = true) }

        val estimatedSizeBytes = videoFormat?.filesize?.takeIf { it > 0L }
        return DownloadSelection(formatId, directUrl, estimatedSizeBytes)
    }

    private fun hasAudio(format: VideoFormat): Boolean {
        val acodec = format.acodec?.lowercase()
        return acodec != null && acodec != "none"
    }

    private fun isVideoFormat(format: VideoFormat): Boolean {
        if (format.formatId.equals("audio", ignoreCase = true)) return false
        val ext = format.ext?.lowercase()
        if (ext in setOf("m4a", "mp3", "aac", "opus", "ogg", "wav")) return false

        val vcodec = format.vcodec?.lowercase()
        if (vcodec != null) return vcodec != "none"

        val resolution = format.resolution?.lowercase().orEmpty()
        if (resolution.isNotBlank() && !resolution.contains("audio")) return true

        val text = listOf(format.quality, format.format, format.formatNote)
            .joinToString(" ")
            .lowercase()

        return !text.contains("audio")
    }

    fun resetDownloadState() {
        _uiState.update {
            it.copy(
                downloadProgress = 0f,
                downloadBytesDownloaded = null,
                downloadTotalBytes = null,
                downloadPhase = DownloadPhase.IDLE,
                downloadStatus = DownloadStatus.PENDING,
                currentDownloadId = null,
                videoInfo = null
            )
        }
    }

    fun refreshDownloads() {
        viewModelScope.launch {
            val files = withContext(Dispatchers.IO) { loadDownloadedFiles() }
            _uiState.update { it.copy(downloadedFiles = files) }
        }
    }

    private fun durationPolicyError(platform: Platform?, duration: String?): String? {
        val seconds = DurationUtils.parseToSeconds(duration) ?: return null
        if (seconds > DownloadLimits.MAX_DURATION_SECONDS) return DownloadLimits.durationExceededMessage()
        if (platform == Platform.TWITCH && seconds > maxTwitchSeconds) return "Twitch videos must be 5 minutes or less."
        return null
    }

    private fun loadDownloadedFiles(): List<DownloadedFile> {
        val app = getApplication<Application>()

        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val projection = arrayOf(
                    MediaStore.Downloads._ID,
                    MediaStore.MediaColumns.DISPLAY_NAME,
                    MediaStore.MediaColumns.MIME_TYPE,
                    MediaStore.MediaColumns.SIZE,
                    MediaStore.MediaColumns.DATE_ADDED,
                    MediaStore.MediaColumns.RELATIVE_PATH
                )

                val relativePrefix = Environment.DIRECTORY_DOWNLOADS + "/SaveVideoz"
                val selection = "${MediaStore.MediaColumns.RELATIVE_PATH} LIKE ?"
                val selectionArgs = arrayOf("$relativePrefix%")
                val sortOrder = "${MediaStore.MediaColumns.DATE_ADDED} DESC"

                val resolver = app.contentResolver
                resolver.query(
                    MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                    projection,
                    selection,
                    selectionArgs,
                    sortOrder
                )?.use { cursor ->
                    val idCol = cursor.getColumnIndexOrThrow(MediaStore.Downloads._ID)
                    val nameCol = cursor.getColumnIndexOrThrow(MediaStore.MediaColumns.DISPLAY_NAME)
                    val mimeCol = cursor.getColumnIndexOrThrow(MediaStore.MediaColumns.MIME_TYPE)
                    val sizeCol = cursor.getColumnIndexOrThrow(MediaStore.MediaColumns.SIZE)
                    val dateCol = cursor.getColumnIndexOrThrow(MediaStore.MediaColumns.DATE_ADDED)

                    val results = ArrayList<DownloadedFile>(cursor.count.coerceAtLeast(0))
                    while (cursor.moveToNext()) {
                        val id = cursor.getLong(idCol)
                        val displayName = cursor.getString(nameCol).orEmpty().ifBlank { "Downloaded file" }
                        val mimeType = cursor.getString(mimeCol)
                        val sizeBytes = cursor.getLong(sizeCol).takeIf { it > 0L }
                        val dateAddedSeconds = cursor.getLong(dateCol).takeIf { it > 0L }
                        val uri = ContentUris.withAppendedId(
                            MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                            id
                        )
                        results.add(
                            DownloadedFile(
                                uriOrPath = uri.toString(),
                                displayName = displayName,
                                mimeType = mimeType,
                                sizeBytes = sizeBytes,
                                dateAddedMillis = dateAddedSeconds?.times(1000L)
                            )
                        )
                    }
                    results
                } ?: emptyList()
            } else {
                val downloadsDir = File(
                    Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                    "SaveVideoz"
                )
                val files = downloadsDir.listFiles()?.toList().orEmpty()
                    .filter { it.isFile }
                    .sortedByDescending { it.lastModified() }
                files.map { file ->
                    DownloadedFile(
                        uriOrPath = file.absolutePath,
                        displayName = file.name,
                        mimeType = null,
                        sizeBytes = file.length().takeIf { it > 0L },
                        dateAddedMillis = file.lastModified().takeIf { it > 0L }
                    )
                }
            }
        } catch (_: SecurityException) {
            emptyList()
        } catch (_: Exception) {
            emptyList()
        }
    }

    private fun notifyDiscordFailure(
        error: String,
        stage: String,
        url: String?,
        platform: Platform?
    ) {
        viewModelScope.launch(Dispatchers.IO) {
            DiscordWebhookNotifier.sendFailureNotification(
                platform = platform?.name,
                url = url,
                error = ErrorMessageUtils.userFacingError(error),
                stage = stage
            )
        }
    }
}
