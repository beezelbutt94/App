package com.example.engine

import com.example.data.model.ShortManifest
import org.json.JSONArray
import org.json.JSONObject

object YouTubeManager {

    data class YouTubeUploadConfig(
        val categoryId: String = "27", // Education
        val privacyStatus: String = "public",
        val selfDeclaredMadeForKids: Boolean = false,
        val isShortsOptimized: Boolean = true
    )

    fun buildUploadMetadataPayload(
        manifest: ShortManifest,
        config: YouTubeUploadConfig = YouTubeUploadConfig()
    ): String {
        val snippet = JSONObject().apply {
            put("title", manifest.title.take(100))
            put("description", "${manifest.description}\n\n#Shorts #YouTubeShorts")
            put("tags", JSONArray(manifest.tags))
            put("categoryId", config.categoryId)
        }

        val status = JSONObject().apply {
            put("privacyStatus", config.privacyStatus)
            put("selfDeclaredMadeForKids", config.selfDeclaredMadeForKids)
        }

        val root = JSONObject().apply {
            put("snippet", snippet)
            put("status", status)
        }

        return root.toString(2)
    }

    fun getResumableUploadEndpoint(apiKey: String): String {
        return "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status"
    }
}
