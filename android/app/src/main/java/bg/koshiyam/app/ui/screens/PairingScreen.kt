package bg.koshiyam.app.ui.screens

import android.os.Build
import android.util.Base64
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import bg.koshiyam.app.KoShiYamApp
import bg.koshiyam.app.domain.parsePairingQr
import bg.koshiyam.app.ui.components.BarcodeScannerDialog
import bg.koshiyam.app.ui.components.openInBrowser
import com.google.mlkit.vision.barcode.common.Barcode
import io.github.jan.supabase.auth.auth
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.serialization.json.*
import java.security.SecureRandom

/** Pairing capabilities live in memory, never logs, saved state or analytics. */
@Composable
fun PairingScreen(locale: String) {
 val context = LocalContext.current
 val container = (context.applicationContext as KoShiYamApp).container
 val en = locale == "en"
 var scanning by remember { mutableStateOf(false) }
 var qr by remember { mutableStateOf<String?>(null) }
 var code by remember { mutableStateOf<String?>(null) }
 var busy by remember { mutableStateOf(false) }
 var error by remember { mutableStateOf<String?>(null) }
 LaunchedEffect(qr) {
  val parsed = qr?.let(::parsePairingQr) ?: return@LaunchedEffect
  busy = true; error = null; code = null
  try {
   val claim = Base64.encodeToString(ByteArray(32).also { SecureRandom().nextBytes(it) }, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
   val response = container.pairingApi.postPublic("/api/auth/pair", buildJsonObject {put("action","claim");put("id",parsed.id);put("token",parsed.token);put("claim",claim);put("device_name","${Build.MANUFACTURER} ${Build.MODEL}".take(80))})
   code = response["code"]?.jsonPrimitive?.content
   var done = false
   repeat(100) {
    if (!done) {
     delay(3000)
     val status = container.pairingApi.postPublic("/api/auth/pair", buildJsonObject {put("action","exchange");put("id",parsed.id);put("claim",claim)})
     if (status["status"]?.jsonPrimitive?.content == "paired") {
      val access = status["access_token"]?.jsonPrimitive?.content ?: throw IllegalStateException("Missing session")
      val refresh = status["refresh_token"]?.jsonPrimitive?.content ?: throw IllegalStateException("Missing session")
      container.menus.clearLocal()
      container.wallet.clear()
      container.personalRecipes.clear()
      bg.koshiyam.app.work.WorkScheduler.cancelAll(context)
      try {
       container.supabase.auth.importAuthToken(access, refresh, retrieveUser = true)
      } finally {
       // The previous account's jobs are gone; sync, reminders and promotion upkeep run again for whoever is signed in.
       bg.koshiyam.app.work.WorkScheduler.schedule(context)
      }
      done = true
     }
    }
   }
   if (!done) error = if(en) "Pairing expired. Scan a new QR code." else "Свързването изтече. Сканирай нов QR код."
  } catch (cancelled: CancellationException) { throw cancelled }
  catch (_: Exception) { error = if(en) "Could not pair. Generate a new QR code in web settings and try again." else "Неуспешно свързване. Създай нов QR код в уеб настройките и опитай отново." }
  finally { busy = false; code = null }
 }
 Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(24.dp), verticalArrangement=Arrangement.spacedBy(18.dp)) {
  Text("КоШиЯм",style=MaterialTheme.typography.displaySmall)
  Text(if(en) "Your menu, everywhere." else "Твоето меню. Навсякъде.",style=MaterialTheme.typography.headlineMedium)
  Text(if(en) "Sign up on koshiyam.app. In Settings, show the pairing QR, scan it here, then compare and approve the six-digit code on the web." else "Създай профил в koshiyam.app. В Настройки покажи QR за свързване, сканирай го тук, сравни шестцифрения код и потвърди в сайта.")
  Button(onClick={scanning=true},enabled=!busy,modifier=Modifier.fillMaxWidth()){Text(if(en) "Connect with QR" else "Свържи с QR")}
  OutlinedButton(onClick={openInBrowser(context,"https://koshiyam.app/app/preferences")},modifier=Modifier.fillMaxWidth()){Text(if(en) "Open web settings" else "Отвори уеб настройките")}
  if(busy){LinearProgressIndicator(Modifier.fillMaxWidth());Text(if(en) "Waiting for web approval…" else "Изчакваме потвърждение от сайта…")}
  code?.let{Text(it.chunked(3).joinToString(" "),style=MaterialTheme.typography.displayMedium);Text(if(en) "Approve only if this code matches the web screen." else "Потвърди само ако кодът съвпада с показания в сайта.")}
  if(busy)TextButton(onClick={qr=null;busy=false;code=null}){Text(if(en) "Cancel" else "Отмени")}
  error?.let{Text(it,color=MaterialTheme.colorScheme.error)}
  Text(if(en) "After sync, saved menus, recipes, shopping lists and cards remain available offline." else "След синхронизация запазените менюта, рецепти, покупки и карти са достъпни офлайн.",style=MaterialTheme.typography.bodySmall)
 }
 if(scanning) BarcodeScannerDialog(onBarcode={raw->scanning=false;if(parsePairingQr(raw)==null)error=if(en) "This is not a KoShiYam pairing QR." else "Това не е QR код за свързване с КоШиЯм." else {qr=raw;error=null}},onDismiss={scanning=false},formats=intArrayOf(Barcode.FORMAT_QR_CODE))
}
