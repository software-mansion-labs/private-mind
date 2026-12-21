package expo.modules.clockintents

import android.content.ActivityNotFoundException
import android.content.Intent
import android.provider.AlarmClock
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class ClockIntentsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ClockIntents")

    Function("isAvailable") {
      val packageManager = appContext.reactContext?.packageManager ?: return@Function false
      listOf(AlarmClock.ACTION_SET_TIMER, AlarmClock.ACTION_SET_ALARM).all { action ->
        Intent(action).resolveActivity(packageManager) != null
      }
    }

    AsyncFunction("setTimer") { seconds: Int, label: String, promise: Promise ->
      val intent = Intent(AlarmClock.ACTION_SET_TIMER)
        .putExtra(AlarmClock.EXTRA_LENGTH, seconds)
        .putExtra(AlarmClock.EXTRA_MESSAGE, label)
        .putExtra(AlarmClock.EXTRA_SKIP_UI, true)
      promise.resolve(launch(intent))
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("setAlarm") { hour: Int, minute: Int, label: String, promise: Promise ->
      val intent = Intent(AlarmClock.ACTION_SET_ALARM)
        .putExtra(AlarmClock.EXTRA_HOUR, hour)
        .putExtra(AlarmClock.EXTRA_MINUTES, minute)
        .putExtra(AlarmClock.EXTRA_MESSAGE, label)
        .putExtra(AlarmClock.EXTRA_SKIP_UI, true)
      promise.resolve(launch(intent))
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("dismissAlarm") { hour: Int, minute: Int, promise: Promise ->
      val intent = Intent(AlarmClock.ACTION_DISMISS_ALARM)
        .putExtra(AlarmClock.EXTRA_ALARM_SEARCH_MODE, AlarmClock.ALARM_SEARCH_MODE_TIME)
        .putExtra(AlarmClock.EXTRA_HOUR, hour)
        .putExtra(AlarmClock.EXTRA_MINUTES, minute)
      promise.resolve(launch(intent))
    }.runOnQueue(Queues.MAIN)
  }

  private fun launch(intent: Intent): Boolean {
    val activity = appContext.currentActivity ?: return false
    return try {
      activity.startActivity(intent)
      true
    } catch (error: ActivityNotFoundException) {
      false
    }
  }
}
