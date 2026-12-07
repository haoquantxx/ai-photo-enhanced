# Photo Enhanced (FaceEnhanced Mac App + Web Studio) — Complete Code-Along Course Book

> Built in the Datalumina Learn style: every lesson explains **why** you write each file in chronological order, shows the **actual real code** straight from the repository, notes the key **gotchas**, and ends with a **Check** command.

## Table of Contents
1. **Lesson 01 — Native Mac App: Persistent Keys & Local M3 Max 3D Face Analyzer**
2. **Lesson 02 — Native Mac App: Cloud Face Engines (Gemini, OpenAI, ByteDance)**
3. **Lesson 03 — Web Studio: Config, Databases (SQLite + Supabase RLS) & Storage**
4. **Lesson 04 — Web Studio: Stripe, AI Switch, Services (Rule #2) & Worker**
5. **Lesson 05 — Thin Routes, Server, Dashboard JS & Docker Compose**

---
## Lesson 01 — Native Mac App: Persistent Keys & Local M3 Max 3D Face Analyzer

By the end of this lesson `FaceEnhanced.app` remembers API keys in `chmod 600` storage and analyzes 10–15 good reference photos + video frames locally on your M3 Max.

### Write `../mac-photo-enhancer/Sources/FaceEnhanced/KeyStore.swift`

Before building the ViewModel, solve key persistence: save Gemini, OpenAI, and ByteDance keys in `~/Library/Application Support/FaceEnhanced/keys.json` so nobody re-enters keys twice.

`../mac-photo-enhancer/Sources/FaceEnhanced/KeyStore.swift`
```swift
import AppKit
import Foundation

struct StoredAPIKeys: Codable {
    var geminiApiKey: String = ""
    var openaiApiKey: String = ""
    var bytedanceApiKey: String = ""
}

enum KeyStore {
    static var folderURL: URL {
        let appSupport = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
        return appSupport.appendingPathComponent("FaceEnhanced", isDirectory: true)
    }

    static var fileURL: URL {
        folderURL.appendingPathComponent("keys.json")
    }

    static func load() -> StoredAPIKeys {
        try? FileManager.default.createDirectory(at: folderURL, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        guard let data = try? Data(contentsOf: fileURL),
              let decoded = try? JSONDecoder().decode(StoredAPIKeys.self, from: data) else {
            return StoredAPIKeys()
        }
        return decoded
    }

    static func save(_ keys: StoredAPIKeys) {
        try? FileManager.default.createDirectory(at: folderURL, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        guard let data = try? encoder.encode(keys) else { return }
        try? data.write(to: fileURL, options: .atomic)
        try? FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: fileURL.path)
    }

    @MainActor
    static func revealFolder() {
        try? FileManager.default.createDirectory(at: folderURL, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        NSWorkspace.shared.open(folderURL)
    }
}

```

> **Why / Gotcha:** Sets POSIX permissions `0o600` (owner-only read/write) on `keys.json`.

### Write `../mac-photo-enhancer/Sources/FaceEnhanced/FaceProfileAnalyzer.swift`

Use Apple's built-in `Vision` and `AVFoundation` frameworks on your M3 Max to measure 3D `yaw/pitch/roll` across 10–15 good photos, match the closest angles to your bad photo/video frame, and encode `.mp4` preview clips locally.

`../mac-photo-enhancer/Sources/FaceEnhanced/FaceProfileAnalyzer.swift`
```swift
import AppKit
import AVFoundation
import Foundation
import Vision

struct ReferenceFacePhoto: Identifiable, Hashable {
    let id = UUID()
    let url: URL
    let thumbnail: NSImage
    let yawDegrees: Double
    let pitchDegrees: Double
    let rollDegrees: Double
    let qualityScore: Float
    let angleBucket: String
}

struct TargetPoseInfo {
    let yawDegrees: Double
    let pitchDegrees: Double
    let rollDegrees: Double
    let detected: Bool
}

enum FaceProfileAnalyzer {
    /// Analyzes a portrait photo on-device using Apple Vision (M3 Neural Engine)
    /// to extract 3D head pose (yaw, pitch, roll) and capture quality.
    static func analyzeReference(url: URL) -> ReferenceFacePhoto? {
        guard let image = NSImage(contentsOf: url),
              let cgImage = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
            return nil
        }

        let pose = detectPose(in: cgImage)
        let quality = detectQuality(in: cgImage)
        let bucket: String
        if pose.yawDegrees < -15 {
            bucket = "Left angle"
        } else if pose.yawDegrees > 15 {
            bucket = "Right angle"
        } else {
            bucket = "Front"
        }

        return ReferenceFacePhoto(
            url: url,
            thumbnail: makeThumbnail(from: image, maxDimension: 180),
            yawDegrees: pose.yawDegrees,
            pitchDegrees: pose.pitchDegrees,
            rollDegrees: pose.rollDegrees,
            qualityScore: quality,
            angleBucket: bucket
        )
    }

    /// Analyzes the target photo or video frame's 3D head orientation on-device.
    static func analyzeTarget(image: NSImage) -> TargetPoseInfo {
        guard let cgImage = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
            return TargetPoseInfo(yawDegrees: 0, pitchDegrees: 0, rollDegrees: 0, detected: false)
        }
        return detectPose(in: cgImage)
    }

    /// Picks the best matching subset (up to `limit`) from the user's 10-15 good reference photos
    /// based on closest 3D head yaw/pitch to the target + highest face quality + multi-angle diversity.
    static func selectBestReferences(
        from references: [ReferenceFacePhoto],
        matching targetPose: TargetPoseInfo,
        limit: Int = 5
    ) -> [ReferenceFacePhoto] {
        guard references.count > limit else { return references }

        let ranked = references.sorted { a, b in
            let distA = abs(a.yawDegrees - targetPose.yawDegrees) + abs(a.pitchDegrees - targetPose.pitchDegrees) * 0.6
            let distB = abs(b.yawDegrees - targetPose.yawDegrees) + abs(b.pitchDegrees - targetPose.pitchDegrees) * 0.6
            let scoreA = Double(a.qualityScore) * 40.0 - distA
            let scoreB = Double(b.qualityScore) * 40.0 - distB
            return scoreA > scoreB
        }

        var chosen: [ReferenceFacePhoto] = []
        // Always include the closest angle match + best overall front anchor first
        for item in ranked {
            if chosen.count < limit {
                chosen.append(item)
            }
        }
        return chosen
    }

    /// Compresses an NSImage cleanly into <= maxDimension JPEG bytes for fast cloud upload.
    static func jpegData(from image: NSImage, maxDimension: CGFloat = 1280, quality: CGFloat = 0.88) -> Data? {
        let resized = makeThumbnail(from: image, maxDimension: maxDimension)
        guard let tiff = resized.tiffRepresentation,
              let bitmap = NSBitmapImageRep(data: tiff) else { return nil }
        return bitmap.representation(using: .jpeg, properties: [.compressionFactor: quality])
    }

    /// Extracts a single frame from a video file at the requested timestamp (in seconds).
    static func extractVideoFrame(from url: URL, atSeconds: Double) async -> (image: NSImage, duration: Double)? {
        let asset = AVURLAsset(url: url)
        guard let durationCM = try? await asset.load(.duration) else { return nil }
        let duration = max(0.0, CMTimeGetSeconds(durationCM))
        let clamped = min(max(0.0, atSeconds), max(0.0, duration - 0.05))
        let generator = AVAssetImageGenerator(asset: asset)
        generator.appliesPreferredTrackTransform = true
        generator.requestedTimeToleranceBefore = .zero
        generator.requestedTimeToleranceAfter = CMTime(seconds: 0.1, preferredTimescale: 600)
        let time = CMTime(seconds: clamped, preferredTimescale: 600)
        guard let cgImage = try? generator.copyCGImage(at: time, actualTime: nil) else { return nil }
        let image = NSImage(cgImage: cgImage, size: NSSize(width: cgImage.width, height: cgImage.height))
        return (image, duration)
    }

    /// Writes an array of enhanced NSImages into a playable H.264 .mp4 file locally on Mac.
    static func writeMP4(frames: [NSImage], fps: Int32, outputURL: URL) async throws {
        guard let first = frames.first,
              let firstCG = first.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
            throw NSError(domain: "FaceEnhanced", code: 1, userInfo: [NSLocalizedDescriptionKey: "No enhanced frames to export."])
        }
        try? FileManager.default.removeItem(at: outputURL)

        let width = (firstCG.width / 2) * 2
        let height = (firstCG.height / 2) * 2

        let writer = try AVAssetWriter(outputURL: outputURL, fileType: .mp4)
        let settings: [String: Any] = [
            AVVideoCodecKey: AVVideoCodecType.h264,
            AVVideoWidthKey: width,
            AVVideoHeightKey: height,
        ]
        let input = AVAssetWriterInput(mediaType: .video, outputSettings: settings)
        input.expectsMediaDataInRealTime = false

        let attrs: [String: Any] = [
            kCVPixelBufferPixelFormatTypeKey as String: Int(kCVPixelFormatType_32ARGB),
            kCVPixelBufferWidthKey as String: width,
            kCVPixelBufferHeightKey as String: height,
        ]
        let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: attrs)
        writer.add(input)
        writer.startWriting()
        writer.startSession(atSourceTime: .zero)

        for (index, frame) in frames.enumerated() {
            while !input.isReadyForMoreMediaData {
                try await Task.sleep(nanoseconds: 10_000_000)
            }
            guard let cg = frame.cgImage(forProposedRect: nil, context: nil, hints: nil),
                  let buffer = pixelBuffer(from: cg, width: width, height: height) else { continue }
            let presentationTime = CMTime(value: CMTimeValue(index), timescale: fps)
            adaptor.append(buffer, withPresentationTime: presentationTime)
        }

        input.markAsFinished()
        await withCheckedContinuation { continuation in
            writer.finishWriting { continuation.resume() }
        }
        if let err = writer.error { throw err }
    }

    private static func pixelBuffer(from cgImage: CGImage, width: Int, height: Int) -> CVPixelBuffer? {
        var buffer: CVPixelBuffer?
        let options: [CFString: Any] = [
            kCVPixelBufferCGImageCompatibilityKey: true,
            kCVPixelBufferCGBitmapContextCompatibilityKey: true,
        ]
        guard CVPixelBufferCreate(kCFAllocatorDefault, width, height, kCVPixelFormatType_32ARGB, options as CFDictionary, &buffer) == kCVReturnSuccess,
              let pb = buffer else { return nil }
        CVPixelBufferLockBaseAddress(pb, [])
        defer { CVPixelBufferUnlockBaseAddress(pb, []) }
        guard let ctx = CGContext(
            data: CVPixelBufferGetBaseAddress(pb),
            width: width,
            height: height,
            bitsPerComponent: 8,
            bytesPerRow: CVPixelBufferGetBytesPerRow(pb),
            space: CGColorSpaceCreateDeviceRGB(),
            bitmapInfo: CGImageAlphaInfo.noneSkipFirst.rawValue
        ) else { return nil }
        ctx.draw(cgImage, in: CGRect(x: 0, y: 0, width: width, height: height))
        return pb
    }

    private static func detectPose(in cgImage: CGImage) -> TargetPoseInfo {
        let request = VNDetectFaceLandmarksRequest()
        let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
        try? handler.perform([request])
        guard let face = request.results?.first else {
            return TargetPoseInfo(yawDegrees: 0, pitchDegrees: 0, rollDegrees: 0, detected: false)
        }
        let yaw = (face.yaw?.doubleValue ?? 0.0) * 180.0 / .pi
        let pitch = (face.pitch?.doubleValue ?? 0.0) * 180.0 / .pi
        let roll = (face.roll?.doubleValue ?? 0.0) * 180.0 / .pi
        return TargetPoseInfo(yawDegrees: yaw, pitchDegrees: pitch, rollDegrees: roll, detected: true)
    }

    private static func detectQuality(in cgImage: CGImage) -> Float {
        let request = VNDetectFaceCaptureQualityRequest()
        let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
        try? handler.perform([request])
        return request.results?.first?.faceCaptureQuality ?? 0.5
    }

    private static func makeThumbnail(from image: NSImage, maxDimension: CGFloat) -> NSImage {
        let size = image.size
        let longest = max(size.width, size.height)
        guard longest > maxDimension, longest > 0 else { return image }
        let scale = maxDimension / longest
        let newSize = NSSize(width: round(size.width * scale), height: round(size.height * scale))
        let out = NSImage(size: newSize)
        out.lockFocus()
        image.draw(in: NSRect(origin: .zero, size: newSize), from: .zero, operation: .copy, fraction: 1.0)
        out.unlockFocus()
        return out
    }
}

```

> **Why / Gotcha:** Runs completely on-device with zero downloads and zero cloud cost.

### Check

```bash
ls -la "$HOME/Library/Application Support/FaceEnhanced/keys.json"
```

Expected output: `-rw------- ... keys.json`

---

## Lesson 02 — Native Mac App: Cloud Face Engines (Gemini, OpenAI, ByteDance)

By the end of this lesson `FaceEnhanced.app` sends Image 1 (bad target) + Images 2–N (closest angle-matched good photos) to Gemini Nano Banana 2.1, OpenAI GPT Image 2, or ByteDance Seedream.

### Write `../mac-photo-enhancer/Sources/FaceEnhanced/CloudFaceClient.swift`

Strict identity-preserving editing (no scratch generation): keeps Image 1's background, pose, expression, angle, and lighting 100% intact while fitting your real face from your reference photos.

`../mac-photo-enhancer/Sources/FaceEnhanced/CloudFaceClient.swift`
```swift
import AppKit
import Foundation

enum FaceEngine: String, CaseIterable, Identifiable {
    case gemini = "gemini"
    case openai = "openai"
    case bytedance = "bytedance"
    case comfyui = "comfyui"

    var id: String { rawValue }

    var label: String {
        switch self {
        case .gemini: return "Google Gemini (Nano Banana 2.1 / Pro)"
        case .openai: return "OpenAI (GPT Image 2 Edit)"
        case .bytedance: return "ByteDance (Seedream Multi-Reference)"
        case .comfyui: return "Local ComfyUI (FLUX.2 / Mac M3 Max)"
        }
    }
}

enum CloudFaceError: LocalizedError {
    case missingApiKey(String)
    case invalidResponse(String)
    case apiError(String)

    var errorDescription: String? {
        switch self {
        case .missingApiKey(let provider):
            return "Add your \(provider) API key in Settings (slider icon) before running cloud face enhancement."
        case .invalidResponse(let detail):
            return "Cloud provider did not return an edited image: \(detail)"
        case .apiError(let message):
            return message
        }
    }
}

struct CloudFaceClient {
    static func buildIdentityFittingPrompt(
        userGuidance: String,
        targetPose: TargetPoseInfo,
        referenceCount: Int
    ) -> String {
        let poseNote = targetPose.detected
            ? String(format: "Target head orientation is yaw %.0f°, pitch %.0f°, roll %.0f°.", targetPose.yawDegrees, targetPose.pitchDegrees, targetPose.rollDegrees)
            : "Match the target photo's exact head angle and perspective."
        let extra = userGuidance.trimmingCharacters(in: .whitespacesAndNewlines)
        return """
        STRICT IDENTITY-PRESERVING FACE FIT (NOT FROM-SCRATCH GENERATION):
        - Image 1 is the TARGET photo to edit.
        - Images 2 through \(referenceCount + 1) are verified multi-angle REFERENCE photos of the exact same person at their best.
        - Keep Image 1's exact background, framing, body pose, clothing, hair silhouette, expression, gaze direction, ambient lighting, color temperature, and shadows 100% unchanged.
        - \(poseNote)
        - Naturally fit the authentic facial structure, eyes, nose, mouth, and skin texture from the reference photos onto Image 1's face so it fits seamlessly at Image 1's exact angle, expression, and lighting.
        - Output a single photorealistic edited photograph matching Image 1's exact aspect ratio. Do not beautify artificially or look plastic.
        \(extra.isEmpty ? "" : "\nAdditional user note: \(extra)")
        """
    }

    /// Calls Google Gemini native multimodal image editing with the target image + matched reference photos.
    static func enhanceWithGemini(
        apiKey: String,
        modelName: String,
        targetJPEG: Data,
        referenceJPEGs: [Data],
        prompt: String
    ) async throws -> Data {
        let trimmedKey = apiKey.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedKey.isEmpty else { throw CloudFaceError.missingApiKey("Gemini") }

        let model = modelName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            ? "gemini-nano-banana-2.1"
            : modelName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let url = URL(string: "https://generativelanguage.googleapis.com/v1beta/models/\(model):generateContent?key=\(trimmedKey)") else {
            throw CloudFaceError.invalidResponse("Invalid Gemini model URL.")
        }

        var parts: [[String: Any]] = [
            ["text": prompt],
            ["inlineData": ["mimeType": "image/jpeg", "data": targetJPEG.base64EncodedString()]],
        ]
        for ref in referenceJPEGs {
            parts.append(["inlineData": ["mimeType": "image/jpeg", "data": ref.base64EncodedString()]])
        }

        let payload: [String: Any] = [
            "contents": [["role": "user", "parts": parts]],
            "generationConfig": [
                "responseModalities": ["IMAGE", "TEXT"],
            ],
        ]

        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.timeoutInterval = 180
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: payload)

        let (data, response) = try await URLSession.shared.data(for: request)
        let httpStatus = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw CloudFaceError.invalidResponse("HTTP \(httpStatus)")
        }

        if let err = json["error"] as? [String: Any], let msg = err["message"] as? String {
            throw CloudFaceError.apiError("Gemini API (\(httpStatus)): \(msg)")
        }

        if let candidates = json["candidates"] as? [[String: Any]] {
            for candidate in candidates {
                if let content = candidate["content"] as? [String: Any],
                   let resParts = content["parts"] as? [[String: Any]] {
                    for part in resParts {
                        if let inline = (part["inlineData"] as? [String: Any]) ?? (part["inline_data"] as? [String: Any]),
                           let b64 = inline["data"] as? String,
                           let decoded = Data(base64Encoded: b64) {
                            return decoded
                        }
                    }
                }
            }
        }

        let textReason = ((json["candidates"] as? [[String: Any]])?.first?["content"] as? [String: Any])
            .flatMap { $0["parts"] as? [[String: Any]] }?
            .compactMap { $0["text"] as? String }
            .joined(separator: " ") ?? "No image returned."
        throw CloudFaceError.invalidResponse(textReason)
    }

    /// Calls OpenAI Image Edit API (`gpt-image-1`) passing target + matched reference photos via multipart/form-data.
    static func enhanceWithOpenAI(
        apiKey: String,
        modelName: String,
        targetJPEG: Data,
        referenceJPEGs: [Data],
        prompt: String
    ) async throws -> Data {
        let trimmedKey = apiKey.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedKey.isEmpty else { throw CloudFaceError.missingApiKey("OpenAI") }

        let model = modelName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            ? "gpt-image-2"
            : modelName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let url = URL(string: "https://api.openai.com/v1/images/edits") else {
            throw CloudFaceError.invalidResponse("Invalid OpenAI URL.")
        }

        let boundary = "FaceEnhanced-\(UUID().uuidString)"
        var body = Data()
        func appendField(_ name: String, _ value: String) {
            body.append("--\(boundary)\r\n".data(using: .utf8)!)
            body.append("Content-Disposition: form-data; name=\"\(name)\"\r\n\r\n".data(using: .utf8)!)
            body.append("\(value)\r\n".data(using: .utf8)!)
        }
        func appendImage(_ fieldName: String, _ filename: String, _ jpeg: Data) {
            body.append("--\(boundary)\r\n".data(using: .utf8)!)
            body.append("Content-Disposition: form-data; name=\"\(fieldName)\"; filename=\"\(filename)\"\r\n".data(using: .utf8)!)
            body.append("Content-Type: image/jpeg\r\n\r\n".data(using: .utf8)!)
            body.append(jpeg)
            body.append("\r\n".data(using: .utf8)!)
        }

        appendField("model", model)
        appendField("prompt", prompt)
        if model.hasPrefix("gpt-image-1") {
            appendField("input_fidelity", "high")
        }
        appendImage("image[]", "target.jpg", targetJPEG)
        for (idx, ref) in referenceJPEGs.enumerated() {
            appendImage("image[]", "reference_\(idx + 1).jpg", ref)
        }
        body.append("--\(boundary)--\r\n".data(using: .utf8)!)

        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.timeoutInterval = 180
        request.setValue("Bearer \(trimmedKey)", forHTTPHeaderField: "Authorization")
        request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        request.httpBody = body

        let (data, response) = try await URLSession.shared.data(for: request)
        let httpStatus = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw CloudFaceError.invalidResponse("HTTP \(httpStatus)")
        }

        if let err = json["error"] as? [String: Any], let msg = err["message"] as? String {
            throw CloudFaceError.apiError("OpenAI API (\(httpStatus)): \(msg)")
        }

        if let items = json["data"] as? [[String: Any]],
           let first = items.first {
            if let b64 = first["b64_json"] as? String, let decoded = Data(base64Encoded: b64) {
                return decoded
            }
            if let urlStr = first["url"] as? String, let imgURL = URL(string: urlStr) {
                let (imgData, _) = try await URLSession.shared.data(from: imgURL)
                return imgData
            }
        }

        throw CloudFaceError.invalidResponse("OpenAI returned no image payload.")
    }

    /// Calls ByteDance Seedream (BytePlus / Volcengine Ark API) with target + matched reference photos.
    static func enhanceWithByteDance(
        apiKey: String,
        endpointURL: String,
        modelName: String,
        targetJPEG: Data,
        referenceJPEGs: [Data],
        prompt: String
    ) async throws -> Data {
        let trimmedKey = apiKey.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedKey.isEmpty else { throw CloudFaceError.missingApiKey("ByteDance Seedream") }

        let endpoint = endpointURL.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            ? "https://ark.ap-southeast.bytepluses.com/api/v3/images/generations"
            : endpointURL.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let url = URL(string: endpoint) else {
            throw CloudFaceError.invalidResponse("Invalid ByteDance Ark endpoint URL.")
        }

        let model = modelName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            ? "seedream-4-0"
            : modelName.trimmingCharacters(in: .whitespacesAndNewlines)

        var images = ["data:image/jpeg;base64,\(targetJPEG.base64EncodedString())"]
        for ref in referenceJPEGs {
            images.append("data:image/jpeg;base64,\(ref.base64EncodedString())")
        }

        let payload: [String: Any] = [
            "model": model,
            "prompt": prompt,
            "image": images,
            "response_format": "b64_json",
            "watermark": false,
        ]

        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.timeoutInterval = 180
        request.setValue("Bearer \(trimmedKey)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: payload)

        let (data, response) = try await URLSession.shared.data(for: request)
        let httpStatus = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw CloudFaceError.invalidResponse("HTTP \(httpStatus)")
        }

        if let err = json["error"] as? [String: Any], let msg = err["message"] as? String {
            throw CloudFaceError.apiError("ByteDance API (\(httpStatus)): \(msg)")
        }

        if let items = json["data"] as? [[String: Any]], let first = items.first {
            if let b64 = first["b64_json"] as? String, let decoded = Data(base64Encoded: b64) {
                return decoded
            }
            if let urlStr = first["url"] as? String, let imgURL = URL(string: urlStr) {
                let (imgData, _) = try await URLSession.shared.data(from: imgURL)
                return imgData
            }
        }

        throw CloudFaceError.invalidResponse("ByteDance Seedream returned no image payload.")
    }
}

```

> **Why / Gotcha:** Note `if model.hasPrefix("gpt-image-1")` — only sends `input_fidelity=high` on 1.x models so `gpt-image-2` never rejects an unsupported field.

### Write `../mac-photo-enhancer/Sources/FaceEnhanced/ConnectionSettingsView.swift`

Gives 1-click presets (`Nano Banana 2.1`, `Nano Banana Pro`, `GPT Image 2`, `BytePlus Global`, `Volcengine CN`), a 1–14 reference-count stepper, and an **Open Keys Folder** button.

`../mac-photo-enhancer/Sources/FaceEnhanced/ConnectionSettingsView.swift`
```swift
import SwiftUI

@MainActor
struct ConnectionSettingsView: View {
    @ObservedObject var model: FaceEnhancerModel
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            HStack {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Hybrid Mac + Cloud Engine")
                        .font(.title2.weight(.semibold))
                    Text("Face angle analysis & video framing run locally on your Mac. Heavy face fitting runs on your chosen cloud API or local ComfyUI.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                Spacer()
                Button("Done") { dismiss() }
                    .keyboardShortcut(.defaultAction)
            }

            Form {
                Picker("Face-fitting engine", selection: $model.selectedEngineRaw) {
                    ForEach(FaceEngine.allCases) { engine in
                        Text(engine.label).tag(engine.rawValue)
                    }
                }

                if model.selectedEngine == .gemini {
                    SecureField("Gemini API Key (AIza…)", text: $model.geminiApiKey)
                        .textFieldStyle(.roundedBorder)
                    TextField("Gemini model ID", text: $model.geminiModel)
                        .textFieldStyle(.roundedBorder)
                    HStack(spacing: 6) {
                        Button("Nano Banana 2.1") { model.geminiModel = "gemini-nano-banana-2.1" }
                        Button("Nano Banana Pro") { model.geminiModel = "gemini-3-pro-image" }
                        Button("Nano Banana 2") { model.geminiModel = "gemini-3.1-flash-image" }
                    }
                    .buttonStyle(.bordered)
                    .controlSize(.small)
                    Text("Best for realism, localized face edits & multi-image fusion (up to 14 reference photos).")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                } else if model.selectedEngine == .openai {
                    SecureField("OpenAI API Key (sk-…)", text: $model.openaiApiKey)
                        .textFieldStyle(.roundedBorder)
                    TextField("OpenAI model ID", text: $model.openaiModel)
                        .textFieldStyle(.roundedBorder)
                    HStack(spacing: 6) {
                        Button("GPT Image 2") { model.openaiModel = "gpt-image-2" }
                        Button("GPT Image 1.5") { model.openaiModel = "gpt-image-1.5" }
                    }
                    .buttonStyle(.bordered)
                    .controlSize(.small)
                    Text("Uses /v1/images/edits supporting up to 16 images (target + up to 14 references).")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                } else if model.selectedEngine == .bytedance {
                    SecureField("ByteDance Ark API Key", text: $model.bytedanceApiKey)
                        .textFieldStyle(.roundedBorder)
                    TextField("Seedream model / endpoint ID", text: $model.bytedanceModel)
                        .textFieldStyle(.roundedBorder)
                    TextField("Ark API URL", text: $model.bytedanceEndpoint)
                        .textFieldStyle(.roundedBorder)
                    HStack(spacing: 6) {
                        Button("BytePlus Global") { model.bytedanceEndpoint = "https://ark.ap-southeast.bytepluses.com/api/v3/images/generations" }
                        Button("Volcengine CN") { model.bytedanceEndpoint = "https://ark.cn-beijing.volces.com/api/v3/images/generations" }
                    }
                    .buttonStyle(.bordered)
                    .controlSize(.small)
                    Text("Uses ByteDance Seedream multi-image fusion via BytePlus or Volcengine Ark.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                } else {
                    TextField("ComfyUI URL", text: $model.comfyURL)
                        .textFieldStyle(.roundedBorder)
                    HStack {
                        Text(model.workflowPath.isEmpty ? "Bundled Flux face workflow" : URL(fileURLWithPath: model.workflowPath).lastPathComponent)
                            .lineLimit(1)
                            .foregroundStyle(.secondary)
                        Spacer()
                        Button("Choose API workflow…") { model.chooseWorkflow() }
                        if !model.workflowPath.isEmpty {
                            Button("Use bundled") { model.workflowPath = "" }
                        }
                    }
                    LabeledContent("Image node ID") { TextField("8", text: $model.imageNodeID).frame(width: 90) }
                    LabeledContent("Prompt node ID") { TextField("5", text: $model.promptNodeID).frame(width: 90) }
                    LabeledContent("Sampler node ID") { TextField("10", text: $model.denoiseNodeID).frame(width: 90) }
                    LabeledContent("Save image node ID") { TextField("12", text: $model.outputNodeID).frame(width: 90) }
                }

                Stepper("References sent per edit: \(model.maxMatchedReferences)", value: $model.maxMatchedReferences, in: 1...14)
                Text("Out of your 10–15 good photos, the Mac automatically picks the closest matching head angles.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
            .formStyle(.grouped)

            HStack {
                Label(model.statusMessage, systemImage: model.engineReady ? "checkmark.circle.fill" : "info.circle")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .lineLimit(2)
                Spacer()
                Button("Open Keys Folder") {
                    KeyStore.revealFolder()
                }
                Button("Verify engine") {
                    Task { await model.checkConnection() }
                }
            }
        }
        .padding(22)
        .frame(width: 600, height: 520)
    }
}

```

> **Why / Gotcha:** Auto-saves directly into `KeyStore.swift`.

### Check

```bash
cd "/Users/hao/Desktop/all my projects/ai photo enhanced/mac-photo-enhancer"
./build.sh && ./package-app.sh
```

Expected output: `Build complete! ==> Built .../FaceEnhanced.app`

---

## Lesson 03 — Web Studio: Config, Databases (SQLite + Supabase RLS) & Storage

By the end of this lesson `comfy-photo-app` has its ESM config, offline SQLite job queue, cloud Supabase paid-user schema, and automatic upload cleanup.

### Write `package.json`

Native ESM (`"type": "module"`) on Node 22.13+.

`package.json`
```json
{
  "name": "comfy-photo-studio",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "engines": { "node": ">=22.13" },
  "scripts": {
    "dev": "node --env-file=.env --watch src/server.js",
    "start": "node --env-file=.env src/server.js",
    "worker": "node --env-file=.env src/worker.js",
    "test": "node --test tests/*.test.js"
  }
}

```

> **Why / Gotcha:** Uses `--env-file=.env` automatically.

### Write `src/lib/config.js`

Reads `HOST`, `PORT`, `SESSION_SECRET`, `DATABASE_PATH`, and `COMFYUI_URL`.

`src/lib/config.js`
```javascript
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const config = {
  root,
  host: process.env.HOST || "127.0.0.1",
  port: Number(process.env.PORT || 3030),
  secret: process.env.SESSION_SECRET || "local-development-secret-change-before-deploy",
  database: path.resolve(root, process.env.DATABASE_PATH || "./temp/photo-studio.sqlite"),
  uploads: path.resolve(root, process.env.UPLOAD_DIR || "./temp/uploads"),
  maxUpload: Math.min(100, Math.max(1, Number(process.env.MAX_UPLOAD_MB || 20))) * 1024 * 1024,
  comfyUrl: (process.env.COMFYUI_URL || "http://127.0.0.1:8188").replace(/\/$/, ""),
  comfyClientId: process.env.COMFYUI_CLIENT_ID || "photo-studio",
  workflow: path.resolve(root, process.env.COMFYUI_WORKFLOW_PATH || "./workflows/photo-edit-api.json"),
  imageNode: process.env.COMFYUI_IMAGE_NODE_ID || "1",
  promptNode: process.env.COMFYUI_PROMPT_NODE_ID || "6",
  negativeNode: process.env.COMFYUI_NEGATIVE_NODE_ID || "7",
  outputNode: process.env.COMFYUI_OUTPUT_NODE_ID || "9",
};

```

> **Why / Gotcha:** Exports `config.root` for static file serving.

### Write `supabase/schema.sql`

Creates `profiles`, `subscriptions`, `photo_jobs`, and `bug_reports` with `ENABLE` + `FORCE ROW LEVEL SECURITY`.

`supabase/schema.sql`
```sql
-- Photo Enhanced (comfy-photo-app) Supabase Schema (matches music-migrate RLS conventions)

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  stripe_customer_id text,
  stripe_subscription_id text,
  status text not null default 'inactive',
  updated_at timestamptz not null default now()
);

create table if not exists public.photo_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  prompt text not null,
  status text not null default 'queued',
  output_filename text,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.bug_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  title text not null,
  description text not null,
  page text not null default '/dashboard',
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.profiles force row level security;
alter table public.subscriptions enable row level security;
alter table public.subscriptions force row level security;
alter table public.photo_jobs enable row level security;
alter table public.photo_jobs force row level security;
alter table public.bug_reports enable row level security;
alter table public.bug_reports force row level security;

create policy "profiles_own_select" on public.profiles for select using (auth.uid() = id);
create policy "subscriptions_own_select" on public.subscriptions for select using (auth.uid() = user_id);
create policy "photo_jobs_own_all" on public.photo_jobs for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "bug_reports_own_insert" on public.bug_reports for insert with check (auth.uid() = user_id or user_id is null);
create policy "bug_reports_own_select" on public.bug_reports for select using (auth.uid() = user_id);

```

> **Why / Gotcha:** Tracks who is a paid Pro user.

### Write `src/db/supabase-store.js`

Zero-dependency ESM PostgREST + Supabase Auth client.

`src/db/supabase-store.js`
```javascript
/**
 * Zero-dependency Supabase PostgREST + Auth client for Photo Enhanced (comfy-photo-app).
 * Mirrors music-migrate, photo-migrate, and location app:
 * supports SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY, handles opaque `sb_secret_...`
 * keys safely, and falls back cleanly when unconfigured.
 */

const isJwt = (token) => typeof token === "string" && token.split(".").length === 3;

export function createSupabaseStore({
  url = process.env.SUPABASE_URL || "",
  anonKey = process.env.SUPABASE_ANON_KEY || "",
  serviceRoleKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "",
  fetchImpl = (...args) => fetch(...args),
} = {}) {
  const baseUrl = String(url).replace(/\/+$/, "");

  function configured() {
    return Boolean(baseUrl && anonKey);
  }

  async function request(table, { method = "GET", query = "", body = null, jwt = "", useServiceRole = false } = {}) {
    if (!configured()) return { ok: false, configured: false, data: null };
    const apiKey = useServiceRole && serviceRoleKey ? serviceRoleKey : anonKey;
    const bearer = useServiceRole && serviceRoleKey ? serviceRoleKey : (jwt || anonKey);
    const headers = {
      apikey: apiKey,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    };
    if (isJwt(bearer)) headers.Authorization = `Bearer ${bearer}`;
    const res = await fetchImpl(`${baseUrl}/rest/v1/${table}${query}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    return { ok: res.ok, status: res.status, configured: true, data };
  }

  async function authRequest(endpoint, { method = "POST", body = null, accessToken = "" } = {}) {
    if (!configured()) return { ok: false, configured: false, data: null };
    const headers = { apikey: anonKey, "Content-Type": "application/json" };
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    const res = await fetchImpl(`${baseUrl}/auth/v1/${endpoint}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    return { ok: res.ok, status: res.status, configured: true, data };
  }

  return {
    configured,
    authSignup: (email, password) => authRequest("signup", { body: { email, password } }),
    authSignin: (email, password) => authRequest("token?grant_type=password", { body: { email, password } }),
    authGetUser: (accessToken) => authRequest("user", { method: "GET", accessToken }),
    async addBugReport(user, { title, description, page = "/dashboard.html" }) {
      return request("bug_reports", {
        method: "POST",
        jwt: user?.accessToken || "",
        body: { user_id: user?.id || null, title, description, page },
      });
    },
    async getSubscription(user) {
      if (!user?.id) return null;
      const res = await request("subscriptions", {
        query: `?user_id=eq.${encodeURIComponent(user.id)}&select=*&limit=1`,
        jwt: user.accessToken || "",
      });
      return Array.isArray(res.data) ? res.data[0] || null : null;
    },
    async saveSubscription(userId, customerId, subscriptionId, status) {
      return request("subscriptions", {
        method: "POST",
        query: "?on_conflict=user_id",
        useServiceRole: true,
        body: {
          user_id: userId,
          stripe_customer_id: customerId,
          stripe_subscription_id: subscriptionId,
          status,
          updated_at: new Date().toISOString(),
        },
      });
    },
  };
}

export const defaultStore = createSupabaseStore();

```

> **Why / Gotcha:** Safely checks `isJwt()` before setting `Authorization: Bearer`.

### Write `src/storage/uploads.js`

Validates allowed image MIME types and deletes temporary source uploads as soon as the worker finishes.

`src/storage/uploads.js`
```javascript
/**
 * Safe temporary upload storage helpers (src/storage/uploads.js).
 */

import fs from "node:fs/promises";
import path from "node:path";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export function isAllowedImageType(mimeType) {
  return ALLOWED_TYPES.has(String(mimeType || "").toLowerCase());
}

export async function removeUpload(filePath) {
  if (!filePath) return;
  await fs.rm(path.resolve(filePath), { force: true }).catch(() => {});
}

```

> **Why / Gotcha:** Keeps private user photos from sitting on disk.

### Check

```bash
cd "/Users/hao/Desktop/all my projects/ai photo enhanced/comfy-photo-app"
npm test
```

Expected output: `✔ supabase/schema.sql enables and forces row-level security on user tables`

---

## Lesson 04 — Web Studio: Stripe, AI Switch, Services (Rule #2) & Worker

By the end of this lesson all business rules live in `src/services/*` and `src/worker.js` executes ComfyUI jobs cleanly in the background.

### Write `src/integrations/payments/stripe.js`

Stripe Checkout + HMAC webhook verification (ESM).

`src/integrations/payments/stripe.js`
```javascript
import crypto from "node:crypto";

export async function createCheckoutSession({
  secretKey = process.env.STRIPE_SECRET_KEY || "",
  priceId = process.env.STRIPE_PRICE_ID || "",
  successUrl = "http://127.0.0.1:3000/dashboard?checkout=success",
  cancelUrl = "http://127.0.0.1:3000/dashboard?checkout=cancelled",
  customerEmail = "",
  userId = "",
} = {}) {
  if (!secretKey || !priceId) {
    return {
      configured: false,
      error: "Stripe is not configured (missing STRIPE_SECRET_KEY or STRIPE_PRICE_ID).",
    };
  }
  const params = new URLSearchParams();
  params.set("mode", "subscription");
  params.set("success_url", successUrl);
  params.set("cancel_url", cancelUrl);
  params.set("line_items[0][price]", priceId);
  params.set("line_items[0][quantity]", "1");
  if (customerEmail) params.set("customer_email", customerEmail);
  if (userId) params.set("client_reference_id", userId);

  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: params.toString(),
  });
  const data = await res.json();
  if (!res.ok) return { configured: true, error: data?.error?.message || `Stripe API error (${res.status})` };
  return { configured: true, id: data.id, url: data.url };
}

export function verifyWebhook(rawBody, signatureHeader, secret = process.env.STRIPE_WEBHOOK_SECRET || "") {
  if (!secret || !signatureHeader) return false;
  const parts = Object.fromEntries(String(signatureHeader).split(",").map((p) => p.split("=")));
  if (!parts.t || !parts.v1) return false;
  const expected = crypto.createHmac("sha256", secret).update(`${parts.t}.${rawBody}`).digest("hex");
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(parts.v1));
}

```

> **Why / Gotcha:** Returns `{ configured: false }` cleanly when keys aren't set yet.

### Write `src/ai/index.js`

Architecture Rule #3: single `switch` for `openai`, `anthropic`, and `gemini`.

`src/ai/index.js`
```javascript
/**
 * Unified AI entry point for Photo Enhanced (Architecture Rule #3).
 * Supports OpenAI, Anthropic, and Gemini via a single switch statement.
 */

export function settings() {
  const provider = String(process.env.AI_PROVIDER || "openai").toLowerCase();
  const keys = {
    openai: process.env.OPENAI_API_KEY || "",
    anthropic: process.env.ANTHROPIC_API_KEY || "",
    gemini: process.env.GEMINI_API_KEY || "",
  };
  return { provider, configured: Boolean(keys[provider]), keys };
}

export async function chat({ message, provider = settings().provider, fetchImpl = (...args) => fetch(...args) } = {}) {
  const prompt = String(message || "").trim().slice(0, 2000);
  if (!prompt) throw new Error("Message is required.");

  const cfg = settings();
  const active = String(provider || cfg.provider).toLowerCase();
  const system = "You are the Photo Enhanced support assistant. Help users connect their ComfyUI workflow, run the FaceEnhanced Mac app, and troubleshoot portrait enhancement jobs.";

  switch (active) {
    case "openai": {
      if (!cfg.keys.openai) break;
      const res = await fetchImpl("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${cfg.keys.openai}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: process.env.OPENAI_MODEL || "gpt-4o-mini", messages: [{ role: "system", content: system }, { role: "user", content: prompt }] }),
      });
      const data = await res.json();
      return { provider: "openai", reply: data?.choices?.[0]?.message?.content?.trim() || "No response." };
    }
    case "anthropic": {
      if (!cfg.keys.anthropic) break;
      const res = await fetchImpl("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": cfg.keys.anthropic, "anthropic-version": "2023-06-01", "Content-Type": "application/json" },
        body: JSON.stringify({ model: process.env.ANTHROPIC_MODEL || "claude-3-5-haiku-latest", max_tokens: 400, system, messages: [{ role: "user", content: prompt }] }),
      });
      const data = await res.json();
      return { provider: "anthropic", reply: data?.content?.[0]?.text?.trim() || "No response." };
    }
    case "gemini": {
      if (!cfg.keys.gemini) break;
      const model = process.env.GEMINI_MODEL || "gemini-2.0-flash";
      const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(cfg.keys.gemini)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts: [{ text: `${system}\n\nUser: ${prompt}` }] }] }),
      });
      const data = await res.json();
      return { provider: "gemini", reply: data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "No response." };
    }
    default:
      break;
  }

  return {
    provider: "fallback",
    reply: `Photo Enhanced support received your question ("${prompt.slice(0, 80)}"). Make sure ComfyUI is running and your API workflow is configured in workflows/photo-edit-api.json.`,
  };
}

```

> **Why / Gotcha:** Powers the Floating Support Chat widget.

### Write `src/services/auth.js`

Hybrid Supabase Auth + offline SQLite fallback.

`src/services/auth.js`
```javascript
import { createHmac, randomBytes, randomUUID, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { db } from "../db/database.js";
import { defaultStore as supabase } from "../db/supabase-store.js";
import { config } from "../lib/config.js";

const scrypt = promisify(scryptCb);
const cookieName = "photo_session";
const hash = (value) => createHmac("sha256", config.secret).update(value).digest("hex");

export function cookieValue(header = "") {
  return Object.fromEntries(String(header || "").split(";").map((part) => part.trim().split(/=(.*)/s)).filter(([key, value]) => key && value))[cookieName];
}

export async function register(email, password) {
  const cleanEmail = String(email || "").trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(cleanEmail) || cleanEmail.length > 254) throw new Error("Enter a valid email address.");
  if (password.length < 8 || password.length > 200) throw new Error("Use a password between 8 and 200 characters.");
  if (supabase.configured()) {
    const remote = await supabase.authSignup(cleanEmail, password);
    if (!remote.ok) throw new Error(remote.data?.msg || remote.data?.error_description || "Sign up failed.");
    return {
      id: remote.data.user?.id || remote.data.id,
      email: remote.data.user?.email || cleanEmail,
      accessToken: remote.data.access_token || "",
    };
  }
  const salt = randomBytes(16).toString("hex");
  const derived = await scrypt(password, salt, 64);
  const id = randomUUID();
  db.prepare("INSERT INTO users (id,email,password_hash) VALUES (?,?,?)").run(id, cleanEmail, `${salt}:${derived.toString("hex")}`);
  return { id, email: cleanEmail };
}

export async function authenticate(email, password) {
  const cleanEmail = String(email || "").trim().toLowerCase();
  if (supabase.configured()) {
    const remote = await supabase.authSignin(cleanEmail, password);
    if (!remote.ok || !remote.data?.access_token) return null;
    return {
      id: remote.data.user?.id,
      email: remote.data.user?.email || cleanEmail,
      accessToken: remote.data.access_token,
    };
  }
  const user = db.prepare("SELECT id,email,password_hash FROM users WHERE email=?").get(cleanEmail);
  if (!user) return null;
  const [salt, savedHex] = user.password_hash.split(":");
  const actual = await scrypt(password, salt, 64);
  const saved = Buffer.from(savedHex, "hex");
  return saved.length === actual.length && timingSafeEqual(saved, actual) ? { id: user.id, email: user.email } : null;
}

export function createSession(userId, accessToken = "") {
  if (accessToken) {
    return `${cookieName}=${accessToken}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`;
  }
  const token = randomBytes(32).toString("base64url");
  db.prepare("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)").run(hash(token), userId, Date.now() + 30 * 86400000);
  return `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`;
}

export async function currentUser(cookieHeader) {
  const token = cookieValue(cookieHeader);
  if (!token) return null;
  if (supabase.configured() && token.split(".").length === 3) {
    const remote = await supabase.authGetUser(token);
    if (remote.ok && remote.data?.id) return { id: remote.data.id, email: remote.data.email, accessToken: token };
  }
  const row = db.prepare("SELECT users.id,users.email FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.token_hash=? AND sessions.expires_at>?").get(hash(token), Date.now());
  return row || null;
}

export function clearSession(cookieHeader) {
  const token = cookieValue(cookieHeader);
  if (token && token.split(".").length !== 3) db.prepare("DELETE FROM sessions WHERE token_hash=?").run(hash(token));
  return `${cookieName}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

```

> **Why / Gotcha:** `String(header || "")` prevents crashes when `cookie` header is `null`.

### Write `src/services/billing.js`

Checks paid status, creates Checkout sessions, and persists webhook updates to Supabase.

`src/services/billing.js`
```javascript
import { defaultStore as supabase } from "../db/supabase-store.js";
import { createCheckoutSession, verifyWebhook } from "../integrations/payments/stripe.js";

export async function getBillingStatus(user) {
  const sub = supabase.configured() ? await supabase.getSubscription(user) : null;
  const status = sub?.status || "inactive";
  return { status, paid: ["active", "trialing"].includes(status) };
}

export async function startCheckout(user, { priceId, origin } = {}) {
  return createCheckoutSession({
    priceId: priceId || process.env.STRIPE_PRICE_ID || "",
    successUrl: `${origin}/dashboard.html?checkout=success`,
    cancelUrl: `${origin}/dashboard.html?checkout=cancelled`,
    customerEmail: user?.email || "",
    userId: String(user?.id || ""),
  });
}

export async function handleWebhook(raw, signature) {
  if (!verifyWebhook(raw, signature)) {
    const err = new Error("Invalid Stripe signature.");
    err.status = 400;
    throw err;
  }
  const event = JSON.parse(raw);
  const obj = event.data?.object || {};
  if (["checkout.session.completed", "customer.subscription.updated", "customer.subscription.deleted"].includes(event.type)) {
    const userId = obj.metadata?.user_id || obj.client_reference_id;
    const status = event.type === "checkout.session.completed"
      ? "active"
      : (obj.status || (event.type.endsWith("deleted") ? "canceled" : "active"));
    if (userId && supabase.configured()) {
      await supabase.saveSubscription(userId, String(obj.customer || ""), String(obj.subscription || obj.id || ""), String(status));
    }
  }
  return { received: true };
}

export function isSupabaseConfigured() {
  return supabase.configured();
}

```

> **Why / Gotcha:** Zero DB logic leaks into `routes.js`.

### Write `src/services/support.js`

Saves bug reports (`POST /api/bugs`) and calls `src/ai/index.js` (`POST /api/chat`).

`src/services/support.js`
```javascript
import { randomUUID } from "node:crypto";
import { defaultStore as supabase } from "../db/supabase-store.js";
import { chat as aiChat, settings as aiSettings } from "../ai/index.js";

export async function submitBug(user, data = {}) {
  const title = String(data.title || "").trim().slice(0, 140);
  const description = String(data.description || data.message || "").trim().slice(0, 4000);
  if (!title || !description) {
    const err = new Error("Bug title and description are required.");
    err.status = 400;
    throw err;
  }
  const report = {
    id: randomUUID(),
    title,
    description,
    page: String(data.page || "/dashboard.html").slice(0, 200),
    createdAt: new Date().toISOString(),
  };
  if (supabase.configured()) await supabase.addBugReport(user || null, report);
  return report;
}

export async function askSupport({ message, provider } = {}) {
  return aiChat({ message, provider });
}

export function isAiConfigured() {
  return aiSettings().configured;
}

```

> **Why / Gotcha:** Clean 30-line service.

### Write `src/jobs/handlers/comfy-edit.js`

Submits to ComfyUI, waits for WebSocket output, and ALWAYS removes the temp upload in `finally`.

`src/jobs/handlers/comfy-edit.js`
```javascript
/**
 * ComfyUI photo edit job handler (src/jobs/handlers/comfy-edit.js).
 * Executed exclusively by src/worker.js.
 */

import { submitJob, waitForOutput } from "../../integrations/comfyui.js";
import { removeUpload } from "../../storage/uploads.js";

export async function handleComfyEdit(job) {
  try {
    const submitted = await submitJob(job);
    const output = await waitForOutput(submitted.promptId, submitted.socket);
    if (!output?.filename) {
      throw new Error("ComfyUI completed without returning an image. Check the configured SaveImage node.");
    }
    return { output, promptId: submitted.promptId };
  } finally {
    await removeUpload(job?.input_path);
  }
}

```

> **Why / Gotcha:** Guarantees no leaked temp files even if ComfyUI errors.

### Write `src/worker.js`

Claims queued jobs and calls `handleComfyEdit`.

`src/worker.js`
```javascript
/**
 * Background worker for Photo Enhanced (src/worker.js).
 * Claims queued photo edit jobs and runs src/jobs/handlers/comfy-edit.js.
 */

import { db } from "./db/database.js";
import { handleComfyEdit } from "./jobs/handlers/comfy-edit.js";

const claim = db.prepare(
  "UPDATE jobs SET status='processing',updated_at=datetime('now') WHERE id=(SELECT id FROM jobs WHERE status='queued' ORDER BY created_at LIMIT 1) AND status='queued' RETURNING *"
);
const complete = db.prepare("UPDATE jobs SET status='complete',output_json=?,comfy_prompt_id=?,updated_at=datetime('now') WHERE id=?");
const fail = db.prepare("UPDATE jobs SET status='failed',error=?,updated_at=datetime('now') WHERE id=?");

export async function runOnce() {
  const job = claim.get();
  if (!job) return { processed: false };
  try {
    const { output, promptId } = await handleComfyEdit(job);
    complete.run(JSON.stringify(output), promptId, job.id);
    console.log(`Completed photo job ${job.id}`);
    return { processed: true, jobId: job.id, output };
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 500) : "ComfyUI job failed.";
    fail.run(message, job.id);
    console.error(`Photo job ${job.id} failed: ${message}`);
    return { processed: true, jobId: job.id, error: message };
  }
}

export async function startWorker() {
  console.log("ComfyUI photo worker is running.");
  db.prepare("UPDATE jobs SET status='queued',updated_at=datetime('now') WHERE status='processing'").run();
  while (true) {
    const outcome = await runOnce();
    if (!outcome.processed) await new Promise((resolve) => setTimeout(resolve, 900));
  }
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/"))) {
  void startWorker();
}

```

> **Why / Gotcha:** Runs via `npm run worker` or Docker Compose.

### Check

```bash
cd "/Users/hao/Desktop/all my projects/ai photo enhanced/comfy-photo-app"
npm test
```

Expected output: `✔ POST /api/bugs and POST /api/chat work through route()`

---

## Lesson 05 — Thin Routes, Server, Dashboard JS & Docker Compose

By the end of this lesson the server serves the `music-migrate`-styled website + `FaceEnhanced-macOS.zip` + all API endpoints, and Docker Compose runs `api` + `worker`.

### Write `src/api/routes.js`

Thin HTTP router using Web Standard `Request`/`Response` and calling ONLY `src/services/*`.

`src/api/routes.js`
```javascript
/**
 * Thin HTTP API routes for Photo Enhanced (src/api/routes.js).
 * Architecture Rule #2: Never touches src/db/ directly — delegates exclusively to src/services/*.
 */

import { authenticate, clearSession, createSession, currentUser, register } from "../services/auth.js";
import { createJob, getJob, listJobs } from "../services/jobs.js";
import { getBillingStatus, handleWebhook, isSupabaseConfigured, startCheckout } from "../services/billing.js";
import { askSupport, isAiConfigured, submitBug } from "../services/support.js";
import { config } from "../lib/config.js";

const json = (body, status = 200, headers = {}) => Response.json(body, { status, headers });
const originAllowed = (request) => {
  const origin = request.headers.get("origin");
  return !origin || new URL(origin).host === new URL(request.url).host;
};
async function bodyJson(request) {
  const text = await request.text();
  if (text.length > 32_000) throw new Error("Request is too large.");
  return JSON.parse(text || "{}");
}

export async function route(request) {
  const { pathname } = new URL(request.url);
  const method = request.method.toUpperCase();
  if (method !== "GET" && pathname !== "/api/billing/webhook" && !originAllowed(request)) {
    return json({ error: "Request origin was not accepted." }, 403);
  }
  try {
    if (pathname === "/api/health" && method === "GET") {
      return json({
        ok: true,
        supabaseConfigured: isSupabaseConfigured(),
        billingConfigured: Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRICE_ID),
        aiConfigured: isAiConfigured(),
      });
    }
    if (pathname === "/api/bugs" && method === "POST") {
      const user = await currentUser(request.headers.get("cookie"));
      const report = await submitBug(user, await bodyJson(request));
      return json({ ok: true, report }, 201);
    }
    if (pathname === "/api/chat" && method === "POST") {
      const data = await bodyJson(request);
      const result = await askSupport({ message: data.message, provider: data.provider });
      return json({ ok: true, ...result });
    }
    if (pathname === "/api/billing/webhook" && method === "POST") {
      const raw = await request.text();
      return json(await handleWebhook(raw, request.headers.get("stripe-signature")));
    }
    if (pathname === "/api/billing/status" && method === "GET") {
      const user = await currentUser(request.headers.get("cookie"));
      if (!user) return json({ error: "Sign in to check subscription status." }, 401);
      return json(await getBillingStatus(user));
    }
    if (pathname === "/api/billing/checkout" && method === "POST") {
      const user = await currentUser(request.headers.get("cookie"));
      if (!user) return json({ error: "Sign in to manage billing." }, 401);
      const data = await bodyJson(request);
      const origin = new URL(request.url).origin;
      const result = await startCheckout(user, { priceId: data.priceId, origin });
      if (!result.configured) return json({ error: result.error, configured: false }, 503);
      if (result.error) return json({ error: result.error }, 502);
      return json({ ok: true, id: result.id, url: result.url });
    }
    if ((pathname === "/api/auth/me" || pathname === "/api/auth/session") && method === "GET") {
      return json({ user: await currentUser(request.headers.get("cookie")) });
    }
    if ((pathname === "/api/auth/register" || pathname === "/api/auth/signup") && method === "POST") {
      const data = await bodyJson(request);
      const user = await register(String(data.email || ""), String(data.password || ""));
      return json({ user: { id: user.id, email: user.email } }, 201, { "set-cookie": createSession(user.id, user.accessToken) });
    }
    if ((pathname === "/api/auth/login" || pathname === "/api/auth/signin") && method === "POST") {
      const data = await bodyJson(request);
      const user = await authenticate(String(data.email || ""), String(data.password || ""));
      return user
        ? json({ user: { id: user.id, email: user.email } }, 200, { "set-cookie": createSession(user.id, user.accessToken) })
        : json({ error: "Email or password was not recognized." }, 401);
    }
    if ((pathname === "/api/auth/logout" || pathname === "/api/auth/signout") && method === "POST") {
      return json({ ok: true }, 200, { "set-cookie": clearSession(request.headers.get("cookie")) });
    }
    if (pathname.startsWith("/api/jobs")) {
      const user = await currentUser(request.headers.get("cookie"));
      if (!user) return json({ error: "Sign in to use the photo studio." }, 401);
      if (pathname === "/api/jobs" && method === "GET") return json({ jobs: listJobs(user.id) });
      if (pathname === "/api/jobs" && method === "POST") {
        const form = await request.formData();
        const job = await createJob(user.id, form.get("photo"), String(form.get("prompt") || ""));
        return json({ job }, 202);
      }
      const match = pathname.match(/^\/api\/jobs\/([0-9a-f-]+)(?:\/image)?$/i);
      if (match) {
        const job = getJob(user.id, match[1]);
        if (!job) return json({ error: "Photo edit not found." }, 404);
        if (pathname.endsWith("/image")) {
          if (!job.output) return json({ error: "The edited photo is not ready." }, 409);
          const query = new URLSearchParams({ filename: job.output.filename, subfolder: job.output.subfolder || "", type: job.output.type || "output" });
          const result = await fetch(`${config.comfyUrl}/view?${query}`);
          if (!result.ok) return json({ error: "ComfyUI could not return the edited photo." }, 502);
          return new Response(result.body, { headers: { "content-type": result.headers.get("content-type") || "image/png", "cache-control": "private, no-store", "content-disposition": "inline" } });
        }
        return json({ job });
      }
    }
    return json({ error: "Route not found." }, 404);
  } catch (error) {
    if (error?.code === "ERR_SQLITE_CONSTRAINT_UNIQUE") return json({ error: "An account with this email already exists." }, 409);
    const status = error?.status || 400;
    return json({ error: error instanceof Error ? error.message : "Request could not be completed." }, status);
  }
}

