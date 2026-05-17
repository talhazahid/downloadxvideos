package com.savevideoz.app

import android.app.Application
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import dagger.hilt.android.HiltAndroidApp
import com.google.android.gms.ads.MobileAds
import com.savevideoz.app.service.DownloadService
import com.savevideoz.app.util.DownloadEventBus

@HiltAndroidApp
class SaveVideozApp : Application() {

    private val downloadReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent != null) DownloadEventBus.publish(intent)
        }
    }

    override fun onCreate() {
        super.onCreate()
        MobileAds.initialize(this)
        val filter = IntentFilter().apply {
            addAction(DownloadService.ACTION_DOWNLOAD_STARTED)
            addAction(DownloadService.ACTION_DOWNLOAD_PROGRESS)
            addAction(DownloadService.ACTION_DOWNLOAD_COMPLETED)
            addAction(DownloadService.ACTION_DOWNLOAD_FAILED)
            addAction(DownloadService.ACTION_DOWNLOAD_CANCELED)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(downloadReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            registerReceiver(downloadReceiver, filter)
        }
    }

    override fun onTerminate() {
        runCatching { unregisterReceiver(downloadReceiver) }
        super.onTerminate()
    }
}
