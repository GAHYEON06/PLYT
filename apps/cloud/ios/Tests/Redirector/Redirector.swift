#if targetEnvironment(simulator)
import SwiftUI
import UIKit

// A separate sender exercises iOS URL dispatch with a fixed, non-network fixture.
@main struct Redirector: App {
    @State private var status = "Sending test callback"

    var body: some Scene {
        WindowGroup {
            Text(status).task {
                let callback = URL(string: "com.plyt.mobile.cloud.ios://oauth/google?state=11111111-2222-4333-8444-555555555555&code=test-code")!
                try? await Task.sleep(for: .seconds(1))
                let opened = await UIApplication.shared.open(callback, options: [:])
                status = opened ? "Callback dispatched" : "No callback handler"
            }
        }
    }
}
#endif
