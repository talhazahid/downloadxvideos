package com.savevideoz.app.util

object DurationUtils {
    fun parseToSeconds(duration: String?): Long? {
        val raw = duration?.trim().orEmpty()
        if (raw.isBlank()) return null

        if (raw.contains(":")) {
            val parts = raw.split(":").map { it.trim() }.filter { it.isNotEmpty() }
            val nums = parts.mapNotNull { it.toLongOrNull() }
            if (nums.size != parts.size) return null
            return when (nums.size) {
                3 -> nums[0] * 3600 + nums[1] * 60 + nums[2]
                2 -> nums[0] * 60 + nums[1]
                1 -> nums[0]
                else -> null
            }
        }

        val h = Regex("(\\d+)h", RegexOption.IGNORE_CASE).find(raw)?.groupValues?.getOrNull(1)?.toLongOrNull() ?: 0L
        val m = Regex("(\\d+)m", RegexOption.IGNORE_CASE).find(raw)?.groupValues?.getOrNull(1)?.toLongOrNull() ?: 0L
        val s = Regex("(\\d+)s", RegexOption.IGNORE_CASE).find(raw)?.groupValues?.getOrNull(1)?.toLongOrNull() ?: 0L
        if (h > 0L || m > 0L || s > 0L) return h * 3600 + m * 60 + s

        return raw.toLongOrNull()
    }
}

