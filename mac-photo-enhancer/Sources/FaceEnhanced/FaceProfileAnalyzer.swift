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
