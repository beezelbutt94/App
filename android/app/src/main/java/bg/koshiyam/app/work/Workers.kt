package bg.koshiyam.app.work

import android.Manifest
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import bg.koshiyam.app.KoShiYamApp
import bg.koshiyam.app.MainActivity
import bg.koshiyam.app.R
import bg.koshiyam.app.domain.Money
import java.time.Duration
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.util.concurrent.TimeUnit

object WorkScheduler {
    private const val SYNC = "sync"
    private const val REMINDER = "cook_reminder"
    private const val PLAN_POLL = "plan_poll"

    fun schedule(context: Context) {
        val wm = WorkManager.getInstance(context)
        // Refresh plans/offers twice a day on any network when the battery is fine.
        val sync = PeriodicWorkRequestBuilder<SyncWorker>(12, TimeUnit.HOURS)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).setRequiresBatteryNotLow(true).build())
            .build()
        wm.enqueueUniquePeriodicWork(SYNC, ExistingPeriodicWorkPolicy.KEEP, sync)
        // Morning reminder for food that must be cooked today; runs offline from the Room cache.
        val reminder = PeriodicWorkRequestBuilder<CookReminderWorker>(24, TimeUnit.HOURS)
            .setInitialDelay(delayUntil(LocalTime.of(9, 0)).toMinutes(), TimeUnit.MINUTES)
            .build()
        wm.enqueueUniquePeriodicWork(REMINDER, ExistingPeriodicWorkPolicy.UPDATE, reminder)
    }

    /** After starting a generation: check back once a minute until the plan is ready, then notify. */
    fun pollForPlan(context: Context) {
        val request = OneTimeWorkRequestBuilder<SyncWorker>()
            .setInitialDelay(45, TimeUnit.SECONDS)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork(PLAN_POLL, ExistingWorkPolicy.REPLACE, request)
    }

    fun cancelAll(context: Context) = WorkManager.getInstance(context).cancelAllWork()

    internal fun delayUntil(time: LocalTime, now: LocalDateTime = LocalDateTime.now()): Duration {
        var next = now.toLocalDate().atTime(time)
        if (!next.isAfter(now)) next = next.plusDays(1)
        return Duration.between(now, next)
    }
}

/** Pushes offline check-offs, refreshes the latest plan and announces when a new plan is ready. */
class SyncWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val container = (applicationContext as KoShiYamApp).container
        if (container.auth.userId == null) return Result.success()
        return try {
            container.menus.pushPendingChecks()
            val before = container.database.menus().latestOnce()
            val menu = container.menus.refresh()
            when {
                menu?.status == "generating" && runAttemptCount < 10 -> Result.retry()
                menu?.status == "ready" && before?.status == "generating" && before.id == menu.id -> {
                    notify(
                        applicationContext, 2,
                        applicationContext.getString(R.string.notif_plan_ready_title),
                        applicationContext.getString(
                            R.string.notif_plan_ready_body, menu.days, Money.format(menu.totalCostEur ?: 0.0),
                            Money.format(menu.savingsEur ?: 0.0),
                        ),
                    )
                    Result.success()
                }
                else -> Result.success()
            }
        } catch (e: Exception) {
            if (runAttemptCount < 5) Result.retry() else Result.failure()
        }
    }
}

/** "Cook the discounted chicken from Kaufland today" — from the offline cache, no network needed. */
class CookReminderWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val container = (applicationContext as KoShiYamApp).container
        val due = container.database.grocery().dueOn(LocalDate.now().toString())
        if (due.isNotEmpty()) {
            val items = due.joinToString(", ") { item -> item.storeName?.let { "${item.displayName} ($it)" } ?: item.displayName }
            notify(
                applicationContext, 1,
                applicationContext.getString(R.string.notif_cook_today_title),
                applicationContext.getString(R.string.notif_cook_today_body, items),
            )
        }
        return Result.success()
    }
}

@android.annotation.SuppressLint("MissingPermission") // checked on the first line
internal fun notify(context: Context, id: Int, title: String, body: String) {
    if (ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED &&
        android.os.Build.VERSION.SDK_INT >= 33
    ) return
    val intent = PendingIntent.getActivity(
        context, id, Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP),
        PendingIntent.FLAG_IMMUTABLE,
    )
    val notification = NotificationCompat.Builder(context, KoShiYamApp.CHANNEL_REMINDERS)
        .setSmallIcon(R.drawable.ic_launcher_foreground)
        .setContentTitle(title)
        .setContentText(body)
        .setStyle(NotificationCompat.BigTextStyle().bigText(body))
        .setContentIntent(intent)
        .setAutoCancel(true)
        .build()
    NotificationManagerCompat.from(context).notify(id, notification)
}
