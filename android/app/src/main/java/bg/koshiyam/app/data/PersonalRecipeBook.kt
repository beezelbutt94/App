package bg.koshiyam.app.data
import android.content.Context
import bg.koshiyam.app.data.remote.AppJson
import bg.koshiyam.app.data.secure.KeystoreCipher
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.postgrest.from
import io.github.jan.supabase.postgrest.query.Columns
import io.github.jan.supabase.postgrest.query.Order
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerialName
import kotlinx.serialization.builtins.ListSerializer

@Serializable
data class PersonalRecipeDraft(val id:String,@SerialName("owner_id")val ownerId:String,val title:String,@SerialName("source_url")val sourceUrl:String?=null,@SerialName("ingredients_text")val ingredients:String="",@SerialName("instructions_text")val instructions:String="",@SerialName("updated_at")val updatedAt:String)
@Serializable
private data class RecipeRevision(val id:String,@SerialName("updated_at")val updatedAt:String)
/** A compact revision manifest avoids downloading unchanged personal recipe text. */
class PersonalRecipeBook(context:Context,private val supabase:SupabaseClient){
 private val prefs=context.getSharedPreferences("secure_personal_recipes",Context.MODE_PRIVATE)
 private val cipher=KeystoreCipher("koshiyam_personal_recipes")
 private val serializer=ListSerializer(PersonalRecipeDraft.serializer())
 fun cached():List<PersonalRecipeDraft>{val uid=supabase.auth.currentUserOrNull()?.id?:prefs.getString("last_owner",null)?.let(cipher::decrypt)?:return emptyList();return runCatching{prefs.getString(uid,null)?.let(cipher::decrypt)?.let{AppJson.decodeFromString(serializer,it)}?.filter{it.ownerId==uid}.orEmpty()}.getOrDefault(emptyList())}
 suspend fun refresh():List<PersonalRecipeDraft> = withContext(Dispatchers.IO){
  val uid=supabase.auth.currentUserOrNull()?.id?:error("Connect first")
  val old=cached().associateBy{it.id}
  val manifest=supabase.from("personal_recipe_drafts").select(Columns.list("id","updated_at")){filter{eq("owner_id",uid)};order("created_at",Order.DESCENDING);limit(200)}.decodeList<RecipeRevision>()
  val changed=manifest.filter{old[it.id]?.updatedAt!=it.updatedAt}.map{it.id}
  val updates=changed.chunked(40).flatMap{ids->supabase.from("personal_recipe_drafts").select(Columns.list("id","owner_id","title","source_url","ingredients_text","instructions_text","updated_at")){filter{eq("owner_id",uid);isIn("id",ids)}}.decodeList<PersonalRecipeDraft>()}.associateBy{it.id}
  val recipes=manifest.mapNotNull{updates[it.id]?:old[it.id]}.filter{it.ownerId==uid}
  if(supabase.auth.currentUserOrNull()?.id==uid)prefs.edit().putString("last_owner",cipher.encrypt(uid)).putString(uid,cipher.encrypt(AppJson.encodeToString(serializer,recipes))).commit()
  recipes
 }
 fun clear(){prefs.edit().clear().commit()}
}
