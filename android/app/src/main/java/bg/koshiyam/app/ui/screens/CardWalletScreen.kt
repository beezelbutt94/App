package bg.koshiyam.app.ui.screens
import android.graphics.Bitmap
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import bg.koshiyam.app.KoShiYamApp
import bg.koshiyam.app.data.LoyaltyCard
import bg.koshiyam.app.ui.components.openInBrowser
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.MultiFormatWriter
import kotlinx.coroutines.launch

fun cardBarcode(card:LoyaltyCard):Bitmap{
 val format=BarcodeFormat.valueOf(card.barcodeFormat)
 val height=if(format==BarcodeFormat.QR_CODE)600 else 220
 val bits=MultiFormatWriter().encode(card.barcodeValue,format,900,height,mapOf(EncodeHintType.MARGIN to 20))
 val pixels=IntArray(bits.width*bits.height){i->if(bits[i%bits.width,i/bits.width])android.graphics.Color.BLACK else android.graphics.Color.WHITE}
 return Bitmap.createBitmap(pixels,bits.width,bits.height,Bitmap.Config.ARGB_8888)
}
@Composable
fun CardWalletScreen(onBack:()->Unit){
 val context=LocalContext.current
 val wallet=(context.applicationContext as KoShiYamApp).container.wallet
 val scope=rememberCoroutineScope()
 var cards by remember { mutableStateOf(wallet.cached()) }
 var busy by remember { mutableStateOf(false) }
 var error by remember { mutableStateOf<String?>(null) }
 suspend fun refresh(){busy=true;error=null;try{cards=wallet.refresh()}catch(_:Exception){error="Няма връзка. Показваме последно запазените карти."}finally{busy=false}}
 LaunchedEffect(Unit){refresh()}
 LazyColumn(Modifier.fillMaxSize(),contentPadding=PaddingValues(16.dp),verticalArrangement=Arrangement.spacedBy(16.dp)){
  item{TextButton(onClick=onBack){Text("← Назад")};Text("Моите карти",style=MaterialTheme.typography.headlineMedium);Text("Запазените карти работят и без интернет. Променящите се QR и купони изискват приложението на търговеца.");Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){Button(onClick={scope.launch{refresh()}},enabled=!busy){Text(if(busy)"Обновяваме…" else "Синхронизирай")};OutlinedButton(onClick={openInBrowser(context,"https://koshiyam.app/app/cards")}){Text("Добави карта")}}}
  error?.let{item{Text(it,color=MaterialTheme.colorScheme.error)}}
  if(cards.isEmpty())item{Text("Нямаш запазени карти. Добави ги в сайта и синхронизирай, докато имаш интернет.")}
  items(cards,key={it.id}){card->Card(Modifier.fillMaxWidth()){Column(Modifier.padding(18.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){Text(card.chainCode.uppercase(),style=MaterialTheme.typography.labelMedium);Text(card.label,style=MaterialTheme.typography.titleLarge);val image=remember(card.barcodeValue,card.barcodeFormat){runCatching{cardBarcode(card).asImageBitmap()}.getOrNull()};if(image!=null)Image(image,contentDescription="Баркод на ${card.label}",modifier=Modifier.fillMaxWidth().height(if(card.barcodeFormat=="QR_CODE")260.dp else 140.dp).background(Color.White));else Text("Този формат не може да се покаже. Провери картата в сайта.");Text(card.barcodeValue,style=MaterialTheme.typography.bodyMedium)}}}
 }
}
