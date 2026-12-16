package expo.modules.phonecontrols

import android.app.SearchManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.net.Uri
import android.provider.MediaStore
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class PhoneControlsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PhoneControls")

    Function("canPlayFromSearch") {
      val packageManager = context()?.packageManager ?: return@Function false
      playIntent("").resolveActivity(packageManager) != null
    }

    Function("musicApps") {
      val packageManager = context()?.packageManager ?: return@Function emptyList<Map<String, String>>()
      packageManager.queryIntentActivities(playIntent(""), PackageManager.MATCH_DEFAULT_ONLY)
        .map {
          mapOf(
            "label" to it.loadLabel(packageManager).toString(),
            "packageName" to it.activityInfo.packageName
          )
        }
        .distinctBy { it["packageName"] }
    }

    AsyncFunction("playFromSearch") { query: String, packageName: String?, promise: Promise ->
      val intent = playIntent(query)
      if (packageName != null) intent.setPackage(packageName)
      promise.resolve(launchWithOutcome(intent))
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("openUri") { uri: String, promise: Promise ->
      promise.resolve(launchWithOutcome(Intent(Intent.ACTION_VIEW, Uri.parse(uri))))
    }.runOnQueue(Queues.MAIN)

    Function("hasFlashlight") { torchCamera() != null }

    AsyncFunction("setFlashlight") { on: Boolean, promise: Promise ->
      val camera = torchCamera()
      val manager = context()?.getSystemService(Context.CAMERA_SERVICE) as? CameraManager
      if (camera == null || manager == null) {
        promise.resolve(false)
        return@AsyncFunction
      }
      promise.resolve(runCatching { manager.setTorchMode(camera, on) }.isSuccess)
    }

    Function("launchableApps") {
      val packageManager = context()?.packageManager ?: return@Function emptyList<Map<String, String>>()
      val launcher = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
      packageManager.queryIntentActivities(launcher, 0)
        .filter { it.activityInfo.packageName != context()?.packageName }
        .map {
          mapOf(
            "label" to it.loadLabel(packageManager).toString(),
            "packageName" to it.activityInfo.packageName
          )
        }
        .distinctBy { it["packageName"] }
    }

    AsyncFunction("openApp") { packageName: String, promise: Promise ->
      val intent = context()?.packageManager?.getLaunchIntentForPackage(packageName)
      promise.resolve(intent != null && launch(intent))
    }.runOnQueue(Queues.MAIN)
  }

  private fun context(): Context? = appContext.reactContext

  private fun playIntent(query: String): Intent =
    Intent(MediaStore.INTENT_ACTION_MEDIA_PLAY_FROM_SEARCH)
      .putExtra(MediaStore.EXTRA_MEDIA_FOCUS, "vnd.android.cursor.item/*")
      .putExtra(SearchManager.QUERY, query)

  private fun launchWithOutcome(intent: Intent): String {
    val asksWhichApp = context()?.packageManager?.let { asksWhichApp(intent, it) } ?: false
    return when {
      !launch(intent) -> "failed"
      asksWhichApp -> "choosing-app"
      else -> "launched"
    }
  }

  private fun asksWhichApp(intent: Intent, packageManager: PackageManager): Boolean {
    val handlers = packageManager.queryIntentActivities(intent, PackageManager.MATCH_DEFAULT_ONLY)
      .map { it.activityInfo.packageName }
    val chosen = packageManager.resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY)
      ?.activityInfo?.packageName
    return handlers.size > 1 && chosen !in handlers
  }

  private fun torchCamera(): String? {
    val context = context() ?: return null
    if (!context.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_FLASH)) return null
    val manager = context.getSystemService(Context.CAMERA_SERVICE) as? CameraManager ?: return null
    return runCatching {
      manager.cameraIdList.firstOrNull { id ->
        manager.getCameraCharacteristics(id).get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
      }
    }.getOrNull()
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
