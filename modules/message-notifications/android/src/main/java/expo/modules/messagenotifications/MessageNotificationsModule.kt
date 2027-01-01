package expo.modules.messagenotifications

import android.content.ComponentName
import android.content.Intent
import android.os.Build
import android.provider.Settings
import android.service.notification.NotificationListenerService
import androidx.core.app.NotificationManagerCompat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class MessageNotificationsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MessageNotifications")

    Function("hasAccess") { hasAccess() }

    Function("setCollecting") { collecting: Boolean ->
      appContext.reactContext?.let { MessageListenerService.setCollecting(it, collecting) }
    }

    AsyncFunction("recentMessages") { promise: Promise ->
      if (!hasAccess()) {
        promise.resolve(null)
        return@AsyncFunction
      }
      val service = MessageListenerService.connected
      if (service == null) {
        requestRebind()
        promise.resolve(emptyList<Map<String, Any?>>())
        return@AsyncFunction
      }
      promise.resolve(service.currentMessages().map { it.toMap() })
    }

    AsyncFunction("openAccessSettings") { promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.resolve(false)
        return@AsyncFunction
      }
      val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
          .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, listenerComponent()?.flattenToString())
      } else {
        Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
      }
      promise.resolve(
        try {
          activity.startActivity(intent)
          true
        } catch (error: Exception) {
          false
        }
      )
    }.runOnQueue(Queues.MAIN)
  }

  private fun listenerComponent(): ComponentName? =
    appContext.reactContext?.let { ComponentName(it, MessageListenerService::class.java) }

  private fun hasAccess(): Boolean {
    val context = appContext.reactContext ?: return false
    return NotificationManagerCompat.getEnabledListenerPackages(context).contains(context.packageName)
  }

  private fun requestRebind() {
    val component = listenerComponent() ?: return
    runCatching { NotificationListenerService.requestRebind(component) }
  }
}
