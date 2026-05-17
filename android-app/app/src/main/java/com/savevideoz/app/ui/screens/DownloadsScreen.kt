package com.savevideoz.app.ui.screens

import android.content.ClipData
import android.content.Intent
import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.media.ThumbnailUtils
import android.net.Uri
import android.os.Build
import android.util.Size
import android.text.format.Formatter
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.result.IntentSenderRequest
import androidx.compose.foundation.Image
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.OpenInNew
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.SelectAll
import androidx.compose.material.icons.filled.VideoFile
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.remember
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import com.savevideoz.app.data.model.DownloadedFile
import com.savevideoz.app.util.toShareableUri
import com.savevideoz.app.viewmodel.MainViewModel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@OptIn(ExperimentalMaterial3Api::class, ExperimentalFoundationApi::class)
@Composable
fun DownloadsScreen(
    viewModel: MainViewModel = hiltViewModel(),
    snackbarHostState: SnackbarHostState,
    contentPadding: PaddingValues
) {
    val uiState by viewModel.uiState.collectAsState()
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val selected = remember { mutableStateMapOf<String, Boolean>() }
    val selectionMode = selected.isNotEmpty()
    var pendingDelete by remember { mutableStateOf<List<String>>(emptyList()) }
    var showDeleteDialog by remember { mutableStateOf(false) }

    val deleteRequestLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.StartIntentSenderForResult()
    ) { result ->
        if (result.resultCode == android.app.Activity.RESULT_OK) {
            viewModel.refreshDownloads()
            scope.launch { snackbarHostState.showSnackbar("Deleted") }
        }
    }

    LaunchedEffect(Unit) {
        viewModel.refreshDownloads()
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(contentPadding)
    ) {
        TopAppBar(
            title = {
                Text(
                    text = if (selectionMode) "${selected.size} selected" else "Downloads",
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            },
            navigationIcon = {
                if (selectionMode) {
                    IconButton(onClick = {
                        selected.clear()
                    }) {
                        Icon(Icons.Default.Close, contentDescription = "Clear selection")
                    }
                }
            },
            actions = {
                if (selectionMode) {
                    val allSelected = selected.size == uiState.downloadedFiles.size && uiState.downloadedFiles.isNotEmpty()
                    IconButton(onClick = {
                        if (allSelected) {
                            selected.clear()
                        } else {
                            selected.clear()
                            uiState.downloadedFiles.forEach { selected[it.uriOrPath] = true }
                        }
                    }) {
                        Icon(Icons.Default.SelectAll, contentDescription = "Select all")
                    }
                    IconButton(onClick = {
                        pendingDelete = selected.keys.toList()
                        showDeleteDialog = true
                    }) {
                        Icon(Icons.Default.Delete, contentDescription = "Delete")
                    }
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.background)
        )

        if (uiState.downloadedFiles.isEmpty()) {
            Text(
                text = "No downloads yet.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(16.dp)
            )
            return
        }

        LazyColumn(
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            items(uiState.downloadedFiles, key = { it.uriOrPath }) { item ->
                DownloadRow(
                    item = item,
                    selected = selected[item.uriOrPath] == true,
                    selectionMode = selectionMode,
                    onToggleSelect = {
                        if (selected[item.uriOrPath] == true) selected.remove(item.uriOrPath) else selected[item.uriOrPath] = true
                    },
                    onOpen = {
                        scope.launch {
                            runCatching {
                                val uri = context.toShareableUri(item.uriOrPath)
                                val intent = Intent(Intent.ACTION_VIEW)
                                    .setDataAndType(uri, item.mimeType ?: "video/*")
                                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                                intent.clipData = ClipData.newUri(context.contentResolver, "download", uri)
                                context.startActivity(Intent.createChooser(intent, "Open with"))
                            }.onFailure {
                                snackbarHostState.showSnackbar("Couldn't open file")
                            }
                        }
                    },
                    onShare = {
                        scope.launch {
                            runCatching {
                                val uri = context.toShareableUri(item.uriOrPath)
                                val intent = Intent(Intent.ACTION_SEND)
                                    .setType(item.mimeType ?: "video/*")
                                    .putExtra(Intent.EXTRA_STREAM, uri)
                                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                                intent.clipData = ClipData.newUri(context.contentResolver, "download", uri)
                                context.startActivity(Intent.createChooser(intent, "Share"))
                            }.onFailure {
                                snackbarHostState.showSnackbar("Couldn't share file")
                            }
                        }
                    },
                    onDelete = {
                        pendingDelete = listOf(item.uriOrPath)
                        showDeleteDialog = true
                    }
                )
            }
        }
    }

    if (showDeleteDialog) {
        AlertDialog(
            onDismissRequest = { showDeleteDialog = false },
            title = { Text("Delete") },
            text = {
                Text(
                    if (pendingDelete.size <= 1) "Delete this file?"
                    else "Delete ${pendingDelete.size} files?"
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    showDeleteDialog = false
                    val targets = pendingDelete
                    pendingDelete = emptyList()
                    targets.forEach { selected.remove(it) }

                    scope.launch {
                        val contentUris = targets.mapNotNull { uriOrPath ->
                            val parsed = Uri.parse(uriOrPath)
                            parsed.takeIf { it.scheme == "content" }
                        }

                        // Delete file-path targets directly.
                        val filePaths = targets.filter { Uri.parse(it).scheme != "content" }
                        var deletedCount = 0
                        filePaths.forEach { uriOrPath ->
                            runCatching {
                                val parsed = Uri.parse(uriOrPath)
                                val path = parsed.path ?: uriOrPath
                                if (java.io.File(path).delete()) deletedCount++
                            }
                        }

                        if (contentUris.isNotEmpty()) {
                            runCatching {
                                contentUris.forEach { uri ->
                                    val rows = context.contentResolver.delete(uri, null, null)
                                    if (rows > 0) deletedCount++
                                }
                            }.onFailure { e ->
                                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && e is SecurityException) {
                                    val sender = android.provider.MediaStore.createDeleteRequest(
                                        context.contentResolver,
                                        contentUris
                                    ).intentSender
                                    deleteRequestLauncher.launch(
                                        IntentSenderRequest.Builder(sender).build()
                                    )
                                    return@launch
                                } else {
                                    snackbarHostState.showSnackbar("Couldn't delete some files")
                                }
                            }
                        }

                        viewModel.refreshDownloads()
                        snackbarHostState.showSnackbar("Deleted $deletedCount")
                    }
                }) { Text("Delete") }
            },
            dismissButton = {
                TextButton(onClick = { showDeleteDialog = false }) { Text("Cancel") }
            }
        )
    }
}

