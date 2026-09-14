package com.example.engine

import com.example.data.model.SubtitleSettings
import com.example.data.model.WordTiming
import java.util.Locale

data class ActiveSubtitleBurst(
    val startTime: Float,
    val endTime: Float,
    val words: List<WordTiming>,
    val activeWordIndex: Int,
    val fullText: String,
    val displayText: String
)

object SubtitleDirector {

    fun formatAssTimestamp(seconds: Float): String {
        val totalSecs = seconds.coerceAtLeast(0f)
        val hours = (totalSecs / 3600).toInt()
        val minutes = ((totalSecs % 3600) / 60).toInt()
        val secs = totalSecs % 60
        return String.format(Locale.US, "%d:%02d:%05.2f", hours, minutes, secs)
    }

    fun generateAssContent(
        words: List<WordTiming>,
        settings: SubtitleSettings = SubtitleSettings()
    ): String {
        val header = """
[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,${settings.fontName},${settings.fontSize},&H00FFFFFF,&H000000FF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,${settings.outlineWidth},${settings.shadowDepth},2,40,40,${settings.marginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
""".trimIndent()

        val sb = StringBuilder(header)
        sb.append("\n")

        val chunkSize = settings.wordsPerChunk.coerceAtLeast(1)
        for (i in words.indices step chunkSize) {
            val group = words.subList(i, (i + chunkSize).coerceAtMost(words.size))
            if (group.isEmpty()) continue

            val startTime = group.first().startSeconds
            val endTime = group.last().endSeconds

            // Highlight words: Current burst in bright yellow (&H00FFFF&) with bold outline
            val textString = group.joinToString(" ") { it.word.uppercase(Locale.US) }
            val styledText = "{\\c${settings.highlightColorAss}}$textString"

            val startStr = formatAssTimestamp(startTime)
            val endStr = formatAssTimestamp(endTime)
            sb.append("Dialogue: 0,$startStr,$endStr,Default,,0,0,0,,$styledText\n")
        }

        return sb.toString()
    }

    /**
     * Resolves the active subtitle group and active word index at the current playback timestamp.
     */
    fun getActiveSubtitleAt(
        currentTimeSeconds: Float,
        words: List<WordTiming>,
        chunkSize: Int = 3
    ): ActiveSubtitleBurst? {
        if (words.isEmpty()) return null

        for (i in words.indices step chunkSize) {
            val group = words.subList(i, (i + chunkSize).coerceAtMost(words.size))
            if (group.isEmpty()) continue

            val groupStart = group.first().startSeconds
            val groupEnd = group.last().endSeconds + 0.15f // subtle trailing padding

            if (currentTimeSeconds in groupStart..groupEnd) {
                var activeIdx = -1
                for (j in group.indices) {
                    if (currentTimeSeconds in group[j].startSeconds..group[j].endSeconds) {
                        activeIdx = j
                        break
                    }
                }
                if (activeIdx == -1) {
                    // Fallback to nearest word
                    activeIdx = group.indexOfLast { currentTimeSeconds >= it.startSeconds }.coerceAtLeast(0)
                }

                return ActiveSubtitleBurst(
                    startTime = groupStart,
                    endTime = groupEnd,
                    words = group,
                    activeWordIndex = activeIdx,
                    fullText = group.joinToString(" ") { it.word },
                    displayText = group.joinToString(" ") { it.word.uppercase(Locale.US) }
                )
            }
        }

        return null
    }
}
