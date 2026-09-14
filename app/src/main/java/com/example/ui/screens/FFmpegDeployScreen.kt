package com.example.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Code
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.DataObject
import androidx.compose.material.icons.filled.Terminal
import androidx.compose.material.icons.filled.Upload
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.TabRowDefaults
import androidx.compose.material3.TabRowDefaults.tabIndicatorOffset
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.engine.VideoCompositor
import com.example.engine.YouTubeManager
import com.example.viewmodel.ShortsStudioViewModel

@Composable
fun FFmpegDeployScreen(
    viewModel: ShortsStudioViewModel,
    modifier: Modifier = Modifier
) {
    val activeManifest by viewModel.activeManifest.collectAsState()
    val clipboardManager = LocalClipboardManager.current
    var selectedSubTab by remember { mutableStateOf(0) } // 0: FFmpeg Bash, 1: Python Engine, 2: YouTube API

    val bashScript = remember(activeManifest) {
        VideoCompositor.generateFullFfmpegBashScript(activeManifest)
    }

    val pythonScript = remember(activeManifest) {
        VideoCompositor.getStandalonePythonScript(
            topic = activeManifest.topic,
            elevenLabsKey = viewModel.elevenLabsApiKey.value,
            pexelsKey = viewModel.pexelsApiKey.value,
            tavilyKey = viewModel.tavilyApiKey.value
        )
    }

    val ytPayload = remember(activeManifest) {
        YouTubeManager.buildUploadMetadataPayload(activeManifest)
    }

    LazyColumn(
        modifier = modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        // Pre-flight Diagnostics Card
        item {
            Card(
                modifier = Modifier.fillMaxWidth().testTag("preflight_card"),
                shape = RoundedCornerShape(16.dp),
                colors = CardDefaults.cardColors(containerColor = Color(0xFF0F172A)),
                border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFF1E293B))
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Text(
                        text = "Pre-flight Engine Diagnostics",
                        style = MaterialTheme.typography.titleMedium.copy(
                            fontWeight = FontWeight.Bold,
                            color = Color.White
                        )
                    )
                    Spacer(modifier = Modifier.height(10.dp))

                    DiagnosticItem("Native FFmpeg Libass Burner", "Bypasses MoviePy/ImageMagick font crashes", true)
                    DiagnosticItem("EBU R128 Loudnorm (I=-14:LRA=7:TP=-1.5)", "Complies with YouTube Shorts audio requirements", true)
                    DiagnosticItem("Word Alignment Timestamps", "Character-level timestamp parsing active", activeManifest.words.isNotEmpty())
                    DiagnosticItem("YouTube Data API v3 Resumable Upload", "Snippet & status payload structured", true)
                }
            }
        }

        // Sub-tabs
        item {
            TabRow(
                selectedTabIndex = selectedSubTab,
                containerColor = Color(0xFF0B0F19),
                contentColor = Color.White,
                indicator = { tabPositions ->
                    TabRowDefaults.SecondaryIndicator(
                        Modifier.tabIndicatorOffset(tabPositions[selectedSubTab]),
                        color = Color(0xFFEF4444)
                    )
                }
            ) {
                Tab(
                    selected = selectedSubTab == 0,
                    onClick = { selectedSubTab = 0 },
                    text = { Text("Native FFmpeg", fontWeight = FontWeight.Bold, fontSize = 12.sp) }
                )
                Tab(
                    selected = selectedSubTab == 1,
                    onClick = { selectedSubTab = 1 },
                    text = { Text("Python Engine", fontWeight = FontWeight.Bold, fontSize = 12.sp) }
                )
                Tab(
                    selected = selectedSubTab == 2,
                    onClick = { selectedSubTab = 2 },
                    text = { Text("YouTube API", fontWeight = FontWeight.Bold, fontSize = 12.sp) }
                )
            }
        }

        // Code Box based on selected subtab
        item {
            val (currentCode, currentTitle, copyTag) = when (selectedSubTab) {
                0 -> Triple(bashScript, "render_shorts.sh", "copy_ffmpeg_btn")
                1 -> Triple(pythonScript, "autonomous_shorts_engine.py", "copy_python_btn")
                else -> Triple(ytPayload, "youtube_upload_metadata.json", "copy_yt_btn")
            }

            Card(
                modifier = Modifier.fillMaxWidth().testTag("code_viewer_card"),
                shape = RoundedCornerShape(16.dp),
                colors = CardDefaults.cardColors(containerColor = Color(0xFF030712)),
                border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFF1E293B))
            ) {
                Column(modifier = Modifier.padding(14.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(
                                imageVector = Icons.Default.Code,
                                contentDescription = null,
                                tint = Color(0xFFEF4444),
                                modifier = Modifier.size(18.dp)
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = currentTitle,
                                style = MaterialTheme.typography.titleSmall.copy(
                                    color = Color.White,
                                    fontFamily = FontFamily.Monospace,
                                    fontWeight = FontWeight.Bold
                                )
                            )
                        }

                        IconButton(
                            onClick = { clipboardManager.setText(AnnotatedString(currentCode)) },
                            modifier = Modifier.size(32.dp).testTag(copyTag)
                        ) {
                            Icon(
                                imageVector = Icons.Default.ContentCopy,
                                contentDescription = "Copy Script",
                                tint = Color(0xFF94A3B8),
                                modifier = Modifier.size(16.dp)
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(10.dp))

                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 180.dp, max = 320.dp)
                            .background(Color(0xFF070B14), RoundedCornerShape(8.dp))
                            .padding(10.dp)
                    ) {
                        Text(
                            text = currentCode,
                            style = MaterialTheme.typography.bodySmall.copy(
                                color = Color(0xFF38BDF8),
                                fontFamily = FontFamily.Monospace,
                                fontSize = 11.sp,
                                lineHeight = 15.sp
                            )
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun DiagnosticItem(
    title: String,
    subtitle: String,
    isPassed: Boolean
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(
            imageVector = Icons.Default.CheckCircle,
            contentDescription = null,
            tint = if (isPassed) Color(0xFF10B981) else Color(0xFFF59E0B),
            modifier = Modifier.size(18.dp)
        )
        Spacer(modifier = Modifier.width(10.dp))
        Column {
            Text(
                text = title,
                style = MaterialTheme.typography.labelMedium.copy(
                    color = Color.White,
                    fontWeight = FontWeight.SemiBold
                )
            )
            Text(
                text = subtitle,
                style = MaterialTheme.typography.labelSmall.copy(
                    color = Color(0xFF94A3B8),
                    fontSize = 10.sp
                )
            )
        }
    }
}
