import SwiftUI

/// One block that holds no others, with what the quotes and lists around it draw beside it.
struct MarkdownRow: Identifiable {
  /// The bar of a quote.
  struct Bar: Equatable {
    let isRightToLeft: Bool
    /// How far in from its side it stands.
    let inset: CGFloat
    /// How far under the top of the row it starts.
    let top: CGFloat
  }

  /// The bullet, number or box of a list's item.
  struct Marker {
    let list: MarkdownList
    let item: MarkdownList.Item
    let depth: Int
    let isQuiet: Bool
    let width: CGFloat
    /// The room before it, from the marker or the edge that it follows.
    let before: CGFloat
    let direction: LayoutDirection
  }

  /// Its place in each block around it, so that it stays the same view as text comes in.
  let id: [Int]
  let block: MarkdownBlock
  let direction: LayoutDirection
  let isQuiet: Bool
  let room: CGFloat
  let bars: [Bar]
  let markers: [Marker]
  /// The room on each side between the last marker there, or the edge, and the block.
  let left: CGFloat
  let right: CGFloat
}

/// Quotes and lists as rows under one another.
///
/// why: Drawn as stacks inside stacks, a reply of deep quotes and lists held the main thread of
/// macOS 15 for over 15 minutes, all of it in measuring stacks. iOS 18 has the same SwiftUI. No row
/// holds another, so the layout does not get deeper with the text.
struct MarkdownRows {
  let style: MarkdownStyle
  /// The room beside what a quote holds.
  let quoteInset: CGFloat
  let markerGap: CGFloat
  /// The room between a list's items.
  let itemGap: CGFloat
  /// The room above and below what each item holds.
  let itemInset: CGFloat
  /// The room that a bullet, a box or a short number stands in.
  let markerSide: CGFloat
  /// The size of a list's letters.
  let letterSize: CGFloat
  /// What an outer list's numbers take beside `markerSide`.
  let numbersRoom: CGFloat

  private(set) var rows: [MarkdownRow] = []
  /// The room above the next row, and under the last one.
  private(set) var room: CGFloat = 0

  init(
    style: MarkdownStyle, quoteInset: CGFloat, markerGap: CGFloat, markerSide: CGFloat,
    letterSize: CGFloat, numbersRoom: CGFloat = 0, itemGap: CGFloat, itemInset: CGFloat
  ) {
    self.style = style
    self.quoteInset = quoteInset
    self.markerGap = markerGap
    self.letterSize = letterSize
    self.numbersRoom = numbersRoom
    self.itemGap = itemGap
    self.itemInset = itemInset
    self.markerSide = markerSide
  }

  /// What the blocks around a row put beside it.
  private struct Place {
    enum Piece {
      case quote(LayoutDirection, start: Int, top: CGFloat)
      case item(MarkdownRow.Marker, start: Int)
    }

    var id: [Int] = []
    var pieces: [Piece] = []
    var depth = 0
    var isQuiet = false
    var style: MarkdownStyle
    var direction: LayoutDirection
  }

  /// Adds blocks. `above` is the block before the first of them, whose margin meets theirs.
  mutating func add(
    _ blocks: [MarkdownBlock], under above: MarkdownBlock?, direction: LayoutDirection
  ) {
    add(blocks, under: above, in: Place(style: style, direction: direction))
  }

  private mutating func add(
    _ blocks: [MarkdownBlock], under above: MarkdownBlock?, in place: Place
  ) {
    var above = above
    for (index, block) in blocks.enumerated() {
      if let above {
        room += max(
          place.style.margins(of: above).after, place.style.margins(of: block).before)
      }
      above = block
      var inner = place
      inner.id.append(index)
      inner.direction =
        block.firstWords.flatMap { TextDirection.of(String($0.characters)) } ?? place.direction
      switch block {
      case .quote(let blocks):
        inner.isQuiet = true
        inner.pieces.append(.quote(inner.direction, start: rows.count, top: room))
        add(blocks, under: nil, in: inner)
      case .list(let list): add(list, in: inner)
      default: close(block, in: inner)
      }
    }
  }

  private mutating func add(_ list: MarkdownList, in place: Place) {
    let width = markerWidth(list, place.depth)
    for (index, item) in list.items.enumerated() {
      room += index > 0 ? itemGap + itemInset : itemInset
      let marker = MarkdownRow.Marker(
        list: list, item: item, depth: place.depth, isQuiet: place.isQuiet, width: width,
        before: 0, direction: place.direction)
      var inner = place
      inner.id.append(index)
      inner.depth += 1
      inner.pieces.append(.item(marker, start: rows.count))
      let count = rows.count
      add(item.blocks, under: nil, in: inner)
      // An item with nothing in it still shows its marker.
      if rows.count == count { close(.paragraph(AttributedString(" ")), in: inner) }
      // Blocks in an item keep the room under the last of them, where the app gave their margins.
      if style.given != nil, item.blocks.count > 1, let last = item.blocks.last {
        room += style.margins(of: last).after
      }
      room += itemInset
    }
  }

  private mutating func close(_ block: MarkdownBlock, in place: Place) {
    var insets: [LayoutDirection: CGFloat] = [:]
    var before: [LayoutDirection: CGFloat] = [:]
    var bars: [MarkdownRow.Bar] = []
    var markers: [MarkdownRow.Marker] = []
    for piece in place.pieces {
      switch piece {
      case .quote(let direction, let start, let top):
        bars.append(
          .init(
            isRightToLeft: direction == .rightToLeft, inset: insets[direction, default: 0],
            top: start == rows.count ? top : 0))
        insets[direction, default: 0] += quoteInset
        before[direction, default: 0] += quoteInset
      case .item(let marker, let start):
        let side = marker.direction
        insets[side, default: 0] += marker.width + markerGap
        guard start == rows.count else {
          before[side, default: 0] += marker.width + markerGap
          continue
        }
        markers.append(
          .init(
            list: marker.list, item: marker.item, depth: marker.depth, isQuiet: marker.isQuiet,
            width: marker.width, before: before[side, default: 0], direction: side))
        before[side] = markerGap
      }
    }
    rows.append(
      MarkdownRow(
        id: place.id, block: block, direction: place.direction, isQuiet: place.isQuiet, room: room,
        bars: bars, markers: markers, left: before[.leftToRight, default: 0],
        right: before[.rightToLeft, default: 0]))
    room = 0
  }

  private func markerWidth(_ list: MarkdownList, _ depth: Int) -> CGFloat {
    let letters =
      list.isOrdered
      ? list.items.map { ListNumber.text($0.number, depth).count }.max() ?? 1 : 1
    // why: A longer number reaches out of its room, as on the web, but no further than the room's
    // own width, so it stays on the screen. Then the room grows.
    let width = (CGFloat(min(letters, 10) - 1) * 0.6 + 0.3) * letterSize
    let extra = list.isOrdered && depth == 0 ? numbersRoom : 0
    return max(markerSide + extra, width - markerSide)
  }
}

/// The bars of the quotes around a row.
struct QuoteBars: Shape {
  static let width: CGFloat = 2

  let bars: [MarkdownRow.Bar]
  /// The pixels in a point. A bar between two of them would blur.
  let scale: CGFloat

  func path(in rect: CGRect) -> Path {
    Path { path in
      for bar in bars {
        let inset = (bar.inset * scale).rounded() / scale
        path.addRect(
          CGRect(
            x: bar.isRightToLeft ? rect.maxX - inset - Self.width : rect.minX + inset,
            y: rect.minY + bar.top, width: Self.width, height: max(0, rect.height - bar.top)))
      }
    }
  }
}
