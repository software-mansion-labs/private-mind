internal import Expo
import React
import ReactAppDependencyProvider

@main
class AppDelegate: ExpoAppDelegate, ExpoReactNativeFactoryProvider {
  var window: UIWindow?

  var reactNativeDelegate: ExpoReactNativeFactoryDelegate?
  var reactNativeFactory: RCTReactNativeFactory?
  private var hasHinge = false

  public override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    let delegate = ReactNativeDelegate()
    let factory = ExpoReactNativeFactory(delegate: delegate)
    delegate.dependencyProvider = RCTAppDependencyProvider()

    reactNativeDelegate = delegate
    reactNativeFactory = factory

    let launched = super.application(application, didFinishLaunchingWithOptions: launchOptions)
    observeHinge()
    return launched
  }

  public override func application(
    _ application: UIApplication,
    supportedInterfaceOrientationsFor window: UIWindow?
  ) -> UIInterfaceOrientationMask {
    let configured = super.application(application, supportedInterfaceOrientationsFor: window)
    guard isPhoneWithoutHinge else { return configured }
    let portraitOnly = configured.intersection([.portrait, .portraitUpsideDown])
    return portraitOnly.isEmpty ? .portrait : portraitOnly
  }

  private var isPhoneWithoutHinge: Bool {
    UIDevice.current.userInterfaceIdiom == .phone && !hasHinge
  }

  private func observeHinge() {
    guard #available(iOS 27.1, *) else { return }
    NotificationCenter.default.addObserver(
      forName: UIWindow.didBecomeKeyNotification,
      object: nil,
      queue: .main
    ) { [weak self] notification in
      guard let window = notification.object as? UIWindow,
        !window.interactions.contains(where: { $0 is UIHingeInteraction })
      else { return }
      window.addInteraction(UIHingeInteraction { [weak self, weak window] _, update in
        self?.setHasHinge(update.hinge != nil, in: window)
      })
    }
  }

  private func setHasHinge(_ value: Bool, in window: UIWindow?) {
    guard value != hasHinge else { return }
    hasHinge = value
    window?.rootViewController?.setNeedsUpdateOfSupportedInterfaceOrientations()
  }

  // Linking API
  public override func application(
    _ app: UIApplication,
    open url: URL,
    options: [UIApplication.OpenURLOptionsKey: Any] = [:]
  ) -> Bool {
    return super.application(app, open: url, options: options) || RCTLinkingManager.application(app, open: url, options: options)
  }

  // Universal Links
  public override func application(
    _ application: UIApplication,
    continue userActivity: NSUserActivity,
    restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void
  ) -> Bool {
    let result = RCTLinkingManager.application(application, continue: userActivity, restorationHandler: restorationHandler)
    return super.application(application, continue: userActivity, restorationHandler: restorationHandler) || result
  }
}

class ReactNativeDelegate: ExpoReactNativeFactoryDelegate {
  // Extension point for config-plugins

  override func sourceURL(for bridge: RCTBridge) -> URL? {
    // needed to return the correct URL for expo-dev-client.
    bridge.bundleURL ?? bundleURL()
  }

  override func bundleURL() -> URL? {
#if DEBUG
    return RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: ".expo/.virtual-metro-entry")
#else
    return Bundle.main.url(forResource: "main", withExtension: "jsbundle")
#endif
  }
}
