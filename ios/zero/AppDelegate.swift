import UIKit
import UserNotifications

/// Process-level delegate only. Under the UIScene life cycle (required by the
/// iOS 27 SDK) the window and the React Native start-up live in
/// `SceneDelegate.swift`; the scene configuration is declared in Info.plist
/// (`UIApplicationSceneManifest` → "Default Configuration").
@main
class AppDelegate: UIResponder, UIApplicationDelegate {
  func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    // Apple asks for the StoreKit transaction listener "as soon as your app launches": a
    // purchase approved or made elsewhere, or left unfinished, is delivered once, right now.
    // React Native starts later (SceneDelegate) and asks the store itself when it does.
    ZeroBillingStore.start()
    // Set before launch ends, as Apple asks, so a reminder due while zero is open is shown too.
    UNUserNotificationCenter.current().delegate = self
    return true
  }
}

extension AppDelegate: UNUserNotificationCenterDelegate {
  /// Without a delegate iOS drops a notification that comes while the app is in front. A
  /// recurring reminder (ios/zero/Reminders) is shown as it would be outside the app. Touches no
  /// app state, so it may run on whichever thread the system calls it on.
  nonisolated func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    willPresent notification: UNNotification,
    withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
  ) {
    let ours = notification.request.identifier.hasPrefix("zero.reminder.")
    completionHandler(ours ? [.banner, .list, .sound] : [])
  }
}
