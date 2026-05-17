package com.savevideoz.app.debug

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.savevideoz.app.service.DownloadService

class DebugStartDownloadReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val url = intent.getStringExtra("url")?.trim().orEmpty()
        if (url.isBlank()) return
        DownloadService.startDownload(context.applicationContext, url = url)
    }
}

