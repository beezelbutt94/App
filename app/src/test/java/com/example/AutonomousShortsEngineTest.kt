package com.example

import com.example.data.model.SubtitleSettings
import com.example.engine.AudioMaster
import com.example.engine.AudioMasterSpecs
import com.example.engine.SubtitleDirector
import com.example.engine.VideoCompositor
import com.example.engine.ViralDirector
import com.example.engine.VisualDirector
import com.example.engine.VoiceDirector
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AutonomousShortsEngineTest {

    @Test
    fun testVoiceDirectorWordTimingsMonotonicity() {
        val script = "At the bottom of the ocean water pressure crushes tanks."
        val words = VoiceDirector.synthesizeFallbackWordTimings(script)

        assertTrue("Words should not be empty", words.isNotEmpty())
        assertEquals(10, words.size)

        var prevEnd = 0.0f
        for (w in words) {
            assertTrue("Word start should be non-negative", w.startSeconds >= 0f)
            assertTrue("Word end should be greater than start", w.endSeconds > w.startSeconds)
            assertTrue("Word timestamps should be monotonic", w.startSeconds >= prevEnd - 0.05f)
            prevEnd = w.endSeconds
        }
    }

    @Test
    fun testSubtitleDirectorAssGeneration() {
        val script = "Deep sea mystery"
        val words = VoiceDirector.synthesizeFallbackWordTimings(script)
        val settings = SubtitleSettings(marginV = 480, fontSize = 76, highlightColorAss = "&H00FFFF&")
        val ass = SubtitleDirector.generateAssContent(words, settings)

        assertTrue("Should contain ASS Script Info", ass.contains("[Script Info]"))
        assertTrue("Should have 1080 horizontal resolution", ass.contains("PlayResX: 1080"))
        assertTrue("Should have 1920 vertical resolution", ass.contains("PlayResY: 1920"))
        assertTrue("Should have MarginV=480 safe zone", ass.contains("480,1"))
        assertTrue("Should contain yellow highlight code", ass.contains("{\\c&H00FFFF&}"))
    }

    @Test
    fun testActiveSubtitleLookup() {
        val words = VoiceDirector.synthesizeFallbackWordTimings("One two three four five six")
        val midTimestamp = words[2].startSeconds + 0.02f
        val activeBurst = SubtitleDirector.getActiveSubtitleAt(midTimestamp, words, chunkSize = 3)

        assertNotNull("Active burst should be resolved", activeBurst)
        assertEquals(3, activeBurst!!.words.size)
        assertTrue("Active index should be within chunk", activeBurst.activeWordIndex in 0..2)
    }

    @Test
    fun testAudioMasteringEbuR128Spec() {
        val specs = AudioMasterSpecs(integratedLoudnessLufs = -14.0, loudnessRangeLu = 7.0, truePeakDbfs = -1.5)
        val filter = AudioMaster.generateFilterComplex(15.0f, specs)

        assertTrue("Filter must contain loudnorm", filter.contains("loudnorm=I=-14.0:LRA=7.0:TP=-1.5"))
        assertTrue("Filter must contain ducked soundbed generator", filter.contains("aevalsrc=sin(80*2*PI*t)*0.015"))
        assertTrue("Filter must mix speech and bg with amix", filter.contains("amix=inputs=2"))
    }

    @Test
    fun testViralDirectorPacing() = runBlocking {
        val manifest = ViralDirector.researchAndGenerateManifest("Mariana Trench", "")
        assertTrue("Must generate at least 3 scenes", manifest.scenes.size >= 3)
        assertTrue("Title must contain #Shorts", manifest.title.contains("#Shorts"))
        assertEquals(0, manifest.scenes[0].sceneIndex)
    }

    @Test
    fun testVideoCompositorScript() = runBlocking {
        val manifest = ViralDirector.researchAndGenerateManifest("Cosmic Boötes Void", "")
        val bash = VideoCompositor.generateFullFfmpegBashScript(manifest)

        assertTrue("Script must burn ASS subtitles via libass", bash.contains("ass=subtitles.ass"))
        assertTrue("Script must normalize audio with loudnorm", bash.contains("loudnorm=I=-14"))
        assertTrue("Script must generate 1080x1920 vertical canvas", bash.contains("1080x1920"))

        val cropFilter = VisualDirector.getFfmpegCropFilter()
        assertTrue("Crop filter must crop to 1080:1920 vertical", cropFilter.contains("crop=1080:1920"))
    }
}
