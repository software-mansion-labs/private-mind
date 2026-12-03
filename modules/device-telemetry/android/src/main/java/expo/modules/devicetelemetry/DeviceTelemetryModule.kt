package expo.modules.devicetelemetry

import android.app.ActivityManager
import android.content.Context
import android.os.BatteryManager
import android.os.Build
import android.os.Debug
import android.os.PowerManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val BYTES_PER_KB = 1024L
private const val PERCENT = 100.0

class DeviceTelemetryModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("DeviceTelemetry")

    Function("snapshot") {
      val context = appContext.reactContext ?: return@Function emptyMap<String, Any?>()
      val power = context.getSystemService(Context.POWER_SERVICE) as PowerManager
      val activityManager = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
      val battery = context.getSystemService(Context.BATTERY_SERVICE) as BatteryManager
      val memory = ActivityManager.MemoryInfo().also { activityManager.getMemoryInfo(it) }
      val pssKb = Debug.MemoryInfo().also { Debug.getMemoryInfo(it) }.totalPss
      mapOf(
        "thermalState" to thermalName(power),
        "thermalHeadroom" to thermalHeadroom(power),
        "lowPowerMode" to power.isPowerSaveMode,
        "availableMemoryBytes" to memory.availMem.toDouble(),
        "pssBytes" to (pssKb * BYTES_PER_KB).toDouble(),
        "batteryLevel" to battery.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY) / PERCENT
      )
    }
  }

  private fun thermalName(power: PowerManager): String {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return "unknown"
    return when (power.currentThermalStatus) {
      PowerManager.THERMAL_STATUS_NONE -> "nominal"
      PowerManager.THERMAL_STATUS_LIGHT -> "fair"
      PowerManager.THERMAL_STATUS_MODERATE -> "fair"
      PowerManager.THERMAL_STATUS_SEVERE -> "serious"
      PowerManager.THERMAL_STATUS_CRITICAL,
      PowerManager.THERMAL_STATUS_EMERGENCY,
      PowerManager.THERMAL_STATUS_SHUTDOWN -> "critical"
      else -> "unknown"
    }
  }

  private fun thermalHeadroom(power: PowerManager): Double? {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return null
    val headroom = power.getThermalHeadroom(0)
    return if (headroom.isNaN()) null else headroom.toDouble()
  }
}
