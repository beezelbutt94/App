package com.example.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Key
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Movie
import androidx.compose.material.icons.filled.Psychology
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.viewmodel.ShortsStudioViewModel

@Composable
fun SettingsScreen(
    viewModel: ShortsStudioViewModel,
    modifier: Modifier = Modifier
) {
    val elevenKey by viewModel.elevenLabsApiKey.collectAsState()
    val pexelsKey by viewModel.pexelsApiKey.collectAsState()
    val tavilyKey by viewModel.tavilyApiKey.collectAsState()

    LazyColumn(
        modifier = modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        item {
            Card(
                modifier = Modifier.fillMaxWidth().testTag("api_keys_card"),
                shape = RoundedCornerShape(16.dp),
                colors = CardDefaults.cardColors(containerColor = Color(0xFF0F172A)),
                border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFF1E293B))
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(
                                imageVector = Icons.Default.Key,
                                contentDescription = null,
                                tint = Color(0xFFF59E0B),
                                modifier = Modifier.size(20.dp)
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = "Production API Configurations",
                                style = MaterialTheme.typography.titleMedium.copy(
                                    fontWeight = FontWeight.Bold,
                                    color = Color.White
                                )
                            )
                        }

                        Surface(
                            shape = RoundedCornerShape(6.dp),
                            color = Color(0xFF10B981).copy(alpha = 0.15f)
                        ) {
                            Text(
                                text = "Zero Crash Fallbacks",
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                                style = MaterialTheme.typography.labelSmall.copy(
                                    color = Color(0xFF10B981),
                                    fontWeight = FontWeight.Bold
                                )
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(8.dp))

                    Text(
                        text = "You can securely configure your external API keys here or via the AI Studio Secrets panel. If no keys are provided, the engine automatically activates high-precision procedural fallbacks for 100% execution reliability.",
                        style = MaterialTheme.typography.bodySmall.copy(
                            color = Color(0xFF94A3B8),
                            lineHeight = 16.sp
                        )
                    )

                    Spacer(modifier = Modifier.height(14.dp))

                    // ElevenLabs Key
                    OutlinedTextField(
                        value = if (elevenKey == "PLACEHOLDER_KEY") "" else elevenKey,
                        onValueChange = { viewModel.elevenLabsApiKey.value = it },
                        label = { Text("ElevenLabs API Key (/with-timestamps)", color = Color(0xFF94A3B8), fontSize = 11.sp) },
                        placeholder = { Text("xi-api-key...", color = Color(0xFF64748B)) },
                        leadingIcon = {
                            Icon(imageVector = Icons.Default.Mic, contentDescription = null, tint = Color(0xFFA855F7), modifier = Modifier.size(18.dp))
                        },
                        modifier = Modifier.fillMaxWidth().testTag("elevenlabs_key_input"),
                        singleLine = true,
                        shape = RoundedCornerShape(10.dp),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedTextColor = Color.White,
                            unfocusedTextColor = Color.White,
                            focusedBorderColor = Color(0xFF38BDF8),
                            unfocusedBorderColor = Color(0xFF334155),
                            focusedContainerColor = Color(0xFF070B14),
                            unfocusedContainerColor = Color(0xFF070B14)
                        )
                    )

                    Spacer(modifier = Modifier.height(10.dp))

                    // Pexels Key
                    OutlinedTextField(
                        value = if (pexelsKey == "PLACEHOLDER_KEY") "" else pexelsKey,
                        onValueChange = { viewModel.pexelsApiKey.value = it },
                        label = { Text("Pexels Video API Key (9:16 Stock Footage)", color = Color(0xFF94A3B8), fontSize = 11.sp) },
                        placeholder = { Text("pexels api key...", color = Color(0xFF64748B)) },
                        leadingIcon = {
                            Icon(imageVector = Icons.Default.Movie, contentDescription = null, tint = Color(0xFF38BDF8), modifier = Modifier.size(18.dp))
                        },
                        modifier = Modifier.fillMaxWidth().testTag("pexels_key_input"),
                        singleLine = true,
                        shape = RoundedCornerShape(10.dp),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedTextColor = Color.White,
                            unfocusedTextColor = Color.White,
                            focusedBorderColor = Color(0xFF38BDF8),
                            unfocusedBorderColor = Color(0xFF334155),
                            focusedContainerColor = Color(0xFF070B14),
                            unfocusedContainerColor = Color(0xFF070B14)
                        )
                    )

                    Spacer(modifier = Modifier.height(10.dp))

                    // Tavily Key
                    OutlinedTextField(
                        value = if (tavilyKey == "PLACEHOLDER_KEY") "" else tavilyKey,
                        onValueChange = { viewModel.tavilyApiKey.value = it },
                        label = { Text("Tavily Viral Research API Key", color = Color(0xFF94A3B8), fontSize = 11.sp) },
                        placeholder = { Text("tvly-...", color = Color(0xFF64748B)) },
                        leadingIcon = {
                            Icon(imageVector = Icons.Default.Psychology, contentDescription = null, tint = Color(0xFF10B981), modifier = Modifier.size(18.dp))
                        },
                        modifier = Modifier.fillMaxWidth().testTag("tavily_key_input"),
                        singleLine = true,
                        shape = RoundedCornerShape(10.dp),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedTextColor = Color.White,
                            unfocusedTextColor = Color.White,
                            focusedBorderColor = Color(0xFF38BDF8),
                            unfocusedBorderColor = Color(0xFF334155),
                            focusedContainerColor = Color(0xFF070B14),
                            unfocusedContainerColor = Color(0xFF070B14)
                        )
                    )
                }
            }
        }
    }
}
