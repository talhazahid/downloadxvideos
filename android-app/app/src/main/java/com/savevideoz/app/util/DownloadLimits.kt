package com.savevideoz.app.util

object DownloadLimits {
    const val MAX_DURATION_SECONDS: Long = 30L * 60L
    const val MAX_FILE_SIZE_BYTES: Long = 300L * 1024L * 1024L

    private const val MAX_DURATION_MINUTES: Long = MAX_DURATION_SECONDS / 60L
    private const val MAX_FILE_SIZE_MB: Long = MAX_FILE_SIZE_BYTES / (1024L * 1024L)

    fun durationExceededMessage(): String =
        "This video is longer than $MAX_DURATION_MINUTES minutes. Please choose a video under $MAX_DURATION_MINUTES minutes."

    fun sizeExceededMessage(): String =
        "This video is larger than $MAX_FILE_SIZE_MB MB. Please choose a video under $MAX_FILE_SIZE_MB MB."
}
