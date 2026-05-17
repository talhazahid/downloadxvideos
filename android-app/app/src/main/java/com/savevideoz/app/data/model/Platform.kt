package com.savevideoz.app.data.model

import androidx.compose.ui.graphics.Color
import com.savevideoz.app.util.UrlUtils

enum class Platform(
    val displayName: String,
    val icon: String,
    val primaryColor: Color,
    val urlPatterns: List<String>
) {
    INSTAGRAM(
        displayName = "Instagram",
        icon = "instagram",
        primaryColor = Color(0xFFE4405F),
        urlPatterns = listOf("instagram.com", "instagr.am")
    ),
    FACEBOOK(
        displayName = "Facebook",
        icon = "facebook",
        primaryColor = Color(0xFF1877F2),
        urlPatterns = listOf("facebook.com", "fb.watch", "fb.com")
    ),
    TWITTER(
        displayName = "Twitter/X",
        icon = "twitter",
        primaryColor = Color(0xFF000000),
        urlPatterns = listOf("twitter.com", "x.com", "t.co")
    ),
    LINKEDIN(
        displayName = "LinkedIn",
        icon = "linkedin",
        primaryColor = Color(0xFF0A66C2),
        urlPatterns = listOf("linkedin.com")
    ),
    TWITCH(
        displayName = "Twitch",
        icon = "twitch",
        primaryColor = Color(0xFF9146FF),
        urlPatterns = listOf("twitch.tv", "clips.twitch.tv")
    ),
    BILIBILI(
        displayName = "Bilibili",
        icon = "bilibili",
        primaryColor = Color(0xFF00A1D6),
        urlPatterns = listOf("bilibili.com", "b23.tv")
    ),
    DAILYMOTION(
        displayName = "Dailymotion",
        icon = "dailymotion",
        primaryColor = Color(0xFF00D2F3),
        urlPatterns = listOf("dailymotion.com", "dai.ly")
    );

    companion object {
        fun fromUrl(url: String): Platform? {
            val normalized = UrlUtils.normalizeVideoUrl(url) ?: url.trim()
            val host = UrlUtils.extractHost(normalized)
            if (!host.isNullOrBlank()) {
                return if (UrlUtils.isTwitterHost(host)) TWITTER else null
            }

            val lowercaseUrl = normalized.lowercase()
            return if (lowercaseUrl.contains("twitter.com") || lowercaseUrl.contains("x.com")) TWITTER else null
        }
    }
}
