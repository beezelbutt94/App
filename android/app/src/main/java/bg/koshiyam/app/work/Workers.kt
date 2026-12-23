package bg.koshiyam.app.work

import android.Manifest
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import bg.koshiyam.app.KoShiYamApp
import bg.koshiyam.app.MainActivity
import bg.koshiyam.app.R
import bg.koshiyam.app.domain.Money
import bg.koshiyam.app.domain.PlanPoll
import bg.koshiyam.app.domain.Trial
import kotlinx.coroutines.CancellationException
import java.time.Duration
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.util.concurrent.TimeUnit

object WorkScheduler {
    private const val SYNC = "sync"
    private const val PROMO_PURGE = "promo_ttl_purge"
    private const val PROMO_PREFETCH = "promo_wifi_prefetch"
    private const val REMINDER = "cook_reminder"
    private const val PLAN_POLL = "plan_poll"
    private const val TRIAL_REMINDER = "trial_reminder"
    private const val PUSH_CHECKS = "push_checks"

    fun schedule(context: Context) {
        val wm = WorkManager.getInstance(context)
        // Refresh plans/offers twice a day on any network when the battery is fine.
        val sync = PeriodicWorkRequestBuilder<SyncWorker>(12, TimeUnit.HOURS)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).setRequiresBatteryNotLow(true).build())
            .build()
        wm.enqueueUniquePeriodicWork(SYNC, ExistingPeriodicWorkPolicy.KEEP, sync)
        // Local-only daily purge; it runs offline and does not delete saved plans or grocery ticks.
        val purge = PeriodicWorkRequestBuilder<PromotionPurgeWorker>(24, TimeUnit.HOURS).build()
        wm.enqueueUniquePeriodicWork(PROMO_PURGE, ExistingPeriodicWorkPolicy.KEEP, purge)
        // A small, current flyer snapshot only on unmetered data; the offline
        // menu and grocery list never depend on this optional background work.
        val promotions = PeriodicWorkRequestBuilder<PromotionPrefetchWorker>(24, TimeUnit.HOURS)
            .setConstraints(Constraints.Builder()
                .setRequiredNetworkType(NetworkType.UNMETERED)
                .setRequiresBatteryNotLow(true).build())
            .build()
        wm.enqueueUniquePeriodicWork(PROMO_PREFETCH, ExistingPeriodicWorkPolicy.KEEP, promotions)
        // Morning reminder for food that must be cooked today; runs offline from the Room cache.
        val reminder = PeriodicWorkRequestBuilder<CookReminderWorker>(24, TimeUnit.HOURS)
            .setInitialDelay(delayUntil(LocalTime.of(9, 0)).toMinutes(), TimeUnit.MINUTES)
            .build()
        wm.enqueueUniquePeriodicWork(REMINDER, ExistingPeriodicWorkPolicy.UPDATE, reminder)
    }

    /** Ticks made offline: pushed by a [CheckSyncWorker] as soon as the phone has a connection again. */
    fun pushChecksWhenOnline(context: Context) {
        val request = OneTimeWorkRequestBuilder<CheckSyncWorker>()
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork(PUSH_CHECKS, ExistingWorkPolicy.KEEP, request)
    }

    /** After starting a generation: check back, at growing intervals, until the plan is ready, then notify. */
    fun pollForPlan(context: Context) {
        val request = OneTimeWorkRequestBuilder<SyncWorker>()
            .setInitialDelay(45, TimeUnit.SECONDS)
            .setInputData(workDataOf(SyncWorker.ASKED_AT to SystemClock.elapsedRealtime()))
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork(PLAN_POLL, ExistingWorkPolicy.REPLACE, request)
    }

    /** One sync right away, e.g. after returning from Stripe Checkout (schedules the trial reminder). */
    fun syncNow(context: Context) {
        val request = OneTimeWorkRequestBuilder<SyncWorker>()
            .setInitialDelay(10, TimeUnit.SECONDS) // give the webhook a moment to record the subscription
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork("sync_now", ExistingWorkPolicy.REPLACE, request)
    }

    /** Schedule (or clear) the local "your trial ends in 48 hours" notification. */
    fun scheduleTrialReminder(context: Context, delay: Duration?, trialEndDate: String) {
        val wm = WorkManager.getInstance(context)
        if (delay == null) {
            wm.cancelUniqueWork(TRIAL_REMINDER)
            return
        }
        val request = OneTimeWorkRequestBuilder<TrialReminderWorker>()
            .setInitialDelay(delay.toMinutes(), TimeUnit.MINUTES)
            .setInputData(workDataOf(TrialReminderWorker.KEY_END to trialEndDate))
            .build()
        wm.enqueueUniqueWork(TRIAL_REMINDER, ExistingWorkPolicy.REPLACE, request)
    }

    fun cancelAll(context: Context) = WorkManager.getInstance(context).cancelAllWork()

    internal fun delayUntil(time: LocalTime, now: LocalDateTime = LocalDateTime.now()): Duration {
        var next = now.toLocalDate().atTime(time)
        if (!next.isAfter(now)) next = next.plusDays(1)
        return Duration.between(now, next)
    }
}

