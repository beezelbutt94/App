package com.example.data.model

data class WordTiming(
    val word: String,
    val startSeconds: Float,
    val endSeconds: Float
)

data class SceneItem(
    val sceneIndex: Int,
    val visualQuery: String,
    val text: String,
    val durationSeconds: Float = 3.0f,
    val videoUrl: String? = null,
    val fallbackColorHex: String = "#091b31"
)

data class ShortManifest(
    val id: Long = 0,
    val topic: String,
    val title: String,
    val description: String,
    val tags: List<String>,
    val scenes: List<SceneItem>,
    val totalDurationSeconds: Float = 0f,
    val assSubtitles: String = "",
    val words: List<WordTiming> = emptyList(),
    val isLocalRenderOnly: Boolean = true,
    val youtubeVideoId: String? = null,
    val createdAt: Long = System.currentTimeMillis()
)

enum class PipelineStage(val label: String, val stepNumber: Int) {
    IDLE("Idle", 0),
    VIRAL_RESEARCH("1. Viral Research & Script Director", 1),
    VOICE_SYNTHESIS("2. ElevenLabs Word Timestamp Synthesis", 2),
    SUBTITLE_ASS("3. ASS Subtitle Director (Hormozi Styling)", 3),
    AUDIO_MASTERING("4. EBU R128 (-14 LUFS) Audio Mastering", 4),
    VISUAL_BROLL("5. Pexels B-Roll Video Ingestion & 9:16 Crop", 5),
    VIDEO_COMPOSITOR("6. Native FFmpeg Compositor & ASS Burn", 6),
    YOUTUBE_DISTRIBUTION("7. YouTube Data API v3 Upload", 7),
    COMPLETED("Pipeline Execution Complete", 8)
}

data class PipelineState(
    val stage: PipelineStage = PipelineStage.IDLE,
    val progressPercent: Float = 0f,
    val isRunning: Boolean = false,
    val currentLog: String = "Ready to generate autonomous short",
    val logs: List<String> = emptyList(),
    val error: String? = null
)

data class SubtitleSettings(
    val marginV: Int = 480, // Safe margin to clear YouTube Shorts UI overlays
    val fontSize: Int = 76,
    val highlightColorAss: String = "&H00FFFF&", // Vibrant Yellow in BGR ASS format
    val fontName: String = "Arial Black",
    val wordsPerChunk: Int = 3,
    val outlineWidth: Int = 8,
    val shadowDepth: Int = 4
)
