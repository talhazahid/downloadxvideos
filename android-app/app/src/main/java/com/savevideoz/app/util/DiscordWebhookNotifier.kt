package com.savevideoz.app.util

import android.util.Log
import com.savevideoz.app.BuildConfig
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject

object DiscordWebhookNotifier {
    private const val TAG = "DiscordWebhook"
    private val client = OkHttpClient()
    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    fun sendFailureNotification(
        platform: String?,
        url: String?,
        error: String,
        stage: String
    ) {
        val webhook = BuildConfig.DISCORD_WEBHOOK_URL
        if (webhook.isBlank()) return

        val safeUrl = url?.takeIf { it.isNotBlank() } ?: "Unknown"
        val safePlatform = platform?.takeIf { it.isNotBlank() } ?: "Unknown"

        val embed = JSONObject()
            .put("title", "Video Fetch Failed")
            .put("color", 15158332)
            .put(
                "fields",
                org.json.JSONArray()
                    .put(JSONObject().put("name", "Platform").put("value", safePlatform).put("inline", false))
                    .put(JSONObject().put("name", "URL").put("value", safeUrl).put("inline", false))
                    .put(JSONObject().put("name", "Stage").put("value", stage).put("inline", false))
                    .put(JSONObject().put("name", "Error").put("value", error).put("inline", false))
            )

        val payload = JSONObject()
            .put("content", "@everyone Video fetch failed")
            .put("embeds", org.json.JSONArray().put(embed))

        val body = payload.toString().toRequestBody(jsonMediaType)
        val request = Request.Builder()
            .url(webhook)
            .post(body)
            .build()

        runCatching {
            client.newCall(request).execute().use { response ->
                if (!response.isSuccessful) {
                    Log.w(TAG, "Webhook failed: ${response.code}")
                }
            }
        }.onFailure { e ->
            Log.w(TAG, "Webhook error: ${e.message}")
        }
    }
}
