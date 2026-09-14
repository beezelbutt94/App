package com.example.engine

import com.example.data.model.SceneItem
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

object VisualDirector {

    private val client = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .build()

    val PROCEDURAL_PALETTES = listOf(
        "#091b31", // Deep Oceanic Abyss
        "#1e130c", // Deep Magma Umber
        "#170f1c", // Cosmic Dark Violet
        "#0a2618", // Deep Emerald Void
        "#1a102f", // Electric Indigo Night
        "#240d12"  // Crimson Noir
    )

    suspend fun resolveSceneVisual(
        scene: SceneItem,
        apiKey: String
    ): SceneItem = withContext(Dispatchers.IO) {
        val cleanKey = apiKey.trim()
        val fallbackColor = PROCEDURAL_PALETTES[scene.sceneIndex % PROCEDURAL_PALETTES.size]

        if (cleanKey.isBlank() || cleanKey == "PLACEHOLDER_KEY") {
            return@withContext scene.copy(
                videoUrl = null,
                fallbackColorHex = fallbackColor
            )
        }

        try {
            val encodedQuery = URLEncoder.encode(scene.visualQuery, "UTF-8")
            val url = "https://api.pexels.com/videos/search?query=$encodedQuery&per_page=5&orientation=portrait"
            val request = Request.Builder()
                .url(url)
                .addHeader("Authorization", cleanKey)
                .build()

            val response = client.newCall(request).execute()
            if (response.isSuccessful) {
                val respBody = response.body?.string() ?: ""
                val root = JSONObject(respBody)
                val videos = root.optJSONArray("videos")
                if (videos != null && videos.length() > 0) {
                    val chosenVideo = videos.getJSONObject(0)
                    val videoFiles = chosenVideo.optJSONArray("video_files")
                    var bestLink: String? = null

                    if (videoFiles != null) {
                        for (j in 0 until videoFiles.length()) {
                            val vf = videoFiles.getJSONObject(j)
                            val width = vf.optInt("width", 0)
                            val height = vf.optInt("height", 0)
                            if (width == 1080 && height == 1920) {
                                bestLink = vf.optString("link")
                                break
                            }
                        }
                        if (bestLink == null && videoFiles.length() > 0) {
                            bestLink = videoFiles.getJSONObject(0).optString("link")
                        }
                    }

                    if (!bestLink.isNullOrBlank()) {
                        return@withContext scene.copy(
                            videoUrl = bestLink,
                            fallbackColorHex = fallbackColor
                        )
                    }
                }
            }
        } catch (_: Exception) {}

        scene.copy(
            videoUrl = null,
            fallbackColorHex = fallbackColor
        )
    }

    fun getFfmpegCropFilter(): String {
        return "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1"
    }
}
