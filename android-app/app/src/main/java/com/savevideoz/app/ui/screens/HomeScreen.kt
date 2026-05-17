package com.savevideoz.app.ui.screens

import android.app.Activity
import android.content.ClipData
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.*
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import com.savevideoz.app.data.model.DownloadStatus
import com.savevideoz.app.ui.components.*
import com.savevideoz.app.ui.theme.*
import com.savevideoz.app.util.ErrorMessageUtils
import com.savevideoz.app.util.UrlUtils
import com.savevideoz.app.util.toShareableUri
import com.savevideoz.app.viewmodel.MainViewModel
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(
    viewModel: MainViewModel = hiltViewModel(),
    snackbarHostState: SnackbarHostState,
    contentPadding: PaddingValues
) {
    val uiState by viewModel.uiState.collectAsState()
    val scrollState = rememberScrollState()
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var pendingDeletePath by remember { mutableStateOf<String?>(null) }
    var showDeleteDialog by remember { mutableStateOf(false) }
    var showRestrictionDialog by remember { mutableStateOf(false) }

    val deleteRequestLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.StartIntentSenderForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK) {
            viewModel.refreshDownloads()
            viewModel.resetDownloadState()
            scope.launch { snackbarHostState.showSnackbar("Deleted") }
        }
    }

    // Show error snackbar
    LaunchedEffect(uiState.error) {
        uiState.error?.let { error ->
            if (ErrorMessageUtils.isRestrictionMessage(error)) {
                showRestrictionDialog = true
                viewModel.clearError()
                return@LaunchedEffect
            }
            snackbarHostState.showSnackbar(
                message = error,
                duration = SnackbarDuration.Short
            )
            viewModel.clearError()
        }
    }

    // Show success snackbar
    LaunchedEffect(uiState.successMessage) {
        uiState.successMessage?.let { message ->
            snackbarHostState.showSnackbar(
                message = message,
                duration = SnackbarDuration.Short
            )
            viewModel.clearSuccessMessage()
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(contentPadding)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f)
                .verticalScroll(scrollState)
        ) {
            // Header with gradient
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(
                        brush = Brush.verticalGradient(
                            colors = listOf(BrandPrimary, BrandSecondary)
                        )
                    )
                    .padding(horizontal = 20.dp, vertical = 20.dp)
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = "Video Downloader",
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.Bold,
                        color = Color.White
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = "Download public X/Twitter videos",
                        style = MaterialTheme.typography.bodySmall,
                        color = Color.White.copy(alpha = 0.9f),
                        textAlign = TextAlign.Center
                    )
                }
            }

            // Content
            Column(
                modifier = Modifier.padding(20.dp)
            ) {
                // URL Input
                UrlInputField(
                    value = uiState.urlInput,
                    onValueChange = { viewModel.updateUrl(it) },
                    onClear = { viewModel.clearUrl() },
                    onPaste = { /* handled in component */ },
                    enabled = !uiState.isLoading && uiState.downloadStatus != DownloadStatus.DOWNLOADING
                )

                Spacer(modifier = Modifier.height(16.dp))

                // Helper to get full thumbnail URL
                val thumbnailUrl = uiState.videoInfo?.thumbnail?.let { thumb ->
                    UrlUtils.absoluteUrl(thumb)
                }

                // Check if download is active (in progress, completed, or failed)
                val isDownloadActive = uiState.downloadStatus == DownloadStatus.DOWNLOADING ||
                        uiState.downloadStatus == DownloadStatus.COMPLETED ||
                        uiState.downloadStatus == DownloadStatus.FAILED

                val completedFilePath = if (uiState.downloadStatus == DownloadStatus.COMPLETED) {
                    uiState.recentDownloads.firstOrNull()?.filePath?.takeIf { it.isNotBlank() }
                } else {
                    null
                }
                val completedMimeType = completedFilePath?.let { path ->
                    uiState.downloadedFiles.firstOrNull { it.uriOrPath == path }?.mimeType
                } ?: "video/*"

                val openAction = completedFilePath?.let { path ->
                    {
                        scope.launch {
                            runCatching {
                                val uri = context.toShareableUri(path)
                                val intent = Intent(Intent.ACTION_VIEW)
                                    .setDataAndType(uri, completedMimeType)
                                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                                intent.clipData = ClipData.newUri(context.contentResolver, "download", uri)
                                context.startActivity(Intent.createChooser(intent, "Open with"))
                            }.onFailure {
                                snackbarHostState.showSnackbar("Couldn't open file")
                            }
                        }
                        Unit
                    }
                }

                val shareAction = completedFilePath?.let { path ->
                    {
                        scope.launch {
                            runCatching {
                                val uri = context.toShareableUri(path)
                                val intent = Intent(Intent.ACTION_SEND)
                                    .setType(completedMimeType)
                                    .putExtra(Intent.EXTRA_STREAM, uri)
                                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                                intent.clipData = ClipData.newUri(context.contentResolver, "download", uri)
                                context.startActivity(Intent.createChooser(intent, "Share"))
                            }.onFailure {
                                snackbarHostState.showSnackbar("Couldn't share file")
                            }
                        }
                        Unit
                    }
                }

                val deleteAction = completedFilePath?.let { path ->
                    {
                        pendingDeletePath = path
                        showDeleteDialog = true
                    }
                }

                // Show video info card OR download progress card (never both)
                AnimatedContent(
                    targetState = when {
                        isDownloadActive -> "download"
                        uiState.videoInfo != null -> "info"
                        else -> "button"
                    },
                    transitionSpec = {
                        fadeIn() + slideInVertically() togetherWith fadeOut() + slideOutVertically()
                    },
                    label = "content_transition"
                ) { state ->
                    when (state) {
                        "download" -> {
                            Column {
                                DownloadProgressCard(
                                    title = uiState.videoInfo?.title ?: "Video",
                                    thumbnail = thumbnailUrl,
                                    progress = uiState.downloadProgress,
                                    bytesDownloaded = uiState.downloadBytesDownloaded,
                                    totalBytes = uiState.downloadTotalBytes,
                                    phase = uiState.downloadPhase,
                                    status = uiState.downloadStatus,
                                    onCancel = { viewModel.cancelDownload() },
                                    onRetry = { viewModel.startDownload() },
                                    onOpen = openAction,
                                    onShare = shareAction,
                                    onDelete = deleteAction
                                )

                                // New download button after completion
                                if (uiState.downloadStatus == DownloadStatus.COMPLETED) {
                                    Spacer(modifier = Modifier.height(12.dp))
                                    OutlinedButton(
                                        onClick = {
                                            viewModel.clearUrl()
                                            viewModel.resetDownloadState()
                                        },
                                        modifier = Modifier.fillMaxWidth(),
                                        shape = RoundedCornerShape(12.dp)
                                    ) {
                                        Icon(
                                            imageVector = Icons.Default.Add,
                                            contentDescription = null
                                        )
                                        Spacer(modifier = Modifier.width(8.dp))
                                        Text("Download Another Video")
                                    }
                                }
                            }
                        }
                        "info" -> {
                            VideoInfoCard(
                                title = uiState.videoInfo?.title ?: "Video",
                                thumbnail = thumbnailUrl,
                                duration = uiState.videoInfo?.duration,
                                platform = uiState.videoInfo?.platform,
                                onDownload = { viewModel.startDownload() },
                                isLoading = false
                            )
                        }
                        else -> {
                            Column(modifier = Modifier.fillMaxWidth()) {
                                GradientButton(
                                    text = "Download Video",
                                    onClick = { viewModel.downloadVideo() },
                                    modifier = Modifier.fillMaxWidth(),
                                    enabled = uiState.urlInput.isNotBlank(),
                                    isLoading = uiState.isLoading
                                )

                                Spacer(modifier = Modifier.height(8.dp))
                                Text(
                                    text = "Only public X/Twitter posts are supported.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    textAlign = TextAlign.Center,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 8.dp)
                                )
                            }
                        }
                    }
                }

                Spacer(modifier = Modifier.height(32.dp))

                HowToDownloadSection()

                Spacer(modifier = Modifier.height(32.dp))
                AdmobBanner(modifier = Modifier.fillMaxWidth())
                Spacer(modifier = Modifier.height(24.dp))
            }
        }

        Spacer(modifier = Modifier.height(12.dp))
        Spacer(modifier = Modifier.height(8.dp))
    }

    if (showDeleteDialog) {
        AlertDialog(
            onDismissRequest = { showDeleteDialog = false },
            title = { Text("Delete") },
            text = { Text("Delete this file?") },
            confirmButton = {
                TextButton(onClick = {
                    val target = pendingDeletePath
                    showDeleteDialog = false
                    pendingDeletePath = null

                    if (target != null) {
                        scope.launch {
                            val parsed = Uri.parse(target)
                            val contentUri = parsed.takeIf { it.scheme == "content" }

                            if (contentUri != null) {
                                runCatching {
                                    val rows = context.contentResolver.delete(contentUri, null, null)
                                    if (rows > 0) {
                                        viewModel.refreshDownloads()
                                        viewModel.resetDownloadState()
                                        snackbarHostState.showSnackbar("Deleted")
                                    } else {
                                        snackbarHostState.showSnackbar("Couldn't delete file")
                                    }
                                }.onFailure { e ->
                                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && e is SecurityException) {
                                        val sender = MediaStore.createDeleteRequest(
                                            context.contentResolver,
                                            listOf(contentUri)
                                        ).intentSender
                                        deleteRequestLauncher.launch(
                                            IntentSenderRequest.Builder(sender).build()
                                        )
                                    } else {
                                        snackbarHostState.showSnackbar("Couldn't delete file")
                                    }
                                }
                            } else {
                                val path = parsed.path ?: target
                                val deleted = runCatching { java.io.File(path).delete() }.getOrDefault(false)
                                viewModel.refreshDownloads()
                                if (deleted) {
                                    viewModel.resetDownloadState()
                                    snackbarHostState.showSnackbar("Deleted")
                                } else {
                                    snackbarHostState.showSnackbar("Couldn't delete file")
                                }
                            }
                        }
                    }
                }) { Text("Delete") }
            },
            dismissButton = {
                TextButton(onClick = { showDeleteDialog = false }) { Text("Cancel") }
            }
        )
    }

    if (showRestrictionDialog) {
        PrivateVideoDialog(
            onDismiss = { showRestrictionDialog = false }
        )
    }
}

