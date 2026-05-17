package com.savevideoz.app.util

object ErrorMessageUtils {
    private const val GENERIC_MESSAGE = "Something went wrong. Please try again."
    private const val X_UNAVAILABLE_MESSAGE =
        "This X post is unavailable or restricted (private, deleted, age- or region-limited). Please try another public post."
    private const val RESTRICTION_MESSAGE =
        "This video is private or requires login. For your security, SaveVideoz doesn't support custom logins. Please open it in the official app or try another public link."

    private val durationLimitRegex = Regex(
        "(\\b30\\s*min(ute)?s?\\b|\\b1800\\s*(s|sec|secs|second|seconds)\\b|30åˆ†é’Ÿ)",
        RegexOption.IGNORE_CASE
    )

    private val sizeLimitRegex = Regex(
        "(\\b300\\s*m(i)?b\\b|\\b314572800\\b|payload\\s*too\\s*large|request\\s*entity\\s*too\\s*large|entity\\s*too\\s*large|file\\s*too\\s*large|content[-\\s]*length|http\\s*413\\b|\\b413\\b)",
        RegexOption.IGNORE_CASE
    )

    private val restrictionHints = listOf(
        "login required",
        "cookie",
        "cookies",
        "private",
        "restricted",
        "not available",
        "unavailable",
        "forbidden",
        "permission",
        "access denied",
        "not authorized",
        "unauthorized",
        "age",
        "region",
        "geo",
        "blocked",
        "tombstone",
        "tweettombstone",
        "empty media response",
        // Bilibili often returns Chinese messages for invisible/unavailable videos.
        "ç¨¿ä»¶ä¸å¯è§",
        "ç¨¿ä»¶ä¸å­˜åœ¨",
        "ç¨¿ä»¶å·²åˆ é™¤"
    )

    private val restrictionHttpCodes = setOf(401, 403, 429, 451)
    private val restrictionHttpRegex = Regex("http\\s*(401|403|429|451)", RegexOption.IGNORE_CASE)
    private val cjkRegex = Regex("[\\p{IsHan}\\p{IsHiragana}\\p{IsKatakana}\\p{IsHangul}]")

    fun userFacingError(message: String?, httpCode: Int? = null): String {
        val raw = message?.trim().orEmpty()
        if (raw.isBlank()) return GENERIC_MESSAGE

        val lower = raw.lowercase()

        // Prefer showing explicit app limits over generic restriction messages.
        if (durationLimitRegex.containsMatchIn(raw)) {
            return DownloadLimits.durationExceededMessage()
        }
        if (httpCode == 413 || sizeLimitRegex.containsMatchIn(lower)) {
            return DownloadLimits.sizeExceededMessage()
        }

        val isRestricted = (httpCode != null && httpCode in restrictionHttpCodes) ||
            restrictionHttpRegex.containsMatchIn(lower) ||
            restrictionHints.any { lower.contains(it) } ||
            // If the upstream platform returns a non-English/CJK error (e.g., "ç¨¿ä»¶ä¸å¯è§"),
            // avoid showing raw text and use a consistent English message.
            cjkRegex.containsMatchIn(raw)

        return if (isRestricted) RESTRICTION_MESSAGE else raw
    }

    fun isRestrictionMessage(message: String?): Boolean {
        return message != null && message.trim() == RESTRICTION_MESSAGE
    }

    fun xUnavailableMessage(): String = X_UNAVAILABLE_MESSAGE
}
