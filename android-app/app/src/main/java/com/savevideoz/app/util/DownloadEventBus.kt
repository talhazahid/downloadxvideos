package com.savevideoz.app.util

import android.content.Intent
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow

object DownloadEventBus {
    private val _events = MutableSharedFlow<Intent>(
        replay = 0,
        extraBufferCapacity = 64,
        onBufferOverflow = BufferOverflow.DROP_OLDEST
    )
    val events = _events.asSharedFlow()

    private val _latest = MutableStateFlow<Intent?>(null)
    val latest = _latest.asStateFlow()

    fun publish(intent: Intent) {
        _latest.value = intent
        _events.tryEmit(intent)
    }
}

