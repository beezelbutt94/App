package bg.koshiyam.app.ui.screens

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.SystemUpdate
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import bg.koshiyam.app.R
import bg.koshiyam.app.data.remote.VersionPolicyDto

/** Shown instead of the app when this build is older than the backend supports. It cannot be dismissed. */
@Composable
fun ForceUpdateScreen(policy: VersionPolicyDto) {
    val context = LocalContext.current
    Scaffold { padding ->
        Column(
            Modifier.fillMaxSize().padding(padding).padding(24.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Icon(Icons.Default.SystemUpdate, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
            Text(stringResource(R.string.update_required_title), style = MaterialTheme.typography.headlineSmall, textAlign = TextAlign.Center)
            Text(
                stringResource(R.string.update_required_body, policy.latestVersionName),
                style = MaterialTheme.typography.bodyLarge, textAlign = TextAlign.Center,
            )
            Button(
                // ACTION_VIEW: a Play Store link opens the Play app, an APK link the browser's download.
                onClick = { runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(policy.downloadUrl))) } },
                enabled = policy.downloadUrl.isNotBlank(),
                modifier = Modifier.fillMaxWidth().height(52.dp),
            ) { Text(stringResource(R.string.update_now)) }
        }
    }
}
