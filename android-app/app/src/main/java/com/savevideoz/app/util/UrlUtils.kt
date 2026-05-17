package com.savevideoz.app.util

object UrlUtils {
    private val firstUrlRegex = Regex(
        """https?://[^\s<>"{}|\\^`\[\]]+""",
        RegexOption.IGNORE_CASE
    )
    private val bilibiliShortHostRegex = Regex("""^b\d+\.tv$""", RegexOption.IGNORE_CASE)
    private val tikTokSubdomainRegex = Regex("""^[a-z0-9-]+\.tiktok\.com$""", RegexOption.IGNORE_CASE)

    fun absoluteUrl(pathOrUrl: String, baseUrl: String = "https://twitter.com/"): String {
        val trimmed = pathOrUrl.trim()
        if (trimmed.startsWith("https://", ignoreCase = true) || trimmed.startsWith("http://", ignoreCase = true)) {
            return trimmed
        }

        val base = baseUrl.trim().trimEnd('/')
        val rel = trimmed.trimStart('/')
        return "$base/$rel"
    }

    fun extractFirstUrl(text: String): String? = firstUrlRegex.find(text)?.value

    fun extractHost(url: String): String? {
        val candidate = extractFirstUrl(url.trim()) ?: url.trim()
        val uri = runCatching { java.net.URI(candidate) }.getOrNull() ?: return null
        return uri.host?.trim()?.trim('.')?.lowercase()?.removePrefix("www.")
    }

    fun hostMatches(host: String, domain: String): Boolean {
        val normalizedHost = host.trim().trim('.').lowercase().removePrefix("www.")
        val normalizedDomain = domain.trim().trim('.').lowercase().removePrefix("www.")
        return normalizedHost == normalizedDomain || normalizedHost.endsWith(".$normalizedDomain")
    }

    fun isBilibiliShortHost(host: String): Boolean =
        bilibiliShortHostRegex.matches(host.trim().trim('.').lowercase())

    fun isBilibiliHost(host: String): Boolean =
        hostMatches(host, "bilibili.com") || isBilibiliShortHost(host)

    fun isBilibiliUrl(url: String): Boolean =
        extractHost(url)?.let { isBilibiliHost(it) } == true

    fun isTikTokHost(host: String): Boolean =
        hostMatches(host, "tiktok.com") || hostMatches(host, "tiktokv.com")

    fun isTwitterHost(host: String): Boolean =
        hostMatches(host, "twitter.com") || hostMatches(host, "x.com") || hostMatches(host, "t.co")

    fun isTwitterUrl(url: String): Boolean =
        extractHost(url)?.let { isTwitterHost(it) } == true

    fun isTikTokShortHost(host: String): Boolean {
        val normalized = host.trim().trim('.').lowercase().removePrefix("www.")
        if (normalized == "tiktok.com" || normalized == "m.tiktok.com") return false
        return tikTokSubdomainRegex.matches(normalized)
    }

    fun shouldResolveShareUrl(url: String): Boolean {
        val host = extractHost(url) ?: return false
        val normalized = host.lowercase()
        return isBilibiliShortHost(normalized) ||
            isTikTokShortHost(normalized) ||
            normalized == "t.co" ||
            normalized == "fb.watch" ||
            normalized == "dai.ly" ||
            normalized == "instagr.am"
    }

    fun cleanShareUrl(url: String): String {
        val trimmed = url.trim()
        val uri = runCatching { java.net.URI(trimmed) }.getOrNull() ?: return trimmed
        val host = uri.host?.lowercase().orEmpty()

        // b23.tv resolves to a bilibili.com URL with many tracking params. Keep only the canonical video URL
        // (and the page number if present).
        if (hostMatches(host, "bilibili.com")) {
            val scheme = uri.scheme ?: "https"
            val rawPath = uri.rawPath ?: uri.path.orEmpty()
            val p = Regex("(^|&)p=(\\d+)(?:&|$)").find(uri.rawQuery.orEmpty())?.groupValues?.getOrNull(2)
            val base = "$scheme://${uri.host}$rawPath"
            return if (!p.isNullOrBlank()) "$base?p=$p" else base
        }

        return trimmed
    }

    fun normalizeVideoUrl(input: String): String? {
        val raw = input.trim()
        if (raw.isBlank()) return null

        val candidate = extractFirstUrl(raw) ?: raw
        val noWhitespace = candidate.replace(Regex("\\s+"), "")

        val cleaned = noWhitespace.trimEnd { ch -> ch == '.' || ch == ',' || ch == ')' || ch == '"' || ch == '\'' }
            .takeIf { it.startsWith("http://", ignoreCase = true) || it.startsWith("https://", ignoreCase = true) }
            ?: return null

        return cleanShareUrl(cleaned)
    }
}
