package com.savevideoz.app

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.util.Log
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.Home
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Scaffold
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.ui.Modifier
import androidx.core.content.ContextCompat
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import com.savevideoz.app.service.DownloadService
import com.savevideoz.app.ui.screens.DownloadsScreen
import com.savevideoz.app.ui.screens.HomeScreen
import com.savevideoz.app.ui.theme.SaveVideozTheme
import com.savevideoz.app.viewmodel.MainViewModel
import dagger.hilt.android.AndroidEntryPoint

@AndroidEntryPoint
class MainActivity : ComponentActivity() {
    private val viewModel: MainViewModel by viewModels()

    private val notificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        Log.d("SaveVideozUI", "POST_NOTIFICATIONS granted=$granted")
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) {
                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }

        // Handle shared URLs
        val sharedUrl = handleSharedIntent(intent)
        sharedUrl?.let { url ->
            viewModel.updateUrl(url)
        }

        setContent {
            SaveVideozTheme {
                val snackbarHostState = androidx.compose.runtime.remember { SnackbarHostState() }
                val selectedTabState = androidx.compose.runtime.saveable.rememberSaveable {
                    androidx.compose.runtime.mutableIntStateOf(0)
                }

                Scaffold(
                    snackbarHost = { SnackbarHost(snackbarHostState) },
                    bottomBar = {
                        NavigationBar {
                            NavigationBarItem(
                                selected = selectedTabState.intValue == 0,
                                onClick = { selectedTabState.intValue = 0 },
                                icon = { androidx.compose.material3.Icon(Icons.Default.Home, contentDescription = "Home") },
                                label = { androidx.compose.material3.Text("Home") }
                            )
                            NavigationBarItem(
                                selected = selectedTabState.intValue == 1,
                                onClick = {
                                    selectedTabState.intValue = 1
                                    viewModel.refreshDownloads()
                                },
                                icon = { androidx.compose.material3.Icon(Icons.Default.Download, contentDescription = "Downloads") },
                                label = { androidx.compose.material3.Text("Downloads") }
                            )
                        }
                    },
                    containerColor = MaterialTheme.colorScheme.background
                ) { paddingValues ->
                    Surface(color = MaterialTheme.colorScheme.background) {
                        when (selectedTabState.intValue) {
                            0 -> HomeScreen(
                                viewModel = viewModel,
                                snackbarHostState = snackbarHostState,
                                contentPadding = paddingValues
                            )
                            else -> DownloadsScreen(
                                viewModel = viewModel,
                                snackbarHostState = snackbarHostState,
                                contentPadding = paddingValues
                            )
                        }
                    }
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        // Handle new shared URLs when app is already running
        handleSharedIntent(intent)?.let { url ->
            viewModel.updateUrl(url)
        }
    }

    private fun handleSharedIntent(intent: Intent?): String? {
        return when (intent?.action) {
            Intent.ACTION_SEND -> {
                if (intent.type == "text/plain") {
                    intent.getStringExtra(Intent.EXTRA_TEXT)?.let { text ->
                        // Extract URL from shared text
                        extractUrl(text)
                    }
                } else null
            }
            else -> null
        }
    }

    private fun extractUrl(text: String): String? {
        // Simple URL extraction using regex
        val urlPattern = Regex(
            """https?://[^\s<>"{}|\\^`\[\]]+""",
            RegexOption.IGNORE_CASE
        )
        return urlPattern.find(text)?.value
    }
}
