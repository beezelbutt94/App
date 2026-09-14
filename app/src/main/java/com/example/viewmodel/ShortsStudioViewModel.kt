package com.example.viewmodel

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.example.BuildConfig
import com.example.data.db.AppDatabase
import com.example.data.model.PipelineStage
import com.example.data.model.ShortManifest
import com.example.data.model.SubtitleSettings
import com.example.data.repository.ShortsRepository
import com.example.engine.AutonomousShortsEngine
import com.example.engine.SubtitleDirector
import com.example.engine.ViralDirector
import com.example.engine.VoiceDirector
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

class ShortsStudioViewModel(application: Application) : AndroidViewModel(application) {

    private val db = AppDatabase.getInstance(application)
    private val repository = ShortsRepository(db.shortProjectDao())
    private val engine = AutonomousShortsEngine()

    val pipelineState = engine.pipelineState

    val allProjects: StateFlow<List<ShortManifest>> = repository.getAllProjects()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    private val _selectedTab = MutableStateFlow(0)
    val selectedTab: StateFlow<Int> = _selectedTab.asStateFlow()

    private val _subtitleSettings = MutableStateFlow(SubtitleSettings())
    val subtitleSettings: StateFlow<SubtitleSettings> = _subtitleSettings.asStateFlow()

    // API Keys state
    val elevenLabsApiKey = MutableStateFlow(BuildConfig.ELEVENLABS_API_KEY)
    val pexelsApiKey = MutableStateFlow(BuildConfig.PEXELS_API_KEY)
    val tavilyApiKey = MutableStateFlow(BuildConfig.TAVILY_API_KEY)

    // Default curated project to immediately provide instant interactive preview
    private val _activeManifest = MutableStateFlow(createInitialProject())
    val activeManifest: StateFlow<ShortManifest> = _activeManifest.asStateFlow()

    fun selectTab(tabIndex: Int) {
        _selectedTab.value = tabIndex
    }

    fun updateSubtitleSettings(newSettings: SubtitleSettings) {
        _subtitleSettings.value = newSettings
        // Regenerate ASS subtitles with new settings if words exist
        val words = _activeManifest.value.words
        if (words.isNotEmpty()) {
            val newAss = SubtitleDirector.generateAssContent(words, newSettings)
            _activeManifest.value = _activeManifest.value.copy(assSubtitles = newAss)
        }
    }

    fun runAutonomousPipeline(topic: String) {
        viewModelScope.launch {
            try {
                val manifest = engine.executePipeline(
                    topic = topic,
                    tavilyKey = tavilyApiKey.value,
                    elevenLabsKey = elevenLabsApiKey.value,
                    pexelsKey = pexelsApiKey.value,
                    voiceId = VoiceDirector.DEFAULT_VOICE_ID,
                    subtitleSettings = _subtitleSettings.value
                )
                _activeManifest.value = manifest
                // Auto-save to Room database
                repository.saveProject(manifest)
            } catch (_: Exception) {}
        }
    }

    fun loadProject(project: ShortManifest) {
        _activeManifest.value = project
        _selectedTab.value = 0 // Switch to Studio player
    }

    fun deleteProject(id: Long) {
        viewModelScope.launch {
            repository.deleteProject(id)
        }
    }

    fun updateScene(sceneIndex: Int, text: String, visualQuery: String) {
        val currentScenes = _activeManifest.value.scenes.toMutableList()
        if (sceneIndex in currentScenes.indices) {
            currentScenes[sceneIndex] = currentScenes[sceneIndex].copy(
                text = text,
                visualQuery = visualQuery
            )
            val updatedManifest = _activeManifest.value.copy(scenes = currentScenes)
            _activeManifest.value = updatedManifest
        }
    }

    private fun createInitialProject(): ShortManifest {
        val rawScript = "At the bottom of the Mariana Trench, the water pressure is enough to crush an iron tank like a soda can. Yet, in absolute darkness, strange creatures thrive without sunlight. Scientists detected an unexplainable metallic sound echoing from the abyss, proving things exist that defy explanation."
        val words = VoiceDirector.synthesizeFallbackWordTimings(rawScript)
        val defaultSettings = SubtitleSettings()
        val ass = SubtitleDirector.generateAssContent(words, defaultSettings)

        val scenes = listOf(
            com.example.data.model.SceneItem(
                sceneIndex = 0,
                visualQuery = "deep dark ocean underwater abyss",
                text = "At the bottom of the Mariana Trench, the water pressure is enough to crush an iron tank like a soda can.",
                durationSeconds = 3.6f,
                fallbackColorHex = "#091b31"
            ),
            com.example.data.model.SceneItem(
                sceneIndex = 1,
                visualQuery = "deep sea glowing creatures alien bio",
                text = "Yet, in absolute darkness, strange creatures thrive without sunlight.",
                durationSeconds = 3.3f,
                fallbackColorHex = "#170f1c"
            ),
            com.example.data.model.SceneItem(
                sceneIndex = 2,
                visualQuery = "ocean sonar pulse sonar mystery",
                text = "Scientists detected an unexplainable metallic sound echoing from the abyss...",
                durationSeconds = 3.1f,
                fallbackColorHex = "#1e130c"
            ),
            com.example.data.model.SceneItem(
                sceneIndex = 3,
                visualQuery = "deep dark ocean underwater abyss",
                text = "Proving things exist that defy explanation.",
                durationSeconds = 2.8f,
                fallbackColorHex = "#0a2618"
            )
        )

        return ShortManifest(
            topic = "Mariana Trench Mysteries",
            title = "What They Found at the Bottom Terrified Everyone 🌊 #Shorts",
            description = "The darkest mysteries hidden miles under the ocean. #OceanMysteries #ScienceFacts #Shorts",
            tags = listOf("Ocean", "Science", "Mystery", "Shorts", "Facts", "Nature"),
            scenes = scenes,
            words = words,
            assSubtitles = ass,
            totalDurationSeconds = words.lastOrNull()?.endSeconds ?: 12.8f
        )
    }
}
