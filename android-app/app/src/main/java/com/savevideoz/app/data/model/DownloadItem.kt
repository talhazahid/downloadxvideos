package com.savevideoz.app.data.model

data class DownloadItem(
    val id: String,
    val title: String,
    val thumbnail: String?,
    val platform: Platform?,
    val filePath: String?,
    val fileSize: String?,
    val downloadedAt: Long,
    val status: DownloadStatus
)

enum class DownloadStatus {
    PENDING,
    DOWNLOADING,
    COMPLETED,
    FAILED
}
