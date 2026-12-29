// swift-tools-version: 5.10
import PackageDescription

let package = Package(
    name: "FaceEnhanced",
    platforms: [.macOS(.v14)],
    products: [.executable(name: "FaceEnhanced", targets: ["FaceEnhanced"])],
    targets: [
        .executableTarget(
            name: "FaceEnhanced",
            path: "Sources/FaceEnhanced",
            resources: [.process("Resources")]
        )
    ]
)