@Composable
@OptIn(ExperimentalFoundationApi::class)
private fun DownloadRow(
    item: DownloadedFile,
    selected: Boolean,
    selectionMode: Boolean,
    onToggleSelect: () -> Unit,
    onOpen: () -> Unit,
    onShare: () -> Unit,
    onDelete: () -> Unit
) {
    val context = LocalContext.current
    val thumbnail = rememberDownloadedThumbnail(item.uriOrPath)
    val handleClick = if (selectionMode) onToggleSelect else onOpen

    Card(
        modifier = Modifier
            .fillMaxWidth()
            .combinedClickable(
                onClick = handleClick,
                onLongClick = {
                    onToggleSelect()
                }
            ),
        colors = CardDefaults.cardColors(
            containerColor = if (selected) MaterialTheme.colorScheme.primary.copy(alpha = 0.12f)
            else MaterialTheme.colorScheme.surface
        ),
        elevation = CardDefaults.cardElevation(defaultElevation = 1.dp)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(12.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Surface(
                modifier = Modifier
                    .size(76.dp)
                    .clip(MaterialTheme.shapes.medium)
                    .clickable(onClick = handleClick),
                color = MaterialTheme.colorScheme.surfaceVariant
            ) {
                if (thumbnail != null) {
                    Image(
                        bitmap = thumbnail.asImageBitmap(),
                        contentDescription = null,
                        modifier = Modifier.fillMaxSize()
                    )
                } else {
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            imageVector = Icons.Default.VideoFile,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }

            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = item.displayName,
                    style = MaterialTheme.typography.titleSmall,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.clickable(onClick = handleClick)
                )
                val sizeText = item.sizeBytes?.let { Formatter.formatShortFileSize(context, it) }
                if (sizeText != null) {
                    Spacer(modifier = Modifier.height(2.dp))
                    Text(
                        text = sizeText,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }

            if (!selectionMode) {
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    IconButton(onClick = onOpen) {
                        Icon(imageVector = Icons.Default.OpenInNew, contentDescription = "Open")
                    }
                    IconButton(onClick = onShare) {
                        Icon(imageVector = Icons.Default.Share, contentDescription = "Share")
                    }
                    IconButton(onClick = onDelete) {
                        Icon(imageVector = Icons.Default.Delete, contentDescription = "Delete")
                    }
                }
            } else {
                Box(
                    modifier = Modifier.size(24.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Checkbox(
                        checked = selected,
                        onCheckedChange = { onToggleSelect() }
                    )
                }
            }
        }
    }
}

@Composable
private fun rememberDownloadedThumbnail(uriOrPath: String): Bitmap? {
    val context = LocalContext.current
    val state = remember(uriOrPath) { androidx.compose.runtime.mutableStateOf<Bitmap?>(null) }

    LaunchedEffect(uriOrPath) {
        state.value = withContext(kotlinx.coroutines.Dispatchers.IO) {
            runCatching {
                val parsed = Uri.parse(uriOrPath)
                if (parsed.scheme == "content") {
                    val primary = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        runCatching {
                            context.contentResolver.loadThumbnail(parsed, Size(256, 256), null)
                        }.getOrNull()
                    } else {
                        null
                    }
                    primary ?: extractFrameWithRetriever(context, parsed)
                } else {
                    val path = parsed.path ?: uriOrPath
                    val primary: Bitmap? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        runCatching {
                            ThumbnailUtils.createVideoThumbnail(java.io.File(path), Size(256, 256), null)
                        }.getOrNull()
                    } else {
                        @Suppress("DEPRECATION")
                        ThumbnailUtils.createVideoThumbnail(path, android.provider.MediaStore.Video.Thumbnails.MINI_KIND)
                    }
                    primary ?: extractFrameWithRetriever(context, Uri.fromFile(java.io.File(path)))
                }
            }.getOrNull()
        }
    }

    return state.value
}

private fun extractFrameWithRetriever(context: android.content.Context, uri: Uri): Bitmap? {
    val retriever = MediaMetadataRetriever()
    return try {
        val pfd = context.contentResolver.openFileDescriptor(uri, "r")
        if (pfd != null) {
            retriever.setDataSource(pfd.fileDescriptor)
            pfd.close()
            retriever.getFrameAtTime(0, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
        } else {
            retriever.setDataSource(context, uri)
            retriever.getFrameAtTime(0, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
        }
    } catch (_: Exception) {
        null
    } finally {
        runCatching { retriever.release() }
    }
}
