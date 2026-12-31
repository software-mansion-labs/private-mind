import AppIntents
import UIKit

struct AskPrivateMindIntent: AppIntent {
  static let title: LocalizedStringResource = "Ask Private Mind"
  static let description = IntentDescription("Opens a new chat with your question in it.")
  static let openAppWhenRun = true

  @Parameter(
    title: "Question",
    requestValueDialog: IntentDialog("What do you want to ask?")
  )
  var question: String

  @MainActor
  func perform() async throws -> some IntentResult {
    var link = URLComponents()
    link.scheme = "private-mind"
    link.host = ""
    link.path = "/"
    link.queryItems = [URLQueryItem(name: "ask", value: question)]
    link.percentEncodedQuery = link.percentEncodedQuery?
      .replacingOccurrences(of: "+", with: "%2B")
    if let url = link.url {
      await UIApplication.shared.open(url)
    }
    return .result()
  }
}

struct PrivateMindShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: AskPrivateMindIntent(),
      phrases: [
        "Ask \(.applicationName)",
        "Ask a question in \(.applicationName)",
      ],
      shortTitle: "Ask Private Mind",
      systemImageName: "bubble.left.and.text.bubble.right"
    )
  }
}
