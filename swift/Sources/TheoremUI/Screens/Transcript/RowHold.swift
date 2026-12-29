import SwiftUI

/// Where the rows in view lie in the list. A plain class, so that a layout draws nothing again.
@MainActor final class RowPlaces {
  /// The coordinate space that the rows are measured in, around the whole list. A scroll does not
  /// move a row in it.
  nonisolated static let space = "transcript list"

  struct Place: Equatable {
    var top: CGFloat
    var height: CGFloat
  }

  private(set) var places: [String: Place] = [:]
  var onChange: () -> Void = {}

  /// Takes the place of a row, or nil once it left the view.
  func note(_ key: String, _ place: Place?) {
    places[key] = place
    onChange()
  }

  /// The row to hold: one in view, whose height is furthest from the window's. A scroll can place
  /// such a row most exactly.
  func hold(top: CGFloat, window: CGFloat) -> RowHold? {
    let inView = places.filter { key, place in
      !EarlierLine.holds(key) && place.top < top + window && place.top + place.height > top
    }
    return inView.max { one, other in
      let (first, second) = (abs(window - one.value.height), abs(window - other.value.height))
      return first == second ? one.value.top > other.value.top : first < second
    }.map { RowHold(key: $0.key, top: $0.value.top - top, height: $0.value.height) }
  }
}

/// A row that keeps its place in the window while what is above it changes.
struct RowHold {
  let key: String
  /// From the top of the window.
  let top: CGFloat
  let height: CGFloat
  private var triesLeft = 8

  init(key: String, top: CGFloat, height: CGFloat) {
    self.key = key
    self.top = top
    self.height = height
  }

  /// The anchor that a scroll to the row needs to put it back, or nil where it is in place. A row
  /// with no place has left the view.
  mutating func anchor(for place: RowPlaces.Place?, top now: CGFloat, window: CGFloat)
    -> UnitPoint?
  {
    let room = window - (place?.height ?? height)
    let isOff = place.map { abs($0.top - now - top) > 1 } ?? true
    guard isOff, abs(room) > 1, triesLeft > 0 else { return nil }
    triesLeft -= 1
    return UnitPoint(x: 0, y: top / room)
  }
}

extension View {
  /// Tells `places` where this row lies while it is drawn.
  @ViewBuilder func placed(_ key: String, in places: RowPlaces?) -> some View {
    if let places {
      onGeometryChange(for: RowPlaces.Place.self) { row in
        let frame = row.frame(in: .named(RowPlaces.space))
        return RowPlaces.Place(top: frame.minY, height: frame.height)
      } action: {
        places.note(key, $0)
      }
      .onDisappear { places.note(key, nil) }
    } else {
      self
    }
  }

  /// Says when a person moves the list, and when it comes to rest. Before iOS 18 nothing says so.
  @ViewBuilder func onScrollMotion(_ action: @escaping (_ isMoving: Bool) -> Void) -> some View {
    if #available(iOS 18, macOS 15, *) {
      onScrollPhaseChange { _, phase in action(phase != .idle) }
    } else {
      self
    }
  }
}
