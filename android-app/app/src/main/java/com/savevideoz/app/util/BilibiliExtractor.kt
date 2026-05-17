package com.savevideoz.app.util

import okhttp3.ResponseBody
import org.json.JSONObject

data class BilibiliVideoInfo(
    val bvid: String,
    val title: String,
    val thumbnailUrl: String?,
    val durationSeconds: Long,
    val cid: String
)

data class BilibiliPlayUrl(
    val urls: List<String>,
    val sizeBytes: Long?
)

object BilibiliExtractor {
    fun extractBvid(url: String): String? {
        val normalized = UrlUtils.normalizeVideoUrl(url) ?: url.trim()
        val path = runCatching { java.net.URI(normalized).path.orEmpty() }.getOrDefault("")
        val match = Regex("/video/(BV[0-9A-Za-z]+)").find(path)?.groupValues?.getOrNull(1)
        if (!match.isNullOrBlank()) return match
        val query = runCatching { java.net.URI(normalized).rawQuery.orEmpty() }.getOrDefault("")
        return Regex("(^|&)bvid=(BV[0-9A-Za-z]+)(&|$)").find(query)?.groupValues?.getOrNull(2)
    }

    fun extractPage(url: String): Int {
        val normalized = UrlUtils.normalizeVideoUrl(url) ?: url.trim()
        val query = runCatching { java.net.URI(normalized).rawQuery.orEmpty() }.getOrDefault("")
        return Regex("(^|&)p=(\\d+)(?:&|$)").find(query)?.groupValues?.getOrNull(2)?.toIntOrNull()
            ?.takeIf { it >= 1 }
            ?: 1
    }

    fun parseView(body: ResponseBody, page: Int): BilibiliVideoInfo {
        val json = JSONObject(body.string())
        val code = json.optInt("code", -1)
        if (code != 0) {
            throw IllegalStateException(json.optString("message").ifBlank { "Bilibili error ($code)" })
        }
        val data = json.getJSONObject("data")
        val bvid = data.optString("bvid").ifBlank { throw IllegalStateException("Missing bvid") }
        val title = data.optString("title").ifBlank { "Bilibili Video" }
        val pic = data.optString("pic").takeIf { it.isNotBlank() }
        val duration = data.optLong("duration", 0L)
        val cidFromTop = data.optLong("cid", 0L).takeIf { it > 0L }?.toString()

        val pages = data.optJSONArray("pages")
        val cidFromPage = if (pages != null && page >= 1 && page <= pages.length()) {
            pages.optJSONObject(page - 1)?.optLong("cid", 0L)?.takeIf { it > 0L }?.toString()
        } else null

        val cid = cidFromPage ?: cidFromTop ?: throw IllegalStateException("Missing cid")

        return BilibiliVideoInfo(
            bvid = bvid,
            title = title,
            thumbnailUrl = pic,
            durationSeconds = duration,
            cid = cid
        )
    }

    fun parsePlayUrl(body: ResponseBody): BilibiliPlayUrl {
        val json = JSONObject(body.string())
        val code = json.optInt("code", -1)
        if (code != 0) {
            throw IllegalStateException(json.optString("message").ifBlank { "Bilibili error ($code)" })
        }
        val data = json.getJSONObject("data")
        val durl = data.optJSONArray("durl") ?: throw IllegalStateException("Missing play urls")
        val first = durl.optJSONObject(0) ?: throw IllegalStateException("Missing play url")
        val url = first.optString("url").ifBlank { throw IllegalStateException("Missing play url") }
        val size = first.optLong("size", -1L).takeIf { it > 0L }
        val backups = first.optJSONArray("backup_url")
        val urls = buildList {
            add(url)
            if (backups != null) {
                for (i in 0 until backups.length()) {
                    val candidate = backups.optString(i).orEmpty()
                    if (candidate.isNotBlank()) add(candidate)
                }
            }
        }.distinct()

        return BilibiliPlayUrl(urls = urls, sizeBytes = size)
    }
}
