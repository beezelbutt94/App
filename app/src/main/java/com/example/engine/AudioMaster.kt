package com.example.engine

import java.util.Locale

data class AudioMasterSpecs(
    val integratedLoudnessLufs: Double = -14.0, // EBU R128 standard for mobile/YouTube
    val loudnessRangeLu: Double = 7.0,
    val truePeakDbfs: Double = -1.5,
    val ambientDuckingDb: Double = -19.0, // ducked below voiceover
    val voiceTrackDb: Double = 0.0,
    val sampleRateHz: Int = 48000,
    val bitrateAac: String = "192k"
)

object AudioMaster {

    fun generateFilterComplex(durationSeconds: Float, specs: AudioMasterSpecs = AudioMasterSpecs()): String {
        return String.format(
            Locale.US,
            "[0:a]loudnorm=I=%.1f:LRA=%.1f:TP=%.1f[voice];aevalsrc=sin(80*2*PI*t)*0.015:d=%.2f[bg];[voice][bg]amix=inputs=2:duration=first:dropout_transition=2[out]",
            specs.integratedLoudnessLufs,
            specs.loudnessRangeLu,
            specs.truePeakDbfs,
            durationSeconds
        )
    }

    fun generateFfmpegAudioCommand(
        inputSpeechFile: String,
        outputAudioFile: String,
        durationSeconds: Float,
        specs: AudioMasterSpecs = AudioMasterSpecs()
    ): String {
        val filterComplex = generateFilterComplex(durationSeconds, specs)
        return """
ffmpeg -y \
  -i "$inputSpeechFile" \
  -filter_complex "$filterComplex" \
  -map "[out]" \
  -c:a aac -b:a ${specs.bitrateAac} \
  "$outputAudioFile"
""".trimIndent()
    }
}