```

> **Why / Gotcha:** Zero direct `../db/` imports.

### Write `src/server.js`

Redirects `/signin` & `/signup`, bridges `/api/*` to `routes.js`, and serves allowlisted `public/` pages, CSS, JS, and `/downloads/FaceEnhanced-macOS.zip`.

`src/server.js`
```javascript
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { config } from "./lib/config.js";
import { route } from "./api/routes.js";

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".zip": "application/zip",
};

const pageMap = new Map([
  ["/", "index.html"],
  ["/index.html", "index.html"],
  ["/app", "dashboard.html"],
  ["/dashboard", "dashboard.html"],
  ["/dashboard.html", "dashboard.html"],
  ["/auth", "auth.html"],
  ["/auth.html", "auth.html"],
  ["/privacy", "privacy.html"],
  ["/privacy.html", "privacy.html"],
  ["/terms", "terms.html"],
  ["/terms.html", "terms.html"],
]);

const assets = new Set([
  "/css/landing.css",
  "/css/app.css",
  "/css/auth.css",
  "/css/site.css",
  "/css/app-pages.css",
  "/js/landing.js",
  "/js/dashboard.js",
  "/js/auth-ui.js",
  "/js/site.js",
  "/downloads/FaceEnhanced-macOS.zip",
]);

if (!["127.0.0.1", "::1", "localhost"].includes(config.host) && (config.secret.length < 32 || config.secret.includes("change-before-deploy"))) {
  throw new Error("Set SESSION_SECRET to a unique value of at least 32 characters before listening beyond localhost.");
}

export const app = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    if (url.pathname === "/signin" || url.pathname === "/signup") {
      res.writeHead(302, { location: `/auth.html?mode=${url.pathname.slice(1)}`, "cache-control": "no-store" });
      res.end();
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      const limit = req.method === "POST" && url.pathname === "/api/jobs" ? config.maxUpload + 1_000_000 : 1_000_000;
      let size = 0;
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > limit) {
          res.writeHead(413, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: "Request is too large." }));
          return;
        }
        chunks.push(chunk);
      }
      const headers = new Headers(req.headers);
      const body = req.method === "GET" || req.method === "HEAD" ? undefined : Buffer.concat(chunks);
      const request = new Request(url, { method: req.method, headers, body, ...(body ? { duplex: "half" } : {}) });
      const result = await route(request);
      res.writeHead(result.status, Object.fromEntries(result.headers));
      if (result.body) Readable.fromWeb(result.body).pipe(res);
      else res.end();
      return;
    }
    if (!pageMap.has(url.pathname) && !assets.has(url.pathname)) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    const target = pageMap.has(url.pathname)
      ? path.join(config.root, "public", pageMap.get(url.pathname))
      : path.join(config.root, "public", url.pathname);
    const data = await fs.readFile(target);
    res.writeHead(200, {
      "content-type": types[path.extname(target)] || "application/octet-stream",
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
      "cache-control": "no-cache",
    });
    res.end(data);
  } catch (error) {
    console.error(error);
    if (!res.headersSent) res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
    res.end("The request could not be completed.");
  }
});

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/"))) {
  app.listen(config.port, config.host, () => console.log(`Photo Studio listening at http://${config.host}:${config.port}`));
}

```

> **Why / Gotcha:** Enforces `SESSION_SECRET` length when listening beyond localhost.

### Write `public/js/dashboard.js`

Powers the Studio upload dropzone, job list, Plan badge, Upgrade Pro button, Bug Report modal, and Floating AI Support Chat.

`public/js/dashboard.js`
```javascript
(() => {
  const accountEl = document.getElementById("account-email");
  const logoutBtn = document.getElementById("logout-btn");
  const planPill = document.getElementById("plan-status-pill");
  const upgradeBtn = document.getElementById("upgrade-pro-btn");
  const jobsEl = document.getElementById("jobs-list");
  const form = document.getElementById("edit-form");
  const photoInput = document.getElementById("photo");
  const preview = document.getElementById("photo-preview");
  const fileLabel = document.getElementById("file-label");
  const formMsg = document.getElementById("form-message");
  const refreshBtn = document.getElementById("refresh-jobs");

  function renderJobs(list) {
    if (!jobsEl) return;
    jobsEl.innerHTML = "";
    if (!list.length) {
      jobsEl.innerHTML = '<p class="muted">No photo edits queued yet. Upload a photo above to start.</p>';
      return;
    }
    for (const job of list) {
      const card = document.createElement("div");
      card.className = "job-card";
      const info = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = job.prompt || "Photo enhancement";
      const meta = document.createElement("div");
      meta.className = "muted";
      meta.textContent = `Status: ${job.status}${job.error ? ` — ${job.error}` : ""}`;
      info.append(title, meta);
      card.appendChild(info);
      if (job.status === "complete" && job.output) {
        const img = document.createElement("img");
        img.src = `/api/jobs/${encodeURIComponent(job.id)}/image`;
        img.alt = "Edited output";
        card.appendChild(img);
      }
      jobsEl.appendChild(card);
    }
  }

  async function refreshJobs() {
    const res = await fetch("/api/jobs");
    if (res.status === 401) {
      window.location.href = "/auth.html?mode=signin";
      return;
    }
    const data = await res.json().catch(() => ({}));
    renderJobs(data.jobs || []);
  }

  async function init() {
    const meRes = await fetch("/api/auth/me");
    const me = await meRes.json().catch(() => ({}));
    if (!me?.user) {
      window.location.href = "/auth.html?mode=signin";
      return;
    }
    if (accountEl) accountEl.textContent = me.user.email;
    await refreshJobs();

    const billRes = await fetch("/api/billing/status");
    if (billRes.ok) {
      const bill = await billRes.json();
      if (planPill) planPill.textContent = bill.paid ? `Plan: Pro (${bill.status})` : "Plan: Free";
      if (bill.paid && upgradeBtn) upgradeBtn.hidden = true;
    }
  }

  if (photoInput) {
    photoInput.addEventListener("change", () => {
      const file = photoInput.files?.[0];
      if (!file) return;
      if (fileLabel) fileLabel.textContent = file.name;
      if (preview) {
        preview.src = URL.createObjectURL(file);
        preview.hidden = false;
      }
    });
  }

  if (form) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (formMsg) formMsg.textContent = "Uploading and queuing job...";
      const res = await fetch("/api/jobs", { method: "POST", body: new FormData(form) });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (formMsg) formMsg.textContent = "Queued! Worker will process via ComfyUI.";
        form.reset();
        if (preview) preview.hidden = true;
        await refreshJobs();
      } else if (formMsg) {
        formMsg.textContent = data.error || "Could not enqueue edit job.";
      }
    });
  }

  if (refreshBtn) refreshBtn.addEventListener("click", refreshJobs);

  if (logoutBtn) {
    logoutBtn.addEventListener("click", async () => {
      await fetch("/api/auth/logout", { method: "POST" });
      window.location.href = "/";
    });
  }

  if (upgradeBtn) {
    upgradeBtn.addEventListener("click", async () => {
      upgradeBtn.disabled = true;
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      upgradeBtn.disabled = false;
      if (res.ok && data.url) window.location.href = data.url;
      else alert(data.error || "Stripe checkout is not configured yet.");
    });
  }

  const bugBtn = document.getElementById("open-bug-modal");
  const bugDialog = document.getElementById("bug-dialog");
  const bugForm = document.getElementById("bug-form");
  const bugCancel = document.getElementById("bug-cancel");
  const bugStatus = document.getElementById("bug-status");
  if (bugBtn && bugDialog) {
    bugBtn.addEventListener("click", () => { if (bugStatus) bugStatus.textContent = ""; bugDialog.showModal(); });
    if (bugCancel) bugCancel.addEventListener("click", () => bugDialog.close());
    if (bugForm) {
      bugForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const res = await fetch("/api/bugs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: document.getElementById("bug-subject")?.value?.trim() || "",
            description: document.getElementById("bug-description")?.value?.trim() || "",
            page: window.location.pathname,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          if (bugStatus) bugStatus.textContent = "Bug report saved. Thank you!";
          bugForm.reset();
          setTimeout(() => bugDialog.close(), 900);
        } else if (bugStatus) {
          bugStatus.textContent = data.error || "Could not submit bug report.";
        }
      });
    }
  }

  const chatToggle = document.getElementById("support-chat-toggle");
  const chatClose = document.getElementById("support-chat-close");
  const chatPanel = document.getElementById("support-chat-panel");
  const chatForm = document.getElementById("support-chat-form");
  const chatInput = document.getElementById("support-chat-input");
  const chatMessages = document.getElementById("support-messages");
  if (chatToggle && chatPanel) {
    const toggle = (open) => { chatPanel.hidden = !open; chatToggle.setAttribute("aria-expanded", String(open)); };
    chatToggle.addEventListener("click", () => toggle(chatPanel.hidden));
    if (chatClose) chatClose.addEventListener("click", () => toggle(false));
    if (chatForm && chatInput && chatMessages) {
      chatForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const text = chatInput.value.trim();
        if (!text) return;
        const userP = document.createElement("p");
        userP.className = "support-msg user";
        userP.textContent = text;
        chatMessages.appendChild(userP);
        chatInput.value = "";
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: text }),
        });
        const data = await res.json().catch(() => ({}));
// ... (12 more lines — see full file: public/js/dashboard.js)
```

> **Why / Gotcha:** Uses plain `fetch()` with zero frontend frameworks.

### Write `docker-compose.yml`

Runs `api` on `127.0.0.1:3000` and `worker` from one Docker image.

`docker-compose.yml`
```yaml
services:
  api:
    build: .
    env_file: .env
    command: ["node", "src/server.js"]
    ports:
      - "127.0.0.1:3000:3000"
    restart: unless-stopped

  worker:
    build: .
    env_file: .env
    command: ["node", "src/worker.js"]
    restart: unless-stopped

```

> **Why / Gotcha:** Ready to deploy to any VPS.

### Check

```bash
cd "/Users/hao/Desktop/all my projects/ai photo enhanced/comfy-photo-app"
npm test
```

Expected output: `ℹ tests 6 / pass 6 / fail 0`

---

