package bg.koshiyam.app.domain

data class PairingQr(val id: String, val token: String)
fun parsePairingQr(raw: String): PairingQr? {
    val match = Regex("^koshiyam://pair#([0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12})\\.([A-Za-z0-9_-]{43})$").matchEntire(raw) ?: return null
    return PairingQr(match.groupValues[1], match.groupValues[2])
}
