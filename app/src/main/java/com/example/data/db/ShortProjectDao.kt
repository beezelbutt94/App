package com.example.data.db

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Update
import kotlinx.coroutines.flow.Flow

@Dao
interface ShortProjectDao {
    @Query("SELECT * FROM short_projects ORDER BY createdAt DESC")
    fun getAllProjects(): Flow<List<ShortProjectEntity>>

    @Query("SELECT * FROM short_projects WHERE id = :id")
    fun getProjectById(id: Long): Flow<ShortProjectEntity?>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertProject(project: ShortProjectEntity): Long

    @Update
    suspend fun updateProject(project: ShortProjectEntity)

    @Query("DELETE FROM short_projects WHERE id = :id")
    suspend fun deleteProjectById(id: Long)

    @Query("DELETE FROM short_projects")
    suspend fun clearAll()
}
