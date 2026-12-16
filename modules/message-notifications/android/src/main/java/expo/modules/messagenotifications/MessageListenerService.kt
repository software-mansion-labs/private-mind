package expo.modules.messagenotifications

import android.app.Notification
import android.content.Context
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationCompat

data class ReceivedMessage(
  val app: String,
  val sender: String,
  val conversation: String?,
  val text: String,
  val time: Long
) {
  val identity get() = "$app\u0000$sender\u0000$text\u0000$time"

  fun toMap(): Map<String, Any?> = mapOf(
    "app" to app,
    "sender" to sender,
    "conversation" to conversation,
    "text" to text,
    "time" to time.toDouble()
  )
}

class MessageListenerService : NotificationListenerService() {
  override fun onListenerConnected() {
    connected = this
  }

  override fun onListenerDisconnected() {
    if (connected === this) connected = null
  }

  override fun onDestroy() {
    if (connected === this) connected = null
    super.onDestroy()
  }

  override fun onNotificationPosted(notification: StatusBarNotification?) {
    if (notification == null || !isCollecting(this)) return
    remember(readableMessagesIn(this, notification))
  }

  fun currentMessages(): List<ReceivedMessage> {
    val active = try {
      activeNotifications?.flatMap { readableMessagesIn(this, it) } ?: emptyList()
    } catch (error: SecurityException) {
      emptyList()
    }
    if (!isCollecting(this)) return active
    remember(active)
    return synchronized(seen) { seen.values.toList() }
  }

  companion object {
    private const val MAX_REMEMBERED = 200
    private const val REMEMBER_MS = 24L * 60 * 60 * 1000
    private const val PREFERENCES = "message-notifications"
    private const val COLLECTING = "collecting"

    @Volatile
    var connected: MessageListenerService? = null
      private set

    private val seen = LinkedHashMap<String, ReceivedMessage>()

    fun setCollecting(context: Context, collecting: Boolean) {
      context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
        .edit()
        .putBoolean(COLLECTING, collecting)
        .apply()
      if (!collecting) synchronized(seen) { seen.clear() }
    }

    private fun isCollecting(context: Context): Boolean =
      context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
        .getBoolean(COLLECTING, false)

    private fun remember(messages: List<ReceivedMessage>) {
      if (messages.isEmpty()) return
      val oldest = System.currentTimeMillis() - REMEMBER_MS
      synchronized(seen) {
        messages.forEach { seen[it.identity] = it }
        seen.values.removeAll { it.time < oldest }
        while (seen.size > MAX_REMEMBERED) seen.remove(seen.keys.first())
      }
    }

    private fun appLabel(context: Context, packageName: String): String =
      try {
        val info = context.packageManager.getApplicationInfo(packageName, 0)
        context.packageManager.getApplicationLabel(info).toString()
      } catch (error: Exception) {
        packageName
      }

    private fun isMessage(notification: Notification): Boolean =
      notification.category == Notification.CATEGORY_MESSAGE ||
        notification.category == Notification.CATEGORY_EMAIL ||
        notification.extras.containsKey(Notification.EXTRA_MESSAGES)

    fun readableMessagesIn(context: Context, posted: StatusBarNotification): List<ReceivedMessage> =
      try {
        messagesIn(context, posted)
      } catch (error: Exception) {
        emptyList()
      }

    private fun messagesIn(context: Context, posted: StatusBarNotification): List<ReceivedMessage> {
      val notification = posted.notification ?: return emptyList()
      if (posted.packageName == context.packageName) return emptyList()
      if (notification.flags and Notification.FLAG_GROUP_SUMMARY != 0) return emptyList()
      if (!isMessage(notification)) return emptyList()
      val app = appLabel(context, posted.packageName)
      val style = NotificationCompat.MessagingStyle
        .extractMessagingStyleFromNotification(notification)
      if (style != null && style.messages.isNotEmpty()) {
        val conversation = style.conversationTitle?.toString()
        return style.messages.mapNotNull { message ->
          val text = message.text?.toString()?.takeIf { it.isNotBlank() } ?: return@mapNotNull null
          val sender = message.person?.name?.toString()
            ?: conversation
            ?: notification.extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()
            ?: app
          ReceivedMessage(app, sender, conversation, text, message.timestamp)
        }
      }
      val extras = notification.extras
      val text = (extras.getCharSequence(Notification.EXTRA_BIG_TEXT)
        ?: extras.getCharSequence(Notification.EXTRA_TEXT))?.toString()
      if (text.isNullOrBlank()) return emptyList()
      val sender = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString() ?: app
      return listOf(ReceivedMessage(app, sender, null, text, posted.postTime))
    }
  }
}
