package expo.modules.memoryprobe

import android.app.ActivityManager
import android.content.Context
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class MemoryProbeModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MemoryProbe")

    Function("getAvailableBytes") { ->
      val info = readMemoryInfo() ?: return@Function -1.0
      (info.availMem - info.threshold).toDouble()
    }
  }

  private fun readMemoryInfo(): ActivityManager.MemoryInfo? {
    val context = appContext.reactContext ?: return null
    val manager = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager ?: return null
    return ActivityManager.MemoryInfo().also { manager.getMemoryInfo(it) }
  }
}
