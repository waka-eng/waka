import UIKit
import UserNotifications
import Capacitor

/// Captures any cold-start push tap delivered before `SceneDelegate` instantiates
/// `WakaViewController` and hands `UNUserNotificationCenter.current().delegate`
/// over to Capacitor's `NotificationRouter`, then replays it once Capacitor attaches.
final class EarlyNotificationProxy: NSObject, UNUserNotificationCenterDelegate {
    static let shared = EarlyNotificationProxy()
    private var pendingResponses: [UNNotificationResponse] = []

    func installIfNeeded() {
        let center = UNUserNotificationCenter.current()
        if center.delegate == nil {
            center.delegate = self
        }
    }

    func flushIfReady() {
        guard !pendingResponses.isEmpty else { return }
        let center = UNUserNotificationCenter.current()
        guard let delegate = center.delegate, delegate !== self else { return }
        let queued = pendingResponses
        pendingResponses.removeAll()
        for response in queued {
            delegate.userNotificationCenter?(center, didReceive: response) {}
        }
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter,
                                willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([])
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter,
                                didReceive response: UNNotificationResponse,
                                withCompletionHandler completionHandler: @escaping () -> Void) {
        pendingResponses.append(response)
        completionHandler()
    }
}

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        EarlyNotificationProxy.shared.installIfNeeded()
        return true
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources and store enough state to restore later.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        EarlyNotificationProxy.shared.flushIfReady()
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate.
    }

    // Where Apple reaches this phone, handed to the push plugin.
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration",
                                          sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}
