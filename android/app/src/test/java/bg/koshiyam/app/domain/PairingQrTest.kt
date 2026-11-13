package bg.koshiyam.app.domain
import org.junit.Assert.*
import org.junit.Test
class PairingQrTest {
 @Test fun acceptsOnlyDedicatedFragmentCapabilities(){val token="A".repeat(43);assertNotNull(parsePairingQr("koshiyam://pair#11111111-1111-4111-8111-111111111111.$token"));for(raw in listOf("https://evil.test/#$token","koshiyam://auth#access_token=$token","koshiyam://pair#user-id.$token","koshiyam://pair#11111111-1111-4111-8111-111111111111.short"))assertNull(parsePairingQr(raw))}
}
