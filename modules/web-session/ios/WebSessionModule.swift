import ExpoModulesCore
import WebKit

public class WebSessionModule: Module {
  public func definition() -> ModuleDefinition {
    Name("WebSession")

    AsyncFunction("clearWebsiteData") { (promise: Promise) in
      let store = WKWebsiteDataStore.default()
      store.removeData(
        ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(),
        modifiedSince: Date.distantPast
      ) {
        HTTPCookieStorage.shared.removeCookies(since: Date.distantPast)
        promise.resolve(nil)
      }
    }.runOnQueue(.main)

    AsyncFunction("shareCookiesWithFetch") { (promise: Promise) in
      WKWebsiteDataStore.default().httpCookieStore.getAllCookies { cookies in
        cookies.forEach { HTTPCookieStorage.shared.setCookie($0) }
        promise.resolve(cookies.count)
      }
    }.runOnQueue(.main)
  }
}
