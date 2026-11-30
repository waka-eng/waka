import AuthenticationServices
import Capacitor
import Foundation

/// Sign in with Apple, through the system sheet (ASAuthorization). The web
/// side (`lib/platform/apple-sign-in.ts`) passes the SHA-256 of a nonce the
/// server made; Apple signs it into the identity token, and the server checks
/// the token, the app's audience and the nonce. This plugin only carries the
/// sheet's answer back: it stores nothing and keeps no Apple credential.
@objc(AppleSignInPlugin)
public class AppleSignInPlugin: CAPPlugin, CAPBridgedPlugin, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    public let identifier = "AppleSignInPlugin"
    public let jsName = "AppleSignIn"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "authorize", returnType: CAPPluginReturnPromise)
    ]
    private var pending: CAPPluginCall?
    private var controller: ASAuthorizationController?

    @objc func authorize(_ call: CAPPluginCall) {
        guard let nonce = call.getString("nonce"), nonce.range(of: "^[0-9a-f]{64}$", options: .regularExpression) != nil else {
            call.reject("Invalid sign in request.", "INVALID"); return
        }
        guard pending == nil else { call.reject("A sign in is already open.", "BUSY"); return }
        pending = call
        let request = ASAuthorizationAppleIDProvider().createRequest()
        request.requestedScopes = [.fullName, .email]
        request.nonce = nonce
        DispatchQueue.main.async {
            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            self.controller = controller
            controller.performRequests()
        }
    }

    public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        return bridge?.webView?.window ?? ASPresentationAnchor()
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        defer { finish() }
        guard let call = pending else { return }
        guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
              let tokenData = credential.identityToken, let token = String(data: tokenData, encoding: .utf8) else {
            call.reject("Apple sign in did not finish.", "FAILED"); return
        }
        /* The name comes on the first authorization only; nothing else is read. */
        call.resolve([
            "identityToken": token,
            "givenName": credential.fullName?.givenName ?? NSNull(),
            "familyName": credential.fullName?.familyName ?? NSNull()
        ])
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        defer { finish() }
        guard let call = pending else { return }
        if let failure = error as? ASAuthorizationError, failure.code == .canceled {
            call.reject("Apple sign in was cancelled.", "CANCELED"); return
        }
        call.reject("Apple sign in did not finish.", "FAILED")
    }

    private func finish() { pending = nil; controller = nil }
}
