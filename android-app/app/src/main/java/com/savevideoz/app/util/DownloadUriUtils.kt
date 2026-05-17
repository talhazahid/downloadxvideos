package com.savevideoz.app.util

import android.content.Context
import android.net.Uri
import androidx.core.content.FileProvider
import java.io.File

fun Context.toShareableUri(uriOrPath: String): Uri {
    val parsed = Uri.parse(uriOrPath)
    if (parsed.scheme == "content") return parsed

    val filePath = when (parsed.scheme) {
        "file" -> parsed.path
        null -> uriOrPath
        else -> uriOrPath
    }

    val file = File(filePath ?: uriOrPath)
    return FileProvider.getUriForFile(this, "${packageName}.provider", file)
}

