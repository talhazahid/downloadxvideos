package com.savevideoz.app.ui.components

import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.LifecycleOwner
import com.google.android.gms.ads.AdListener
import com.google.android.gms.ads.AdRequest
import com.google.android.gms.ads.AdSize
import com.google.android.gms.ads.AdView
import com.google.android.gms.ads.LoadAdError
import com.savevideoz.app.BuildConfig

private const val TEST_BANNER_AD_UNIT_ID = "ca-app-pub-3940256099942544/6300978111"
private const val PROD_BANNER_AD_UNIT_ID = "ca-app-pub-1039785764922996/3866867747"

private data class ManagedAdView(
    val view: AdView,
    val clearScheduledRetry: () -> Unit
)

@Composable
fun AdmobBanner(
    modifier: Modifier = Modifier,
    onAdHeightChanged: (Dp) -> Unit = {}
) {
    val context = LocalContext.current
    val density = LocalDensity.current
    val lifecycleOwner = context as? LifecycleOwner
    val adUnitId = if (BuildConfig.DEBUG) TEST_BANNER_AD_UNIT_ID else PROD_BANNER_AD_UNIT_ID

    BoxWithConstraints(modifier = modifier) {
        val adWidthDp = maxWidth.value.toInt().coerceAtLeast(0)
        if (adWidthDp == 0) {
            LaunchedEffect(Unit) { onAdHeightChanged(0.dp) }
            return@BoxWithConstraints
        }

        val adSize = remember(context, adWidthDp) {
            AdSize.getCurrentOrientationAnchoredAdaptiveBannerAdSize(context, adWidthDp)
        }

        val adHeightDp = with(density) { adSize.getHeightInPixels(context).toDp() }
        var isLoaded by remember { mutableStateOf(false) }
        LaunchedEffect(adHeightDp, isLoaded) {
            onAdHeightChanged(if (isLoaded) adHeightDp else 0.dp)
        }

        val managedAdView = remember(context, adUnitId, adSize) {
            var scheduledRetry: Runnable? = null
            val adView = AdView(context).apply {
                setAdSize(adSize)
                this.adUnitId = adUnitId
                adListener = object : AdListener() {
                    override fun onAdLoaded() {
                        isLoaded = true
                        scheduledRetry?.let(::removeCallbacks)
                        scheduledRetry = null
                    }

                    override fun onAdFailedToLoad(adError: LoadAdError) {
                        isLoaded = false
                        scheduledRetry?.let(::removeCallbacks)
                        scheduledRetry = null
                    }
                }

                val request = AdRequest.Builder().build()
                loadAd(request)
            }
            ManagedAdView(
                view = adView,
                clearScheduledRetry = {
                    scheduledRetry?.let(adView::removeCallbacks)
                    scheduledRetry = null
                }
            )
        }

        DisposableEffect(lifecycleOwner, managedAdView) {
            val observer = lifecycleOwner?.let {
                LifecycleEventObserver { _, event ->
                    when (event) {
                        Lifecycle.Event.ON_RESUME -> managedAdView.view.resume()
                        Lifecycle.Event.ON_PAUSE -> managedAdView.view.pause()
                        Lifecycle.Event.ON_DESTROY -> {
                            managedAdView.clearScheduledRetry()
                            managedAdView.view.destroy()
                        }
                        else -> Unit
                    }
                }
            }
            if (observer != null) {
                lifecycleOwner.lifecycle.addObserver(observer)
            }
            onDispose {
                if (observer != null) {
                    lifecycleOwner?.lifecycle?.removeObserver(observer)
                }
                managedAdView.clearScheduledRetry()
                managedAdView.view.pause()
                managedAdView.view.destroy()
                onAdHeightChanged(0.dp)
            }
        }

        AndroidView(
            factory = { managedAdView.view },
            modifier = Modifier.fillMaxWidth().height(if (isLoaded) adHeightDp else 0.dp)
        )
    }
}
