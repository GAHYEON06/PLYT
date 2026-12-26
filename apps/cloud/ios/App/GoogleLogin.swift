import AuthenticationServices
import Foundation
import SwiftUI

struct GoogleLogin: Codable {
    static let scheme = "com.plyt.mobile.cloud.ios"
    let state: String
    let cookie: String
    let expiry: Date

    private static func single(_ name: String, _ url: URLComponents) -> String? {
        let fields = (url.queryItems ?? []).filter { $0.name == name }
        return fields.count == 1 ? fields.first?.value : nil
    }

    static func begin() async throws -> URL {
        let (info, cookie) = try await Cloud.request("auth/oauth/google/start", method: "POST", body: ["client": "ios-online"])
        let state = info.text("state")
        guard let cookie, !cookie.isEmpty, UUID(uuidString: state) != nil,
              let components = URLComponents(string: info.text("authorizationUrl")),
              components.scheme == "https", components.host == "tlztstoqrouyffmikjgq.supabase.co",
              components.user == nil, components.password == nil, components.port == nil,
              components.path == "/auth/v1/authorize", components.fragment == nil,
              single("provider", components) == "google",
              single("redirect_to", components) == scheme + "://oauth/google?state=" + state,
              single("code_challenge_method", components) == "s256",
              single("code_challenge", components)?.isEmpty == false,
              let url = components.url else { throw Issue("OAUTH_FAILED") }
        let request = GoogleLogin(state: state, cookie: cookie, expiry: Date().addingTimeInterval(300))
        let data = try JSONEncoder().encode(request)
        try Vault.save(data.base64EncodedString(), for: .googlePending)
        return url
    }

    static func pending() -> GoogleLogin? {
        guard let value = Vault.read(.googlePending), let data = Data(base64Encoded: value),
              let flow = try? JSONDecoder().decode(GoogleLogin.self, from: data),
              flow.expiry > Date() else { clear(); return nil }
        return flow
    }

    static func clear() { try? Vault.save(nil, for: .googlePending) }

    func code(from url: URL) throws -> String {
        guard expiry > Date(), let callback = URLComponents(url: url, resolvingAgainstBaseURL: false),
              callback.scheme == Self.scheme, callback.host == "oauth",
              callback.user == nil, callback.password == nil, callback.port == nil,
              callback.percentEncodedPath == "/google",
              Self.single("state", callback) == state else { throw Issue("OAUTH_FAILED") }
        if callback.queryItems?.contains(where: { $0.name == "error" }) == true {
            throw Issue(Self.single("error",callback) == "access_denied" ? "OAUTH_CANCELLED" : "OAUTH_FAILED")
        }
        guard let code = Self.single("code", callback), !code.isEmpty, code.count <= 1024 else { throw Issue("OAUTH_FAILED") }
        return code
    }
}

extension Store {
    func completeGoogle(_ url: URL) async throws {
        guard token.isEmpty, !googleExchange else { return }
        guard let flow = GoogleLogin.pending() else { throw Issue("OAUTH_FAILED") }
        let code = try flow.code(from: url)
        googleExchange = true
        GoogleLogin.clear()
        defer { googleExchange = false }
        let response = try await Cloud.request("auth/oauth/google/exchange", method: "POST",
                                               body: ["state": flow.state, "code": code], oauth: flow.cookie)
        try session(response)
    }

    func handleGoogleURL(_ url: URL) {
        guard url.scheme == GoogleLogin.scheme, token.isEmpty, !googleExchange else { return }
        busy = true
        run {
            defer { self.busy = false }
            try await self.completeGoogle(url)
        }
    }
}

struct GoogleButton: View {
    @EnvironmentObject private var store: Store
    @Environment(\.webAuthenticationSession) private var web
    var body: some View {
        Button {
            guard !store.busy else { return }
            store.busy = true
            store.run {
                defer { if !store.googleExchange { store.busy = false } }
                do {
                    let url = try await GoogleLogin.begin()
                    let callback: URL
                    if #available(iOS 17.4, *) {
                        callback = try await web.authenticate(using: url, callback: .customScheme(GoogleLogin.scheme),
                                                              preferredBrowserSession: nil, additionalHeaderFields: [:])
                    } else {
                        callback = try await web.authenticate(using: url, callbackURLScheme: GoogleLogin.scheme)
                    }
                    try await store.completeGoogle(callback)
                } catch let error as ASWebAuthenticationSessionError where error.code == .canceledLogin {
                    GoogleLogin.clear()
                } catch {
                    GoogleLogin.clear()
                    throw error
                }
            }
        } label: {
            Text("Google로 시작하기")
                .font(.system(size:15,weight:.medium)).foregroundStyle(bright).frame(maxWidth:.infinity)
                .padding(.vertical, 15).background(card, in: RoundedRectangle(cornerRadius: 15))

        }.accessibilityIdentifier("google-sign-in")
    }
}
