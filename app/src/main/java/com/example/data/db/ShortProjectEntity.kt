package com.example.data.db

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "short_projects")
data class ShortProjectEntity(
    @PrimaryKey(autoGenerate = true)
    val id: Long = 0,
    val topic: String,
    val title: String,
    val description: String,
    val tagsJson: String,
    val scenesJson: String,
    val wordsJson: String,
    val assSubtitles: String,
    val totalDurationSeconds: Float,
    val youtubeVideoId: String?,
    val createdAt: Long = System.currentTimeMillis()
)