@Composable
private fun HowToDownloadSection() {
    Text(
        text = "How to Download",
        style = MaterialTheme.typography.titleMedium,
        fontWeight = FontWeight.SemiBold
    )
    Spacer(modifier = Modifier.height(12.dp))

    val steps = listOf(
        "Tap Share on X (Twitter), then Copy Link.",
        "Paste the tweet link into the app."
    )

    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        steps.forEachIndexed { index, text ->
            StepRow(
                number = index + 1,
                text = text,
                isDone = index == steps.lastIndex
            )
        }
    }
}

@Composable
private fun StepRow(
    number: Int,
    text: String,
    isDone: Boolean
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Box(
            modifier = Modifier
                .size(28.dp)
                .clip(RoundedCornerShape(14.dp))
                .background(
                    if (isDone) SuccessGreen.copy(alpha = 0.15f)
                    else BrandPrimary.copy(alpha = 0.15f)
                ),
            contentAlignment = Alignment.Center
        ) {
            if (isDone) {
                Icon(
                    imageVector = Icons.Default.Check,
                    contentDescription = null,
                    tint = SuccessGreen,
                    modifier = Modifier.size(16.dp)
                )
            } else {
                Text(
                    text = number.toString(),
                    style = MaterialTheme.typography.labelMedium,
                    color = BrandPrimary,
                    fontWeight = FontWeight.Bold
                )
            }
        }

        Text(
            text = text,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
    }
}

@Composable
private fun PrivateVideoDialog(
    onDismiss: () -> Unit
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Text(
                text = "Private Video",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold
            )
        },
        text = {
            Text(
                text = "This video is private or requires login. For your security, custom logins are not supported. Please open it in the official app or try another public link.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        },
        confirmButton = {
            TextButton(onClick = onDismiss) {
                Text("OK")
            }
        }
    )
}
