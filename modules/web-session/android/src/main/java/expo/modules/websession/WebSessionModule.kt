package expo.modules.websession

import android.webkit.CookieManager
import android.webkit.WebStorage
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class WebSessionModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("WebSession")

    AsyncFunction("clearWebsiteData") { promise: Promise ->
      val cookies = CookieManager.getInstance()
      WebStorage.getInstance().deleteAllData()
      cookies.removeAllCookies {
        cookies.flush()
        promise.resolve(null)
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("shareCookiesWithFetch") { promise: Promise ->
      CookieManager.getInstance().flush()
      promise.resolve(0)
    }.runOnQueue(Queues.MAIN)
  }
}
