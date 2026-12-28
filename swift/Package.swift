// swift-tools-version: 6.0
import PackageDescription

let package = Package(
  name: "Theorem",
  platforms: [.iOS(.v17), .macOS(.v14)],
  products: [
    .library(name: "TheoremWire", targets: ["TheoremWire"]),
    .library(name: "Theorem", targets: ["Theorem"]),
    .library(name: "TheoremUI", targets: ["TheoremUI"]),
  ],
  targets: [
    .target(name: "TheoremWire"),
    .target(name: "Theorem", dependencies: ["TheoremWire"], resources: [.copy("Core")]),
    .target(name: "TheoremUI", dependencies: ["Theorem"]),
    .testTarget(name: "TheoremTests", dependencies: ["Theorem", "TheoremUI"]),
  ]
)