/** Delete expired flyer metadata independently of the latest saved menu.
 * No network constraint: expiry and cleanup continue while the user shops offline.
 */
class PromotionPurgeWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        return try {
            val db = (applicationContext as KoShiYamApp).container.database
            db.promotions().deleteExpired(LocalDate.now().toString())
            Result.success()
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            if (runAttemptCount < 3) Result.retry() else Result.failure()
        }
    }
}

/** Optional Wi-Fi flyer snapshot, strictly separated from saved menus and offline edits. */
class PromotionPrefetchWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        if ((applicationContext as KoShiYamApp).container.auth.userId == null) return Result.success()
        return try {
            (applicationContext as KoShiYamApp).container.refreshPromotions()
            Result.success()
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            if (runAttemptCount < 3) Result.retry() else Result.failure()
        }
    }
}

/** Pushes offline check-offs, refreshes the latest plan and announces when a new plan is ready. */
class SyncWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val container = (applicationContext as KoShiYamApp).container
        if (container.auth.userId == null) return Result.success()
        return try {
            container.menus.pushPendingChecks()
            runCatching { container.billing.current() }.getOrNull()?.let { sub ->
                WorkScheduler.scheduleTrialReminder(
                    applicationContext,
                    Trial.reminderDelay(sub.status, sub.trialEnd, sub.cancelAtPeriodEnd),
                    sub.trialEnd?.take(10) ?: "",
                )
            }
            val before = container.database.menus().latestOnce()
            val menu = container.menus.refresh()
            // Set when this phone asked for the plan (pollForPlan); absent for the regular sync.
            val sinceAsked = inputData.getLong(ASKED_AT, -1L).takeIf { it >= 0 }
                ?.let { Duration.ofMillis(SystemClock.elapsedRealtime() - it) }
            when {
                PlanPoll.again(
                    menu?.status, runAttemptCount, sinceAsked,
                    freshByClock = menu?.isGenerating(container.menus.serverNow()) == true,
                ) -> Result.retry()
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

    companion object {
        /** Input: when this phone asked for a plan, as [SystemClock.elapsedRealtime]. */
        const val ASKED_AT = "asked_at_elapsed"
    }
}

/** Pushes shopping-list ticks made offline; retries with backoff until Supabase accepts them. */
class CheckSyncWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val container = (applicationContext as KoShiYamApp).container
        if (container.auth.userId == null) return Result.success()
        return try {
            container.menus.pushPendingChecks()
            Result.success()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Result.retry()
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

/** Local notification 48 hours before the free trial turns into a paid subscription. */
class TrialReminderWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val container = (applicationContext as KoShiYamApp).container
        // Re-check: the user may have cancelled or the trial may have ended early since scheduling.
        val sub = runCatching { container.billing.current() }.getOrNull()
        if (sub != null && (sub.status != "trialing" || sub.cancelAtPeriodEnd)) return Result.success()
        notify(
            applicationContext, 3,
            applicationContext.getString(R.string.notif_trial_ending_title),
            applicationContext.getString(R.string.notif_trial_ending_body, inputData.getString(KEY_END) ?: ""),
        )
        return Result.success()
    }

    companion object { const val KEY_END = "trial_end" }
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
