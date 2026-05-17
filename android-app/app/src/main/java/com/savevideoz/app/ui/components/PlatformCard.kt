package com.savevideoz.app.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.isUnspecified
import androidx.compose.ui.unit.sp
import androidx.annotation.DrawableRes
import com.savevideoz.app.data.model.Platform
import com.savevideoz.app.R
import com.savevideoz.app.ui.theme.*

@Composable
fun PlatformCard(
    platform: Platform,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    Card(
        modifier = modifier
            .height(64.dp)
            .clip(RoundedCornerShape(10.dp))
            .clickable(onClick = onClick),
        shape = RoundedCornerShape(10.dp),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surface
        ),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(2.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center
        ) {
            Box(
                modifier = Modifier
                    .size(26.dp)
                    .clip(RoundedCornerShape(6.dp))
                    .background(
                        brush = getPlatformGradient(platform)
                    ),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    painter = painterResource(id = getPlatformLogoRes(platform)),
                    contentDescription = platform.displayName,
                    tint = Color.White,
                    modifier = Modifier.size(16.dp)
                )
            }
            Spacer(modifier = Modifier.height(4.dp))
            val baseFontSize = MaterialTheme.typography.labelMedium.fontSize
            Text(
                text = platform.displayName,
                style = MaterialTheme.typography.labelMedium.copy(
                    fontSize = if (baseFontSize.isUnspecified) 8.sp else (baseFontSize.value - 5f).sp
                ),
                fontWeight = FontWeight.Medium,
                color = MaterialTheme.colorScheme.onSurface,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

@DrawableRes
private fun getPlatformLogoRes(platform: Platform): Int {
    return when (platform) {
        Platform.INSTAGRAM -> R.drawable.ic_platform_instagram
        Platform.FACEBOOK -> R.drawable.ic_platform_facebook
        Platform.TWITTER -> R.drawable.ic_platform_x
        Platform.LINKEDIN -> R.drawable.ic_platform_linkedin
        Platform.TWITCH -> R.drawable.ic_platform_twitch
        Platform.BILIBILI -> R.drawable.ic_platform_bilibili
        Platform.DAILYMOTION -> R.drawable.ic_platform_dailymotion
    }
}

@Composable
fun PlatformChip(
    platform: Platform,
    isSelected: Boolean,
    modifier: Modifier = Modifier
) {
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(20.dp),
        color = if (isSelected) platform.primaryColor else MaterialTheme.colorScheme.surfaceVariant,
        tonalElevation = if (isSelected) 0.dp else 1.dp
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Icon(
                painter = painterResource(id = getPlatformLogoRes(platform)),
                contentDescription = null,
                modifier = Modifier.size(16.dp),
                tint = if (isSelected) Color.White else MaterialTheme.colorScheme.onSurfaceVariant
            )
            Text(
                text = platform.displayName,
                style = MaterialTheme.typography.labelSmall,
                color = if (isSelected) Color.White else MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}

fun getPlatformGradient(platform: Platform): Brush {
    return when (platform) {
        Platform.INSTAGRAM -> Brush.linearGradient(
            colors = listOf(InstagramGradientStart, InstagramGradientEnd)
        )
        else -> Brush.linearGradient(
            colors = listOf(platform.primaryColor, platform.primaryColor.copy(alpha = 0.8f))
        )
    }
}
