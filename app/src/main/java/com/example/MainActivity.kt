package com.example

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Movie
import androidx.compose.material.icons.filled.PlayCircle
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Subtitles
import androidx.compose.material.icons.filled.Terminal
import androidx.compose.material.icons.filled.VideoLibrary
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.ui.screens.FFmpegDeployScreen
import com.example.ui.screens.ProjectsArchiveScreen
import com.example.ui.screens.ScriptScenesScreen
import com.example.ui.screens.SettingsScreen
import com.example.ui.screens.StudioConsoleScreen
import com.example.ui.screens.SubtitlesAssScreen
import com.example.ui.theme.MyApplicationTheme
import com.example.viewmodel.ShortsStudioViewModel

class MainActivity : ComponentActivity() {

  private val viewModel: ShortsStudioViewModel by viewModels()

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    enableEdgeToEdge()
    setContent {
      MyApplicationTheme {
        ShortsEngineApp(viewModel = viewModel)
      }
    }
  }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ShortsEngineApp(
    viewModel: ShortsStudioViewModel,
    modifier: Modifier = Modifier
) {
  val selectedTab by viewModel.selectedTab.collectAsState()

  Scaffold(
      modifier = modifier.fillMaxSize().background(Color(0xFF070B14)),
      contentWindowInsets = WindowInsets.systemBars,
      topBar = {
        TopAppBar(
            title = {
              Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    modifier = Modifier
                        .size(36.dp)
                        .clip(RoundedCornerShape(8.dp))
                        .background(Color(0xFFEF4444)),
                    contentAlignment = Alignment.Center
                ) {
                  Icon(
                      imageVector = Icons.Default.PlayCircle,
                      contentDescription = "Shorts Engine Logo",
                      tint = Color.White,
                      modifier = Modifier.size(24.dp)
                  )
                }
                Spacer(modifier = Modifier.width(10.dp))
                Column {
                  Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        text = "Shorts Engine",
                        style = MaterialTheme.typography.titleMedium.copy(
                            fontWeight = FontWeight.ExtraBold,
                            color = Color.White
                        )
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Surface(
                        shape = RoundedCornerShape(4.dp),
                        color = Color(0xFFEF4444).copy(alpha = 0.2f),
                        border = androidx.compose.foundation.BorderStroke(0.5.dp, Color(0xFFEF4444))
                    ) {
                      Text(
                          text = "PRO",
                          modifier = Modifier.padding(horizontal = 4.dp, vertical = 1.dp),
                          style = MaterialTheme.typography.labelSmall.copy(
                              color = Color(0xFFFF8080),
                              fontWeight = FontWeight.Bold,
                              fontSize = 9.sp
                          )
                      )
                    }
                  }
                  Text(
                      text = "Autonomous 9:16 Video Production Suite",
                      style = MaterialTheme.typography.labelSmall.copy(
                          color = Color(0xFF94A3B8),
                          fontSize = 10.sp
                      )
                  )
                }
              }
            },
            colors = TopAppBarDefaults.topAppBarColors(
                containerColor = Color(0xFF090D16)
            ),
            modifier = Modifier.testTag("app_top_bar")
        )
      },
      bottomBar = {
        NavigationBar(
            containerColor = Color(0xFF090D16),
            tonalElevation = 8.dp,
            modifier = Modifier.testTag("app_bottom_nav")
        ) {
          NavigationBarItem(
              selected = selectedTab == 0,
              onClick = { viewModel.selectTab(0) },
              icon = { Icon(Icons.Default.PlayCircle, contentDescription = "Studio") },
              label = { Text("Studio", fontSize = 11.sp, fontWeight = FontWeight.SemiBold) },
              colors = navItemColors(),
              modifier = Modifier.testTag("nav_tab_studio")
          )
          NavigationBarItem(
              selected = selectedTab == 1,
              onClick = { viewModel.selectTab(1) },
              icon = { Icon(Icons.Default.Movie, contentDescription = "Scenes") },
              label = { Text("Scenes", fontSize = 11.sp, fontWeight = FontWeight.SemiBold) },
              colors = navItemColors(),
              modifier = Modifier.testTag("nav_tab_scenes")
          )
          NavigationBarItem(
              selected = selectedTab == 2,
              onClick = { viewModel.selectTab(2) },
              icon = { Icon(Icons.Default.Subtitles, contentDescription = "ASS Subtitles") },
              label = { Text("Subtitles", fontSize = 11.sp, fontWeight = FontWeight.SemiBold) },
              colors = navItemColors(),
              modifier = Modifier.testTag("nav_tab_subtitles")
          )
          NavigationBarItem(
              selected = selectedTab == 3,
              onClick = { viewModel.selectTab(3) },
              icon = { Icon(Icons.Default.Terminal, contentDescription = "FFmpeg") },
              label = { Text("FFmpeg", fontSize = 11.sp, fontWeight = FontWeight.SemiBold) },
              colors = navItemColors(),
              modifier = Modifier.testTag("nav_tab_ffmpeg")
          )
          NavigationBarItem(
              selected = selectedTab == 4,
              onClick = { viewModel.selectTab(4) },
              icon = { Icon(Icons.Default.VideoLibrary, contentDescription = "Archive") },
              label = { Text("Archive", fontSize = 11.sp, fontWeight = FontWeight.SemiBold) },
              colors = navItemColors(),
              modifier = Modifier.testTag("nav_tab_archive")
          )
          NavigationBarItem(
              selected = selectedTab == 5,
              onClick = { viewModel.selectTab(5) },
              icon = { Icon(Icons.Default.Settings, contentDescription = "Settings") },
              label = { Text("Settings", fontSize = 11.sp, fontWeight = FontWeight.SemiBold) },
              colors = navItemColors(),
              modifier = Modifier.testTag("nav_tab_settings")
          )
        }
      }
  ) { innerPadding ->
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF070B14))
            .padding(innerPadding)
    ) {
      when (selectedTab) {
        0 -> StudioConsoleScreen(viewModel = viewModel)
        1 -> ScriptScenesScreen(viewModel = viewModel)
        2 -> SubtitlesAssScreen(viewModel = viewModel)
        3 -> FFmpegDeployScreen(viewModel = viewModel)
        4 -> ProjectsArchiveScreen(viewModel = viewModel)
        5 -> SettingsScreen(viewModel = viewModel)
      }
    }
  }
}

@Composable
private fun navItemColors() = NavigationBarItemDefaults.colors(
    selectedIconColor = Color(0xFFEF4444),
    selectedTextColor = Color(0xFFEF4444),
    unselectedIconColor = Color(0xFF64748B),
    unselectedTextColor = Color(0xFF64748B),
    indicatorColor = Color(0xFFEF4444).copy(alpha = 0.15f)
)

@Composable
fun Greeting(name: String, modifier: Modifier = Modifier) {
  Text(text = "Hello $name!", modifier = modifier)
}

@Preview(showBackground = true)
@Composable
fun GreetingPreview() {
  MyApplicationTheme { Greeting("Android") }
}
