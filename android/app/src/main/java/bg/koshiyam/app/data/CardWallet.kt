package bg.koshiyam.app.data
import android.content.Context
import bg.koshiyam.app.data.remote.AppJson
import bg.koshiyam.app.data.secure.KeystoreCipher
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.postgrest.from
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerialName
import kotlinx.serialization.builtins.ListSerializer

@Serializable
data class LoyaltyCard(val id:String,@SerialName("owner_id") val ownerId:String,@SerialName("chain_code") val chainCode:String,val label:String,@SerialName("barcode_value") val barcodeValue:String,@SerialName("barcode_format") val barcodeFormat:String)
/** Per-account AES-GCM cache; barcode numbers never enter Room, logs, backups or analytics. */
class CardWallet(context:Context,private val supabase:SupabaseClient){
 private val prefs=context.getSharedPreferences("secure_card_wallet",Context.MODE_PRIVATE)
 private val cipher=KeystoreCipher("koshiyam_card_wallet")
 private val serializer=ListSerializer(LoyaltyCard.serializer())
 fun cached():List<LoyaltyCard>{val uid=supabase.auth.currentUserOrNull()?.id?:prefs.getString("last_owner",null)?.let(cipher::decrypt)?:return emptyList();return runCatching{prefs.getString(uid,null)?.let(cipher::decrypt)?.let{AppJson.decodeFromString(serializer,it)}?.filter{it.ownerId==uid}.orEmpty()}.getOrDefault(emptyList())}
 suspend fun refresh():List<LoyaltyCard> = withContext(Dispatchers.IO){
  val uid=supabase.auth.currentUserOrNull()?.id?:error("Connect first")
  val cards=supabase.from("loyalty_cards").select{filter{eq("owner_id",uid)};limit(20)}.decodeList<LoyaltyCard>()
  require(cards.all{it.ownerId==uid})
  if(supabase.auth.currentUserOrNull()?.id==uid)prefs.edit().putString("last_owner",cipher.encrypt(uid)).putString(uid,cipher.encrypt(AppJson.encodeToString(serializer,cards))).commit()
  cards
 }
 fun clear(){prefs.edit().clear().commit()}
}
