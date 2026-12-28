import AppKit
import SwiftUI

@testable import TheoremUI

/// A view in a window that no one sees, so that a test can read what it says and press it.
@MainActor final class Stage {
  let window: NSWindow
  let host: NSHostingView<AnyView>

  init(width: CGFloat = 390, height: CGFloat = 1_200, @ViewBuilder _ view: () -> some View) {
    // why: SwiftUI builds its accessibility tree only once something reads the app.
    NSApplication.shared.perform(
      NSSelectorFromString("accessibilitySetValue:forAttribute:"), with: NSNumber(value: true),
      with: "AXEnhancedUserInterface")
    host = NSHostingView(
      rootView: AnyView(
        view().frame(width: width).frame(maxHeight: .infinity, alignment: .top)
          .theoremTheme(.phone)))
    host.frame = CGRect(x: 0, y: 0, width: width, height: height)
    window = NSWindow(
      contentRect: host.frame, styleMask: [.borderless], backing: .buffered, defer: false)
    window.isReleasedWhenClosed = false
    window.contentView = host
    settle()
  }

  func settle(_ seconds: TimeInterval = 0.05) {
    host.layoutSubtreeIfNeeded()
    RunLoop.main.run(until: Date().addingTimeInterval(seconds))
    host.layoutSubtreeIfNeeded()
  }

  struct Element {
    let label: String
    let value: String
    let role: String
    let isEnabled: Bool
    let node: NSObject
  }

  // why: SwiftUI's own nodes answer the accessibility names but not the protocol's type.
  var elements: [Element] {
    var found: [Element] = []
    func read(_ node: NSObject, _ name: String) -> Any? {
      node.responds(to: NSSelectorFromString(name)) ? node.value(forKey: name) : nil
    }
    func words(_ value: Any?) -> String {
      (value as? NSAttributedString)?.string ?? value as? String ?? ""
    }
    func walk(_ node: NSObject, _ depth: Int) {
      guard depth < 80 else { return }
      let label = words(read(node, "accessibilityLabel"))
      let value = words(read(node, "accessibilityValue"))
      if !label.isEmpty || !value.isEmpty {
        found.append(
          Element(
            label: label.isEmpty ? value : label, value: value,
            role: read(node, "accessibilityRole") as? String ?? "",
            isEnabled: read(node, "accessibilityEnabled") as? Bool
              ?? read(node, "isAccessibilityEnabled") as? Bool ?? true,
            node: node))
      }
      for child in read(node, "accessibilityChildren") as? [NSObject] ?? [] {
        walk(child, depth + 1)
      }
    }
    walk(host, 0)
    return found
  }

  var said: [String] { elements.map { "\($0.label) \($0.value)" } }

  func element(_ label: String) -> Element? {
    let all = elements
    return all.first { $0.label == label && $0.role == "AXButton" }
      ?? all.first { $0.label == label }
  }

  func says(_ text: String) -> Bool { said.contains { $0.contains(text) } }

  @discardableResult func press(_ label: String) -> Bool {
    guard let element = element(label), element.isEnabled else { return false }
    element.node.perform(NSSelectorFromString("accessibilityPerformPress"))
    settle()
    return true
  }
}
