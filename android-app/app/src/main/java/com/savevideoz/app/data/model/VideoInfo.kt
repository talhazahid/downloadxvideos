package com.savevideoz.app.data.model

import com.google.gson.annotations.SerializedName

data class VideoInfoRequest(
    val url: String
)

data class VideoInfoResponse(
    val success: Boolean? = null,
    val title: String? = null,
    val thumbnail: String? = null,
    val duration: String? = null,
    val formats: List<VideoFormat>? = null,
    val platform: String? = null,
    val error: String? = null
)

data class VideoFormat(
    @SerializedName("format_id")
    val formatId: String,
    val ext: String? = null,
    val format: String? = null,
    val quality: String? = null,
    val resolution: String? = null,
    val filesize: Long? = null,
    @SerializedName("format_note")
    val formatNote: String? = null,
    val vcodec: String? = null,
    val acodec: String? = null,
    @SerializedName("direct_url")
    val directUrl: String? = null
)

data class DownloadRequest(
    val url: String,
    @SerializedName("format_id")
    val formatId: String? = null,
    val quality: String? = null,
    @SerializedName("direct_url")
    val directUrl: String? = null,
    val async: Boolean? = null
)

data class DownloadResponse(
    val success: Boolean,
    val downloadId: String? = null,
    @SerializedName("downloadUrl")
    val downloadUrl: String? = null,
    val filename: String? = null,
    val title: String? = null,
    val thumbnail: String? = null,
    // Server currently returns `size`/`size_bytes`, but keep `filesize` for compatibility.
    @SerializedName("size")
    val size: String? = null,
    @SerializedName("size_bytes")
    val sizeBytes: Long? = null,
    val filesize: String? = null,
    val error: String? = null
)

data class DownloadProgress(
    val progress: Float,
    val status: String,
    val downloadId: String? = null
)

data class HealthResponse(
    val status: String,
    val uptime: Long? = null,
    @SerializedName("yt_dlp_version")
    val ytDlpVersion: String? = null
)
