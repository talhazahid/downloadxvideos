package com.savevideoz.app.data.model

data class DownloadedFile(
    val uriOrPath: String,
    val displayName: String,
    val mimeType: String? = null,
    val sizeBytes: Long? = null,
    val dateAddedMillis: Long? = null
)

