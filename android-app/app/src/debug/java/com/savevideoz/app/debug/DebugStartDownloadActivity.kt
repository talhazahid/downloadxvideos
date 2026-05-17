package com.savevideoz.app.debug

import android.app.Activity
import android.os.Bundle
import com.savevideoz.app.service.DownloadService

class DebugStartDownloadActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val url = intent?.getStringExtra("url").orEmpty()
        if (url.isNotBlank()) {
            DownloadService.startDownload(this, url = url)
        }
        finish()
    }
}

