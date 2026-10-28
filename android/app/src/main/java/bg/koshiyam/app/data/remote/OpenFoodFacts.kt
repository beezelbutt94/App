package bg.koshiyam.app.data.remote

import bg.koshiyam.app.BuildConfig
import io.ktor.client.HttpClient
import io.ktor.client.engine.okhttp.OkHttp
import io.ktor.client.plugins.HttpTimeout
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.parameter
import io.ktor.client.statement.bodyAsText
import io.ktor.http.isSuccess
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/**
 * Open Food Facts (open database, ODbL): product name for a scanned barcode. Only the barcode is sent;
 * nothing about the user.
 */
class OpenFoodFacts {
    private val http = HttpClient(OkHttp) {
        install(HttpTimeout) { requestTimeoutMillis = 10_000 }
        expectSuccess = false
    }

    @Serializable
    private data class Response(val status: Int = 0, val product: Product? = null)

    @Serializable
    private data class Product(
        @SerialName("product_name_bg") val nameBg: String? = null,
        @SerialName("product_name") val name: String? = null,
        @SerialName("generic_name") val genericName: String? = null,
        val brands: String? = null,
    )

    /** "Слънчогледово олио Бисер", or null when the product is unknown; throws when offline. */
    suspend fun productName(barcode: String): String? {
        require(barcode.all { it.isDigit() } && barcode.length in 8..14) { "not a product barcode" }
        val response = http.get("https://world.openfoodfacts.org/api/v2/product/$barcode.json") {
            parameter("fields", "product_name_bg,product_name,generic_name,brands")
            // Open Food Facts asks apps to identify themselves.
            header("User-Agent", "KoShiYam/${BuildConfig.VERSION_NAME} (support@koshiyam.app)")
        }
        if (!response.status.isSuccess()) return null
        val body = AppJson.decodeFromString(Response.serializer(), response.bodyAsText())
        val p = body.product?.takeIf { body.status == 1 } ?: return null
        val name = listOf(p.nameBg, p.name, p.genericName).firstOrNull { !it.isNullOrBlank() } ?: return null
        val brand = p.brands?.substringBefore(',')?.trim()
        return if (brand.isNullOrEmpty() || name.contains(brand, ignoreCase = true)) name.trim() else "${name.trim()} $brand"
    }
}
