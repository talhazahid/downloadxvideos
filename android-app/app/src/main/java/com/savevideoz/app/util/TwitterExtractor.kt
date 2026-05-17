package com.savevideoz.app.util

import okhttp3.ResponseBody
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.floor

data class TwitterVideoVariant(
    val url: String,
    val bitrate: Int? = null,
    val contentType: String? = null
)

data class TwitterVideoInfo(
    val title: String,
    val thumbnailUrl: String?,
    val durationMillis: Long?,
    val variants: List<TwitterVideoVariant>
)

object TwitterExtractor {
    private val statusRegex = Regex("""/status(?:es)?/(\d+)""", RegexOption.IGNORE_CASE)

    fun extractTweetId(url: String): String? {
        val normalized = UrlUtils.normalizeVideoUrl(url) ?: url.trim()
        val path = runCatching { java.net.URI(normalized).path }.getOrNull().orEmpty()
        return statusRegex.find(path)?.groupValues?.getOrNull(1)
    }

    fun buildSyndicationUrl(tweetId: String, includeToken: Boolean = true): String {
        val base = "https://cdn.syndication.twimg.com/tweet-result"
        return if (includeToken) {
            val token = generateToken(tweetId)
            "$base?id=$tweetId&lang=en&token=$token"
        } else {
            "$base?id=$tweetId&lang=en"
        }
    }

    fun parseTweetJson(body: ResponseBody): JSONObject {
        val raw = body.string()
        return JSONObject(raw)
    }

    fun extractVideoInfo(json: JSONObject): TwitterVideoInfo? {
        val mediaDetails = json.optJSONArray("mediaDetails")
            ?: json.optJSONObject("quoted_tweet")?.optJSONArray("mediaDetails")
            ?: json.optJSONObject("retweeted_tweet")?.optJSONArray("mediaDetails")

        val text = json.optString("text").orEmpty().ifBlank { "Twitter Video" }
        if (mediaDetails == null || mediaDetails.length() == 0) return null

        for (i in 0 until mediaDetails.length()) {
            val item = mediaDetails.optJSONObject(i) ?: continue
            val type = item.optString("type")
            if (type != "video" && type != "animated_gif") continue

            val videoInfo = item.optJSONObject("video_info") ?: continue
            val variantsArray = videoInfo.optJSONArray("variants") ?: JSONArray()
            val variants = ArrayList<TwitterVideoVariant>(variantsArray.length())

            for (v in 0 until variantsArray.length()) {
                val vObj = variantsArray.optJSONObject(v) ?: continue
                val url = vObj.optString("url").orEmpty()
                if (!url.startsWith("http", ignoreCase = true)) continue
                val contentType = vObj.optString("content_type").orEmpty().ifBlank { null }
                val bitrate = vObj.optInt("bitrate").takeIf { it > 0 }
                variants.add(
                    TwitterVideoVariant(
                        url = url,
                        bitrate = bitrate,
                        contentType = contentType
                    )
                )
            }

            val thumbnail = item.optString("media_url_https").ifBlank {
                item.optString("media_url").ifBlank { null }
            }
            val durationMillis = videoInfo.optLong("duration_millis").takeIf { it > 0L }

            if (variants.isNotEmpty()) {
                return TwitterVideoInfo(
                    title = text,
                    thumbnailUrl = thumbnail,
                    durationMillis = durationMillis,
                    variants = variants
                )
            }
        }

        return null
    }

    private fun generateToken(tweetId: String): String {
        val id = tweetId.toDoubleOrNull() ?: return tweetId
        val value = (id / 1e15) * Math.PI
        val base36 = doubleToBase36(value)
        return base36.replace(Regex("(0+|\\.)"), "")
    }

    private fun doubleToBase36(value: Double): String {
        val integerPart = floor(value).toLong()
        val fractionalPart = value - integerPart
        val intStr = integerPart.toString(36)
        if (fractionalPart <= 0.0) return intStr

        var frac = fractionalPart
        val sb = StringBuilder()
        var count = 0
        while (frac > 0.0 && count < 12) {
            frac *= 36.0
            val digit = floor(frac).toInt().coerceIn(0, 35)
            sb.append("0123456789abcdefghijklmnopqrstuvwxyz"[digit])
            frac -= digit
            count++
        }

        return "$intStr.${sb}"
    }
}
