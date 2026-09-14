package com.example.ui.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Comment
import androidx.compose.material.icons.filled.GraphicEq
import androidx.compose.material.icons.filled.Layers
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.MusicNote
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Replay
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.ThumbDown
import androidx.compose.material.icons.filled.ThumbUp
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.example.data.model.ShortManifest
import com.example.data.model.SubtitleSettings
import com.example.engine.SubtitleDirector
import kotlinx.coroutines.delay
import java.util.Locale

@Composable
fun ShortsPlayerPreview(
    manifest: ShortManifest,
    subtitleSettings: SubtitleSettings = SubtitleSettings(),
    modifier: Modifier = Modifier
) {
    var isPlaying by remember { mutableStateOf(true) }
    var currentPlaybackSec by remember { mutableFloatStateOf(0f) }
    var showYouTubeOverlay by remember { mutableStateOf(true) }
    var showSafeMarginGuide by remember { mutableStateOf(true) }

    val totalDuration = manifest.totalDurationSeconds.coerceAtLeast(1.0f)

    // Smooth real-time playback ticker
    LaunchedEffect(isPlaying, totalDuration) {
        val intervalMs = 50L
        while (true) {
            if (isPlaying) {
                delay(intervalMs)
                currentPlaybackSec += intervalMs / 1000f
                if (currentPlaybackSec >= totalDuration) {
                    currentPlaybackSec = 0f // Loop seamlessly like a YouTube Short
                }
            } else {
                delay(100L)
            }
        }
    }

    // Determine current scene based on playback position
    val currentSceneIndex = run {
        var elapsed = 0f
        var found = 0
        for ((idx, scene) in manifest.scenes.withIndex()) {
            elapsed += scene.durationSeconds
            if (currentPlaybackSec <= elapsed) {
                found = idx
                break
            }
        }
        found.coerceIn(0, manifest.scenes.size - 1)
    }
    val currentScene = manifest.scenes.getOrNull(currentSceneIndex)

    // Active Hormozi subtitle burst at current playback time
    val activeBurst = remember(currentPlaybackSec, manifest.words, subtitleSettings.wordsPerChunk) {
        SubtitleDirector.getActiveSubtitleAt(
            currentTimeSeconds = currentPlaybackSec,
            words = manifest.words,
            chunkSize = subtitleSettings.wordsPerChunk
        )
    }

    Card(
        modifier = modifier
            .fillMaxWidth()
            .testTag("shorts_player_card"),
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(containerColor = Color(0xFF0F172A)),
        elevation = CardDefaults.cardElevation(defaultElevation = 6.dp)
    ) {
        Column(modifier = Modifier.padding(12.dp)) {

            // Header Toolbar
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        modifier = Modifier
                            .size(10.dp)
                            .clip(CircleShape)
                            .background(if (isPlaying) Color(0xFF10B981) else Color(0xFFF59E0B))
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = "9:16 Shorts Simulator",
                        style = MaterialTheme.typography.titleMedium.copy(
                            fontWeight = FontWeight.Bold,
                            color = Color.White
                        )
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Surface(
                        shape = RoundedCornerShape(4.dp),
                        color = Color(0xFFEF4444).copy(alpha = 0.2f),
                        border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFFEF4444).copy(alpha = 0.4f))
                    ) {
                        Text(
                            text = "1080x1920",
                            modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                            style = MaterialTheme.typography.labelSmall.copy(color = Color(0xFFFF8080), fontWeight = FontWeight.SemiBold)
                        )
                    }
                }

                Row(verticalAlignment = Alignment.CenterVertically) {
                    // Toggle YouTube Overlay
                    IconButton(
                        onClick = { showYouTubeOverlay = !showYouTubeOverlay },
                        modifier = Modifier.size(36.dp).testTag("toggle_yt_overlay_btn")
                    ) {
                        Icon(
                            imageVector = if (showYouTubeOverlay) Icons.Default.Visibility else Icons.Default.VisibilityOff,
                            contentDescription = "Toggle YouTube UI Overlay",
                            tint = if (showYouTubeOverlay) Color(0xFFEF4444) else Color(0xFF94A3B8),
                            modifier = Modifier.size(20.dp)
                        )
                    }

                    // Toggle Safe Margin Guide
                    IconButton(
                        onClick = { showSafeMarginGuide = !showSafeMarginGuide },
                        modifier = Modifier.size(36.dp).testTag("toggle_margin_guide_btn")
                    ) {
                        Icon(
                            imageVector = Icons.Default.Layers,
                            contentDescription = "Toggle Margin Guide",
                            tint = if (showSafeMarginGuide) Color(0xFF00FFFF) else Color(0xFF94A3B8),
                            modifier = Modifier.size(20.dp)
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(10.dp))

            // The 9:16 Vertical Video Canvas
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .aspectRatio(9f / 16f)
                    .clip(RoundedCornerShape(16.dp))
                    .background(Color.Black)
                    .clickable { isPlaying = !isPlaying }
                    .testTag("shorts_video_canvas")
            ) {
                // Layer 1: Background Visual / Procedural B-Roll
                val rawColorHex = currentScene?.fallbackColorHex ?: "#091b31"
                val parsedColor = try {
                    Color(android.graphics.Color.parseColor(rawColorHex))
                } catch (_: Exception) {
                    Color(0xFF091B31)
                }

                val infiniteTransition = rememberInfiniteTransition(label = "kinetic_bg")
                val animatedAngle by infiniteTransition.animateFloat(
                    initialValue = 0f,
                    targetValue = 360f,
                    animationSpec = infiniteRepeatable(
                        animation = tween(12000, easing = LinearEasing),
                        repeatMode = RepeatMode.Restart
                    ),
                    label = "angle"
                )

                // Background rendering: either video/image or procedural kinetic fallback
                if (!currentScene?.videoUrl.isNullOrBlank()) {
                    AsyncImage(
                        model = currentScene?.videoUrl,
                        contentDescription = "Scene ${currentScene?.sceneIndex} visual",
                        modifier = Modifier.fillMaxSize(),
                        contentScale = ContentScale.Crop
                    )
                } else {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .drawBehind {
                                val gradientBrush = Brush.sweepGradient(
                                    listOf(
                                        parsedColor,
                                        Color(0xFF0F172A),
                                        parsedColor.copy(alpha = 0.8f),
                                        Color(0xFF05070A),
                                        parsedColor
                                    )
                                )
                                drawRect(brush = gradientBrush)
                                // Dark vignette
                                drawRect(
                                    brush = Brush.verticalGradient(
                                        listOf(
                                            Color.Black.copy(alpha = 0.4f),
                                            Color.Transparent,
                                            Color.Black.copy(alpha = 0.75f)
                                        )
                                    )
                                )
                            }
                    )
                }

                // Scene Cut Indicator in Top-Left
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = Color.Black.copy(alpha = 0.6f),
                    border = androidx.compose.foundation.BorderStroke(0.5.dp, Color.White.copy(alpha = 0.2f)),
                    modifier = Modifier
                        .padding(14.dp)
                        .align(Alignment.TopStart)
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Box(
                            modifier = Modifier
                                .size(8.dp)
                                .clip(CircleShape)
                                .background(Color(0xFF38BDF8))
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = "Cut ${currentSceneIndex + 1}/${manifest.scenes.size}: ${currentScene?.visualQuery?.take(18) ?: "B-Roll"}...",
                            style = MaterialTheme.typography.labelSmall.copy(
                                color = Color.White,
                                fontWeight = FontWeight.Medium
                            )
                        )
                    }
                }

                // Layer 2: Safe Bottom Margin Guideline (MarginV=480 in 1920p canvas translates to ~25% from bottom)
                if (showSafeMarginGuide) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .align(Alignment.BottomCenter)
                            .padding(bottom = (subtitleSettings.marginV * 0.16f).dp) // Scale for preview
                    ) {
                        Column(modifier = Modifier.fillMaxWidth()) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 12.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = "── MarginV=${subtitleSettings.marginV} Safe Zone ──",
                                    style = MaterialTheme.typography.labelSmall.copy(
                                        color = Color(0xFF00FFFF).copy(alpha = 0.8f),
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 9.sp
                                    )
                                )
                                Text(
                                    text = "Captions Clear Shorts UI",
                                    style = MaterialTheme.typography.labelSmall.copy(
                                        color = Color(0xFF00FFFF).copy(alpha = 0.8f),
                                        fontSize = 8.sp
                                    )
                                )
                            }
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(1.dp)
                                    .background(
                                        Brush.horizontalGradient(
                                            listOf(
                                                Color.Transparent,
                                                Color(0xFF00FFFF).copy(alpha = 0.7f),
                                                Color(0xFF00FFFF).copy(alpha = 0.7f),
                                                Color.Transparent
                                            )
                                        )
                                    )
                            )
                        }
                    }
                }

                // Layer 3: Alex Hormozi / MrBeast Style ASS Animated Subtitles
                // Rendered safely above the bottom margin!
                val safeBottomPadding = (subtitleSettings.marginV * 0.165f).dp
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .align(Alignment.BottomCenter)
                        .padding(bottom = safeBottomPadding, start = 20.dp, end = 20.dp),
                    contentAlignment = Alignment.Center
                ) {
                    if (activeBurst != null) {
                        Row(
                            horizontalArrangement = Arrangement.Center,
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            activeBurst.words.forEachIndexed { wordIndex, wordTiming ->
                                val isActive = wordIndex == activeBurst.activeWordIndex
                                val wordColor = if (isActive) Color(0xFF00FFFF) else Color.White // Yellow/Cyan highlight
                                val wordScale = if (isActive) 1.08f else 1.0f

                                Text(
                                    text = wordTiming.word.uppercase(Locale.US),
                                    style = TextStyle(
                                        color = wordColor,
                                        fontSize = (subtitleSettings.fontSize * 0.28f).sp,
                                        fontWeight = FontWeight.ExtraBold,
                                        fontFamily = FontFamily.SansSerif,
                                        textAlign = TextAlign.Center,
                                        shadow = Shadow(
                                            color = Color.Black,
                                            offset = Offset(3f, 3f),
                                            blurRadius = 6f
                                        )
                                    ),
                                    modifier = Modifier
                                        .padding(horizontal = 4.dp)
                                        .background(
                                            color = if (isActive) Color.Black.copy(alpha = 0.55f) else Color.Transparent,
                                            shape = RoundedCornerShape(4.dp)
                                        )
                                        .padding(horizontal = 4.dp, vertical = 2.dp)
                                )
                            }
                        }
                    }
                }

                // Layer 4: Simulated YouTube Shorts UI Overlays (Can be toggled to verify safe zone)
                if (showYouTubeOverlay) {
                    // Right-Hand Action Column
                    Column(
                        modifier = Modifier
                            .align(Alignment.BottomEnd)
                            .padding(end = 8.dp, bottom = 28.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(14.dp)
                    ) {
                        ShortsActionButton(icon = Icons.Default.ThumbUp, label = "432K")
                        ShortsActionButton(icon = Icons.Default.ThumbDown, label = "Dislike")
                        ShortsActionButton(icon = Icons.AutoMirrored.Filled.Comment, label = "1.8K")
                        ShortsActionButton(icon = Icons.Default.Share, label = "Share")
                        ShortsActionButton(icon = Icons.Default.Replay, label = "Remix")

                        // Sound Disc Icon (Spinning)
                        Box(
                            modifier = Modifier
                                .size(32.dp)
                                .clip(CircleShape)
                                .background(Color(0xFF1E293B))
                                .border(1.5.dp, Color.White.copy(alpha = 0.6f), CircleShape),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                imageVector = Icons.Default.MusicNote,
                                contentDescription = "Original Sound",
                                tint = Color.White,
                                modifier = Modifier.size(16.dp)
                            )
                        }
                    }

                    // Bottom Metadata: Channel + Title + Music
                    Column(
                        modifier = Modifier
                            .align(Alignment.BottomStart)
                            .fillMaxWidth(0.78f)
                            .padding(start = 12.dp, bottom = 12.dp)
                    ) {
                        // Channel Row
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Box(
                                modifier = Modifier
                                    .size(32.dp)
                                    .clip(CircleShape)
                                    .background(Color(0xFFEF4444)),
                                contentAlignment = Alignment.Center
                            ) {
                                Text(
                                    text = "AI",
                                    color = Color.White,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = "@ShortsEngine",
                                style = TextStyle(
                                    color = Color.White,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 13.sp,
                                    shadow = Shadow(color = Color.Black, blurRadius = 4f)
                                )
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Surface(
                                shape = RoundedCornerShape(14.dp),
                                color = Color.White
                            ) {
                                Text(
                                    text = "Subscribe",
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                    style = MaterialTheme.typography.labelSmall.copy(
                                        color = Color.Black,
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 10.sp
                                    )
                                )
                            }
                        }

                        Spacer(modifier = Modifier.height(6.dp))

                        // Title & Tags
                        Text(
                            text = manifest.title,
                            style = TextStyle(
                                color = Color.White,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                shadow = Shadow(color = Color.Black, blurRadius = 4f)
                            ),
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis
                        )

                        Spacer(modifier = Modifier.height(4.dp))

                        // Audio Track Pill
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(
                                imageVector = Icons.Default.GraphicEq,
                                contentDescription = "Mastered Audio",
                                tint = Color.White.copy(alpha = 0.9f),
                                modifier = Modifier.size(12.dp)
                            )
                            Spacer(modifier = Modifier.width(4.dp))
                            Text(
                                text = "EBU R128 (-14 LUFS) • Studio Mastered",
                                color = Color.White.copy(alpha = 0.85f),
                                fontSize = 10.sp
                            )
                        }
                    }
                }

                // Center Play/Pause Indicator on tap
                if (!isPlaying) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(Color.Black.copy(alpha = 0.35f)),
                        contentAlignment = Alignment.Center
                    ) {
                        Surface(
                            shape = CircleShape,
                            color = Color.Black.copy(alpha = 0.7f),
                            modifier = Modifier.size(56.dp)
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(
                                    imageVector = Icons.Default.PlayArrow,
                                    contentDescription = "Play",
                                    tint = Color.White,
                                    modifier = Modifier.size(36.dp)
                                )
                            }
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(10.dp))

            // Playback Scrubber & Controls
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                IconButton(
                    onClick = { isPlaying = !isPlaying },
                    modifier = Modifier.testTag("play_pause_btn")
                ) {
                    Icon(
                        imageVector = if (isPlaying) Icons.Default.Pause else Icons.Default.PlayArrow,
                        contentDescription = if (isPlaying) "Pause" else "Play",
                        tint = Color(0xFF38BDF8)
                    )
                }

                Slider(
                    value = currentPlaybackSec,
                    onValueChange = { currentPlaybackSec = it },
                    valueRange = 0f..totalDuration,
                    modifier = Modifier
                        .weight(1f)
                        .padding(horizontal = 8.dp)
                        .testTag("timeline_slider"),
                    colors = SliderDefaults.colors(
                        thumbColor = Color(0xFF00FFFF),
                        activeTrackColor = Color(0xFFEF4444),
                        inactiveTrackColor = Color(0xFF334155)
                    )
                )

                Text(
                    text = String.format(Locale.US, "%.1fs / %.1fs", currentPlaybackSec, totalDuration),
                    style = MaterialTheme.typography.labelMedium.copy(
                        color = Color(0xFF94A3B8),
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.SemiBold
                    )
                )
            }
        }
    }
}

@Composable
private fun ShortsActionButton(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String
) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier = Modifier.padding(vertical = 2.dp)
    ) {
        Surface(
            shape = CircleShape,
            color = Color.Black.copy(alpha = 0.45f),
            modifier = Modifier.size(36.dp)
        ) {
            Box(contentAlignment = Alignment.Center) {
                Icon(
                    imageVector = icon,
                    contentDescription = label,
                    tint = Color.White,
                    modifier = Modifier.size(20.dp)
                )
            }
        }
        Spacer(modifier = Modifier.height(2.dp))
        Text(
            text = label,
            style = TextStyle(
                color = Color.White,
                fontSize = 9.sp,
                fontWeight = FontWeight.SemiBold,
                shadow = Shadow(color = Color.Black, blurRadius = 3f)
            )
        )
    }
}
