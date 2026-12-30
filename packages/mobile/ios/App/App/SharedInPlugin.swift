import Foundation
import Capacitor

/// The page takes what was shared (`lib/shared-in.ts`), and says when it has it.
@objc(SharedInPlugin)
public class SharedInPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SharedInPlugin"
    public let jsName = "SharedIn"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "take", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "done", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "belongTo", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "nobody", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "forget", returnType: CAPPluginReturnPromise)
    ]
    private let store = SharedStore()

    @objc func belongTo(_ call: CAPPluginCall) {
        guard let account = call.getString("account"), account.range(of: "^[A-Za-z0-9-]{1,64}$", options: .regularExpression) != nil else {
            call.reject("Invalid account."); return
        }
        do { try store?.belong(to: account); call.resolve() } catch { call.reject("A share cannot be kept here.") }
    }
    @objc func nobody(_ call: CAPPluginCall) { call.resolve(["removed": store?.nobody() ?? false]) }
    @objc func take(_ call: CAPPluginCall) {
        let owner = store?.account()
        let waits: [JSObject] = (store?.shares() ?? []).filter { $0.share.account == owner }.map { one in
            let pictures: [JSObject] = one.share.pictures.map {
                ["path": one.folder.appendingPathComponent($0.file).path, "name": $0.name, "type": $0.type]
            }
            return ["id": one.id, "account": one.share.account, "title": one.share.title, "text": one.share.text, "url": one.share.url,
                    "left": one.share.left, "missed": one.share.missed, "pictures": pictures]
        }
        call.resolve(["shares": waits])
    }
    @objc func done(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), id.range(of: "^[A-Za-z0-9-]{1,64}$", options: .regularExpression) != nil else {
            call.reject("Invalid share."); return
        }
        store?.done(id); call.resolve()
    }
    @objc func forget(_ call: CAPPluginCall) { store?.forget(); call.resolve() }
}
