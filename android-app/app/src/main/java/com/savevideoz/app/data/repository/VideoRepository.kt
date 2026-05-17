package com.savevideoz.app.data.repository

import com.savevideoz.app.data.api.VideoApiService
import com.savevideoz.app.data.model.*
import com.savevideoz.app.util.ErrorMessageUtils
import com.savevideoz.app.util.UrlUtils
import com.savevideoz.app.util.TwitterExtractor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOn
import okhttp3.ResponseBody
import org.json.JSONObject
import javax.inject.Inject
import javax.inject.Singleton

sealed class Result<out T> {
    data class Success<T>(val data: T) : Result<T>()
    data class Error(val message: String, val code: Int? = null) : Result<Nothing>()
    data object Loading : Result<Nothing>()
}

@Singleton
class VideoRepository @Inject constructor(
    private val apiService: VideoApiService
) {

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

    private fun parseErrorMessage(response: retrofit2.Response<*>): String? {
        val raw = response.errorBody()?.string()?.trim().orEmpty()
        if (raw.isBlank()) return null
        return try {
            val json = JSONObject(raw)
            json.optString("error").ifBlank { raw }
        } catch (_: Exception) {
            raw
        }
    }

    suspend fun checkHealth(): Result<Unit> {
        return Result.Success(Unit)
    }

    suspend fun getVideoInfo(url: String): Result<VideoInfoResponse> {
        return try {
            val resolvedUrl = resolveShareUrl(url)

            if (!UrlUtils.isTwitterUrl(resolvedUrl)) {
                return Result.Error("Only public X/Twitter links are supported.")
            }

            val tweetId = TwitterExtractor.extractTweetId(resolvedUrl)
                ?: return Result.Error("Invalid Twitter/X link.")

            val primaryUrl = TwitterExtractor.buildSyndicationUrl(tweetId, includeToken = true)
            val primaryResp = apiService.getByUrl(primaryUrl)
            val response = if (!primaryResp.isSuccessful) {
                apiService.getByUrl(TwitterExtractor.buildSyndicationUrl(tweetId, includeToken = false))
            } else {
                primaryResp
            }

            if (response.isSuccessful && response.body() != null) {
                val json = TwitterExtractor.parseTweetJson(response.body()!!)
                val info = TwitterExtractor.extractVideoInfo(json)
                    ?: return Result.Error(ErrorMessageUtils.xUnavailableMessage())

                val mp4Variants = info.variants.filter { it.contentType?.contains("mp4", ignoreCase = true) == true }
                val variants = if (mp4Variants.isNotEmpty()) mp4Variants else info.variants
                val sorted = variants.sortedWith(compareByDescending { it.bitrate ?: -1 })
                val formats = sorted.map { variant ->
                    val bitrate = variant.bitrate
                    VideoFormat(
                        formatId = bitrate?.toString() ?: "mp4",
                        ext = "mp4",
                        format = "mp4",
                        quality = bitrate?.let { "${it / 1000} kbps" },
                        resolution = null,
                        filesize = null,
                        formatNote = null,
                        vcodec = "h264",
                        acodec = "aac",
                        directUrl = variant.url
                    )
                }

                Result.Success(
                    VideoInfoResponse(
                        success = true,
                        title = info.title,
                        thumbnail = info.thumbnailUrl,
                        duration = info.durationMillis?.let { formatDurationSeconds(it / 1000L) },
                        formats = formats,
                        platform = "Twitter/X",
                        error = null
                    )
                )
            } else {
                Result.Error(parseErrorMessage(response) ?: "Twitter request failed (HTTP ${response.code()})", response.code())
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }

    private fun formatDurationSeconds(seconds: Long): String {
        val s = seconds.coerceAtLeast(0L)
        val h = s / 3600
        val m = (s % 3600) / 60
        val sec = s % 60
        return if (h > 0) "%d:%02d:%02d".format(h, m, sec) else "%d:%02d".format(m, sec)
    }

    suspend fun startDownload(
        url: String,
        formatId: String? = null,
        quality: String? = null,
        directUrl: String? = null
    ): Result<DownloadResponse> {
        return Result.Error("Direct downloads are handled on device.")
    }

    fun observeDownloadProgress(downloadId: String): Flow<Result<DownloadProgress>> = flow {
        while (true) {
            try {
                val response = apiService.getDownloadProgress(downloadId)
                if (response.isSuccessful && response.body() != null) {
                    val progress = response.body()!!
                    emit(Result.Success(progress))
                    if (progress.status == "completed" || progress.status == "error") {
                        break
                    }
                }
            } catch (e: Exception) {
                emit(Result.Error(e.message ?: "Error tracking progress"))
                break
            }
            kotlinx.coroutines.delay(1000)
        }
    }.flowOn(Dispatchers.IO)

    suspend fun downloadFile(
        downloadId: String,
        filename: String
    ): Result<ResponseBody> {
        return try {
            val response = apiService.downloadFile(downloadId, filename)
            if (response.isSuccessful && response.body() != null) {
                Result.Success(response.body()!!)
            } else {
                Result.Error("Download failed", response.code())
            }
        } catch (e: Exception) {
            Result.Error(e.message ?: "Network error")
        }
    }
}
