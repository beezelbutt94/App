package com.example.data.repository

import com.example.data.db.ShortProjectDao
import com.example.data.db.ShortProjectEntity
import com.example.data.model.SceneItem
import com.example.data.model.ShortManifest
import com.example.data.model.WordTiming
import com.squareup.moshi.Moshi
import com.squareup.moshi.Types
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

class ShortsRepository(private val dao: ShortProjectDao) {

    private val moshi = Moshi.Builder().build()
    private val stringListType = Types.newParameterizedType(List::class.java, String::class.java)
    private val stringListAdapter = moshi.adapter<List<String>>(stringListType)

    fun getAllProjects(): Flow<List<ShortManifest>> {
        return dao.getAllProjects().map { list ->
            list.map { entity -> mapEntityToManifest(entity) }
        }
    }

    suspend fun saveProject(manifest: ShortManifest): Long {
        val entity = mapManifestToEntity(manifest)
        return dao.insertProject(entity)
    }

    suspend fun deleteProject(id: Long) {
        dao.deleteProjectById(id)
    }

    private fun mapEntityToManifest(entity: ShortProjectEntity): ShortManifest {
        val tags = try {
            stringListAdapter.fromJson(entity.tagsJson) ?: emptyList()
        } catch (_: Exception) {
            emptyList()
        }

        val scenes = parseScenesJson(entity.scenesJson)
        val words = parseWordsJson(entity.wordsJson)

        return ShortManifest(
            id = entity.id,
            topic = entity.topic,
            title = entity.title,
            description = entity.description,
            tags = tags,
            scenes = scenes,
            totalDurationSeconds = entity.totalDurationSeconds,
            assSubtitles = entity.assSubtitles,
            words = words,
            youtubeVideoId = entity.youtubeVideoId,
            createdAt = entity.createdAt
        )
    }

    private fun mapManifestToEntity(manifest: ShortManifest): ShortProjectEntity {
        val tagsJson = stringListAdapter.toJson(manifest.tags)
        val scenesJson = serializeScenes(manifest.scenes)
        val wordsJson = serializeWords(manifest.words)

        return ShortProjectEntity(
            id = manifest.id,
            topic = manifest.topic,
            title = manifest.title,
            description = manifest.description,
            tagsJson = tagsJson,
            scenesJson = scenesJson,
            wordsJson = wordsJson,
            assSubtitles = manifest.assSubtitles,
            totalDurationSeconds = manifest.totalDurationSeconds,
            youtubeVideoId = manifest.youtubeVideoId,
            createdAt = manifest.createdAt
        )
    }

    private fun serializeScenes(scenes: List<SceneItem>): String {
        val sb = StringBuilder("[")
        scenes.forEachIndexed { index, s ->
            val escapedText = s.text.replace("\"", "\\\"").replace("\n", " ")
            val escapedQuery = s.visualQuery.replace("\"", "\\\"")
            val videoUrlStr = if (s.videoUrl != null) "\"${s.videoUrl}\"" else "null"
            sb.append("""{"sceneIndex":${s.sceneIndex},"visualQuery":"$escapedQuery","text":"$escapedText","durationSeconds":${s.durationSeconds},"videoUrl":$videoUrlStr,"fallbackColorHex":"${s.fallbackColorHex}"}""")
            if (index < scenes.size - 1) sb.append(",")
        }
        sb.append("]")
        return sb.toString()
    }

    private fun parseScenesJson(json: String): List<SceneItem> {
        val list = mutableListOf<SceneItem>()
        try {
            val jsonArray = org.json.JSONArray(json)
            for (i in 0 until jsonArray.length()) {
                val obj = jsonArray.getJSONObject(i)
                val videoUrl = if (obj.has("videoUrl") && !obj.isNull("videoUrl")) obj.getString("videoUrl") else null
                list.add(
                    SceneItem(
                        sceneIndex = obj.optInt("sceneIndex", i),
                        visualQuery = obj.optString("visualQuery", ""),
                        text = obj.optString("text", ""),
                        durationSeconds = obj.optDouble("durationSeconds", 3.0).toFloat(),
                        videoUrl = videoUrl,
                        fallbackColorHex = obj.optString("fallbackColorHex", "#091b31")
                    )
                )
            }
        } catch (_: Exception) {}
        return list
    }

    private fun serializeWords(words: List<WordTiming>): String {
        val sb = StringBuilder("[")
        words.forEachIndexed { index, w ->
            val escapedWord = w.word.replace("\"", "\\\"")
            sb.append("""{"word":"$escapedWord","startSeconds":${w.startSeconds},"endSeconds":${w.endSeconds}}""")
            if (index < words.size - 1) sb.append(",")
        }
        sb.append("]")
        return sb.toString()
    }

    private fun parseWordsJson(json: String): List<WordTiming> {
        val list = mutableListOf<WordTiming>()
        try {
            val jsonArray = org.json.JSONArray(json)
            for (i in 0 until jsonArray.length()) {
                val obj = jsonArray.getJSONObject(i)
                list.add(
                    WordTiming(
                        word = obj.optString("word", ""),
                        startSeconds = obj.optDouble("startSeconds", 0.0).toFloat(),
                        endSeconds = obj.optDouble("endSeconds", 0.0).toFloat()
                    )
                )
            }
        } catch (_: Exception) {}
        return list
    }
}
