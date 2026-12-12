package bg.koshiyam.app.domain

import java.time.Duration
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter

/** Timestamps as the database and the payment records carry them. */
object ServerTime {
    private val OFFSET = Regex("[+-]\\d{2}:\\d{2}$")
    private val HOURS_ONLY_OFFSET = Regex("[+-]\\d{2}$")

    /**
     * Reads "2026-12-06T10:00:00.123456+00:00" (the database API), the same with "Z", "2026-12-06 10:00:00+00" (the
     * database's own text form), and a value without a zone (which means UTC). Null for anything else. The text is
     * read as a date-time with an offset on purpose: `Instant.parse` takes "+00:00" only on newer Android versions
     * and fails on the older ones the app supports.
     */
    fun parse(text: String?): Instant? {
        if (text.isNullOrBlank()) return null
        val iso = text.trim().replace(' ', 'T')
        // Only the time can end in an offset; a date ends in "-06" as well.
        val time = iso.substringAfter('T', "")
        val withZone = when {
            iso.endsWith("Z") || OFFSET.containsMatchIn(time) -> iso
            HOURS_ONLY_OFFSET.containsMatchIn(time) -> "$iso:00"
            else -> "${iso}Z"
        }
        return runCatching { OffsetDateTime.parse(withZone).toInstant() }.getOrNull()
    }
}

/**
 * The server's time, as far as the app has seen it. A rule that compares a server timestamp with "now" (is this menu
 * still being generated?) asks this clock, because a phone's own clock can be set by hand and be minutes or hours off.
 * Until a response has been seen it is the phone's clock.
 */
class ServerClock(private val device: () -> Instant = Instant::now) {
    /** How far the server is ahead of the phone. */
    @Volatile
    private var ahead: Duration = Duration.ZERO

    /** Takes the time from the `Date` header of a response from our API. Anything unreadable changes nothing. */
    fun observe(dateHeader: String?) {
        val server = dateHeader?.let {
            runCatching { ZonedDateTime.parse(it.trim(), DateTimeFormatter.RFC_1123_DATE_TIME).toInstant() }.getOrNull()
        } ?: return
        ahead = Duration.between(device(), server)
    }

    fun now(): Instant = device().plus(ahead)
}
