import Foundation
import Security

typealias JSON = [String: Any]
extension Dictionary where Key == String, Value == Any {
    func text(_ k: String) -> String { self[k] as? String ?? "" }
    func obj(_ k: String) -> JSON { self[k] as? JSON ?? [:] }
    func list(_ k: String) -> [JSON] { self[k] as? [JSON] ?? [] }
}
struct Issue: LocalizedError {
    let message: String
    init(_ value: String) { message = value }
    var errorDescription: String? { message }
}
enum Cloud {
    static let origin = "https://plyt-cloud-06.vercel.app"
    static var handoff: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.com.plyt.mobile.cloud")?.appendingPathComponent("live.json")
    }
    static func request(_ path: String, method: String = "GET", body: JSON? = nil, token: String = "", refresh: String = "", oauth: String = "", attachment: (name: String, bytes: Data, event: String)? = nil) async throws -> (JSON,String?) {
        guard let url = URL(string: origin + "/api/v1/" + path) else { throw Issue("주소를 확인하세요.") }
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 25)
        req.httpMethod = method
        req.httpShouldHandleCookies = false
        req.setValue(UUID().uuidString, forHTTPHeaderField: "Idempotency-Key")
        if !token.isEmpty { req.setValue("Bearer " + token, forHTTPHeaderField: "Authorization") }
        if !refresh.isEmpty { req.setValue("plyt=" + refresh, forHTTPHeaderField: "Cookie") }
        if !oauth.isEmpty {
            guard path == "auth/oauth/google/exchange", refresh.isEmpty, token.isEmpty else { throw Issue("OAUTH_FAILED") }
            req.setValue("plyt_oauth=" + oauth, forHTTPHeaderField: "Cookie")
        }
        if let attachment {
            let boundary = UUID().uuidString
            let filename = attachment.name.components(separatedBy: CharacterSet.controlCharacters.union(CharacterSet(charactersIn: "\"\\/"))).joined(separator: "_")
            var form = Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"clientEventId\"\r\n\r\n\(attachment.event)\r\n".utf8)
            form.append(Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"file\"; filename=\"\(filename)\"\r\nContent-Type: application/octet-stream\r\n\r\n".utf8))
            form.append(attachment.bytes)
            form.append(Data("\r\n--\(boundary)--\r\n".utf8))
            req.setValue("multipart/form-data; boundary=" + boundary, forHTTPHeaderField: "Content-Type")
            req.httpBody = form
        } else if let body {
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            req.httpBody = try JSONSerialization.data(withJSONObject: body)
        }
        #if PLYT_OAUTH_PROBE && targetEnvironment(simulator)
        let (raw, response) = try SimulatorProbe.respond(to: req)
        #else
        let (raw, response) = try await URLSession.shared.data(for: req)
        #endif
        guard let http = response as? HTTPURLResponse, let result = try JSONSerialization.jsonObject(with: raw) as? JSON else { throw Issue("서버에 연결할 수 없어요.") }
        guard result["ok"] as? Bool == true else { throw Issue(result.obj("error").text("code")) }
        let cookieName = path == "auth/oauth/google/start" ? "plyt_oauth" : "plyt"
        let cookie = http.value(forHTTPHeaderField: "Set-Cookie").flatMap {
            HTTPCookie.cookies(withResponseHeaderFields: ["Set-Cookie":$0], for: url).first { $0.name == cookieName }?.value
        }
        return (result.obj("data"),cookie)
    }
}
enum Vault {
    enum Item: String { case refresh, googlePending }
    private static func query(_ item: Item) -> JSON {
        [kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:"com.plyt.mobile.cloud",kSecAttrAccount as String:item.rawValue]
    }
    static func save(_ token: String?, for item: Item = .refresh) throws {
        let key = query(item)
        guard let token else { SecItemDelete(key as CFDictionary); return }
        let fields: JSON = [kSecValueData as String:Data(token.utf8),kSecAttrAccessible as String:kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
        var status = SecItemUpdate(key as CFDictionary, fields as CFDictionary)
        if status == errSecItemNotFound { status = SecItemAdd(key.merging(fields){ _,n in n } as CFDictionary,nil) }
        if status != errSecSuccess { throw Issue("로그인 정보를 저장할 수 없어요.") }
    }
    static func read(_ item: Item = .refresh) -> String? {
        var out: CFTypeRef?
        var q = query(item)
        q[kSecReturnData as String] = true
        guard SecItemCopyMatching(q as CFDictionary,&out) == errSecSuccess, let data = out as? Data else { return nil }
        return String(data:data,encoding:.utf8)
    }
}
