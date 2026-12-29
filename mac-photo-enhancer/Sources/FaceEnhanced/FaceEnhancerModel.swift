import AppKit
import AVFoundation
import Combine
import Foundation
import UniformTypeIdentifiers

@MainActor
final class FaceEnhancerModel: ObservableObject {
    // Multi-photo Face Identity Profile (10-15 good photos)
    @Published var references: [ReferenceFacePhoto] = []

    // Target Photo OR Video
    @Published var inputURL: URL?
    @Published var inputIsVideo = false
    @Published var videoDuration: Double = 0
    @Published var videoTimestamp: Double = 0
    @Published var targetPose = TargetPoseInfo(yawDegrees: 0, pitchDegrees: 0, rollDegrees: 0, detected: false)

    @Published var inputImage: NSImage?
    @Published var resultImage: NSImage?
    @Published var resultData: Data?
    @Published var exportedVideoURL: URL?
    @Published var showingResult = false
    @Published var isProcessing = false
    @Published var isConnected = false
    @Published var progress = 0.0
    @Published var statusMessage = "Add 10–15 good reference photos, then pick a bad photo or video."
    @Published var errorMessage: String?

    // Engine Selection (Hybrid Mac + Cloud)
    @Published var selectedEngineRaw = UserDefaults.standard.string(forKey: "selectedEngine") ?? FaceEngine.gemini.rawValue {
        didSet { UserDefaults.standard.set(selectedEngineRaw, forKey: "selectedEngine") }
    }
    var selectedEngine: FaceEngine {
        get { FaceEngine(rawValue: selectedEngineRaw) ?? .gemini }
        set { selectedEngineRaw = newValue.rawValue }
    }

    // Cloud API Settings (Gemini Nano Banana 2.1 / Pro, OpenAI GPT Image 2, ByteDance Seedream)
    // Persisted automatically in ~/Library/Application Support/FaceEnhanced/keys.json (chmod 600)
    @Published var geminiApiKey = "" {
        didSet { persistKeys() }
    }
    @Published var geminiModel = UserDefaults.standard.string(forKey: "geminiModel") ?? "gemini-nano-banana-2.1" {
        didSet { UserDefaults.standard.set(geminiModel, forKey: "geminiModel") }
    }
    @Published var openaiApiKey = "" {
        didSet { persistKeys() }
    }
    @Published var openaiModel = UserDefaults.standard.string(forKey: "openaiModel") ?? "gpt-image-2" {
        didSet { UserDefaults.standard.set(openaiModel, forKey: "openaiModel") }
    }
    @Published var bytedanceApiKey = "" {
        didSet { persistKeys() }
    }

    private var isHydratingKeys = true

    init() {
        let saved = KeyStore.load()
        let env = ProcessInfo.processInfo.environment
        geminiApiKey = !saved.geminiApiKey.isEmpty ? saved.geminiApiKey : (UserDefaults.standard.string(forKey: "geminiApiKey") ?? env["GEMINI_API_KEY"] ?? "")
        openaiApiKey = !saved.openaiApiKey.isEmpty ? saved.openaiApiKey : (UserDefaults.standard.string(forKey: "openaiApiKey") ?? env["OPENAI_API_KEY"] ?? "")
        bytedanceApiKey = !saved.bytedanceApiKey.isEmpty ? saved.bytedanceApiKey : (UserDefaults.standard.string(forKey: "bytedanceApiKey") ?? env["ARK_API_KEY"] ?? "")
        isHydratingKeys = false
        persistKeys()
    }

    private func persistKeys() {
        guard !isHydratingKeys else { return }
        KeyStore.save(StoredAPIKeys(
            geminiApiKey: geminiApiKey,
            openaiApiKey: openaiApiKey,
            bytedanceApiKey: bytedanceApiKey
        ))
    }
    @Published var bytedanceEndpoint = UserDefaults.standard.string(forKey: "bytedanceEndpoint") ?? "https://ark.ap-southeast.bytepluses.com/api/v3/images/generations" {
        didSet { UserDefaults.standard.set(bytedanceEndpoint, forKey: "bytedanceEndpoint") }
    }
    @Published var bytedanceModel = UserDefaults.standard.string(forKey: "bytedanceModel") ?? "seedream-4-0" {
        didSet { UserDefaults.standard.set(bytedanceModel, forKey: "bytedanceModel") }
    }
    @Published var maxMatchedReferences: Int = UserDefaults.standard.object(forKey: "maxMatchedReferences") as? Int ?? 10 {
        didSet { UserDefaults.standard.set(maxMatchedReferences, forKey: "maxMatchedReferences") }
    }

    // Local ComfyUI Settings
    @Published var comfyURL = UserDefaults.standard.string(forKey: "comfyURL") ?? "http://127.0.0.1:8188" {
        didSet { UserDefaults.standard.set(comfyURL, forKey: "comfyURL") }
    }
    @Published var workflowPath = UserDefaults.standard.string(forKey: "workflowPath") ?? "" {
        didSet { UserDefaults.standard.set(workflowPath, forKey: "workflowPath") }
    }
    @Published var imageNodeID = UserDefaults.standard.string(forKey: "imageNodeID") ?? "8" {
        didSet { UserDefaults.standard.set(imageNodeID, forKey: "imageNodeID") }
    }
    @Published var promptNodeID = UserDefaults.standard.string(forKey: "promptNodeID") ?? "5" {
        didSet { UserDefaults.standard.set(promptNodeID, forKey: "promptNodeID") }
    }
    @Published var denoiseNodeID = UserDefaults.standard.string(forKey: "denoiseNodeID") ?? "10" {
        didSet { UserDefaults.standard.set(denoiseNodeID, forKey: "denoiseNodeID") }
    }
    @Published var outputNodeID = UserDefaults.standard.string(forKey: "outputNodeID") ?? "12" {
        didSet { UserDefaults.standard.set(outputNodeID, forKey: "outputNodeID") }
    }
    @Published var denoise = UserDefaults.standard.object(forKey: "denoise") as? Double ?? 0.28 {
        didSet { UserDefaults.standard.set(denoise, forKey: "denoise") }
    }
    @Published var triggerToken = UserDefaults.standard.string(forKey: "triggerToken") ?? "" {
        didSet { UserDefaults.standard.set(triggerToken, forKey: "triggerToken") }
    }
    @Published var prompt = "Keep exact expression, angle, lighting, hair, and background from the target; fit my authentic face naturally."

    var selectedFileName: String? { inputURL?.lastPathComponent }
    var displayedImage: NSImage? { showingResult ? resultImage : inputImage }

    var angleCoverageSummary: String {
        guard !references.isEmpty else { return "No reference photos loaded yet." }
        let left = references.filter { $0.angleBucket == "Left angle" }.count
        let front = references.filter { $0.angleBucket == "Front" }.count
        let right = references.filter { $0.angleBucket == "Right angle" }.count
        return "\(references.count) photos analyzed on Mac · Left: \(left) · Front: \(front) · Right: \(right)"
    }

    var engineReady: Bool {
        switch selectedEngine {
        case .gemini: return !geminiApiKey.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        case .openai: return !openaiApiKey.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        case .bytedance: return !bytedanceApiKey.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        case .comfyui: return isConnected
        }
    }

    func chooseReferencePhotos() {
        let panel = NSOpenPanel()
        panel.title = "Choose 10–15 good photos of your face (different angles & lighting)"
        panel.allowedContentTypes = [.image]
        panel.allowsMultipleSelection = true
        panel.canChooseDirectories = false
        guard panel.runModal() == .OK, !panel.urls.isEmpty else { return }

        statusMessage = "Analyzing \(panel.urls.count) reference photos on Mac (3D head pose & quality)…"
        var analyzed: [ReferenceFacePhoto] = []
        for url in panel.urls.prefix(20) {
            if let ref = FaceProfileAnalyzer.analyzeReference(url: url) {
                analyzed.append(ref)
            }
        }
        references = analyzed
        statusMessage = "Built face profile from \(analyzed.count) photos on Mac. Ready to fit onto a target photo or video."
    }

    func clearReferences() {
        references = []
        statusMessage = "Reference photos cleared."
    }

    func choosePhoto() {
        let panel = NSOpenPanel()
        panel.title = "Choose a target photo to fix"
        panel.allowedContentTypes = [.image]
        panel.allowsMultipleSelection = false
        panel.canChooseDirectories = false
        guard panel.runModal() == .OK, let url = panel.url,
              let image = NSImage(contentsOf: url) else { return }
        inputURL = url
        inputIsVideo = false
        videoDuration = 0
        videoTimestamp = 0
        inputImage = image
        resultImage = nil
        resultData = nil
        exportedVideoURL = nil
        showingResult = false
        targetPose = FaceProfileAnalyzer.analyzeTarget(image: image)
        statusMessage = targetPose.detected
            ? String(format: "Target photo ready (detected head yaw %.0f°, pitch %.0f°).", targetPose.yawDegrees, targetPose.pitchDegrees)
            : "Target photo ready."
    }

    func chooseVideo() {
        let panel = NSOpenPanel()
        panel.title = "Choose a target video (.mp4 or .mov) to test face fitting"
        panel.allowedContentTypes = [.movie, .mpeg4Movie, .quickTimeMovie]
        panel.allowsMultipleSelection = false
        panel.canChooseDirectories = false
        guard panel.runModal() == .OK, let url = panel.url else { return }
        inputURL = url
        inputIsVideo = true
        videoTimestamp = 0
        resultImage = nil
        resultData = nil
        exportedVideoURL = nil
        showingResult = false
        statusMessage = "Extracting video frame locally on Mac…"
        Task { await loadVideoFrame(at: 0) }
    }

    func loadVideoFrame(at seconds: Double) async {
        guard inputIsVideo, let url = inputURL else { return }
        videoTimestamp = seconds
        if let extracted = await FaceProfileAnalyzer.extractVideoFrame(from: url, atSeconds: seconds) {
            inputImage = extracted.image
            videoDuration = extracted.duration
            resultImage = nil
            resultData = nil
            showingResult = false
            targetPose = FaceProfileAnalyzer.analyzeTarget(image: extracted.image)
            statusMessage = String(format: "Video frame at %.2fs ready (yaw %.0f°).", seconds, targetPose.yawDegrees)
        }
    }

    func chooseWorkflow() {
        let panel = NSOpenPanel()
        panel.title = "Choose a ComfyUI API workflow"
        panel.allowedContentTypes = [.json]
        panel.allowsMultipleSelection = false
        panel.canChooseDirectories = false
        if panel.runModal() == .OK, let url = panel.url {
            workflowPath = url.path
        }
    }

    func checkConnection() async {
        switch selectedEngine {
        case .gemini:
            isConnected = !geminiApiKey.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            statusMessage = isConnected ? "Gemini Cloud API key configured." : "Add your Gemini API key in Settings."
        case .openai:
            isConnected = !openaiApiKey.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            statusMessage = isConnected ? "OpenAI Cloud API key configured." : "Add your OpenAI API key in Settings."
        case .bytedance:
            isConnected = !bytedanceApiKey.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            statusMessage = isConnected ? "ByteDance Seedream API key configured." : "Add your ByteDance Ark API key in Settings."
        case .comfyui:
            do {
                try await ComfyUIClient(baseURL: comfyURL).checkConnection()
                isConnected = true
                statusMessage = "Local ComfyUI is ready."
            } catch {
                isConnected = false
                statusMessage = error.localizedDescription
            }
        }
    }

    func enhance() async {
        guard let targetImage = inputImage else { return }
        isProcessing = true
        progress = 0.1
        statusMessage = "Matching best angles from your \(references.count) reference photos…"
        defer { isProcessing = false }

        do {
            let outputData = try await runSingleFrameEnhance(targetImage: targetImage)
            guard let image = NSImage(data: outputData) else { throw ComfyUIError.invalidImage }
            resultData = outputData
            resultImage = image
            showingResult = true
            isConnected = true
            progress = 1.0
            statusMessage = "Finished! Toggle Original / Enhanced to compare."
        } catch {
            statusMessage = "The edit could not be completed."
            errorMessage = error.localizedDescription
        }
    }

    /// Processes a short preview clip (up to 3 seconds at 2 fps = 6 frames) from the loaded video
    /// so you can evaluate real video face fitting without burning huge API credits.
    func enhanceVideoPreviewClip() async {
        guard inputIsVideo, let url = inputURL, videoDuration > 0 else { return }
        isProcessing = true
        progress = 0.05
        exportedVideoURL = nil
        defer { isProcessing = false }

        let clipDuration = min(3.0, videoDuration)
        let fps: Int32 = 2
        let frameCount = max(2, Int(ceil(clipDuration * Double(fps))))
        var enhancedFrames: [NSImage] = []

        do {
            for idx in 0..<frameCount {
                let ts = min(videoDuration - 0.05, Double(idx) / Double(fps))
                progress = Double(idx) / Double(frameCount)
                statusMessage = "Enhancing video frame \(idx + 1) of \(frameCount) (\(String(format: "%.1fs", ts)))…"
                guard let extracted = await FaceProfileAnalyzer.extractVideoFrame(from: url, atSeconds: ts) else { continue }
                let outData = try await runSingleFrameEnhance(targetImage: extracted.image)
                if let outImg = NSImage(data: outData) {
                    enhancedFrames.append(outImg)
                    resultData = outData
                    resultImage = outImg
                    showingResult = true
                }
            }

            let outURL = FileManager.default.temporaryDirectory
                .appendingPathComponent("FaceEnhanced-Preview-\(Int(Date().timeIntervalSince1970)).mp4")
            statusMessage = "Encoding enhanced preview clip locally on Mac…"
            try await FaceProfileAnalyzer.writeMP4(frames: enhancedFrames, fps: fps, outputURL: outURL)
            exportedVideoURL = outURL
            progress = 1.0
            statusMessage = "Preview clip ready (\(enhancedFrames.count) frames). Click Save Video Clip to export."
        } catch {
            statusMessage = "Video preview clip could not be completed."
            errorMessage = error.localizedDescription
        }
    }

    private func runSingleFrameEnhance(targetImage: NSImage) async throws -> Data {
        let pose = FaceProfileAnalyzer.analyzeTarget(image: targetImage)
        let matched = FaceProfileAnalyzer.selectBestReferences(
            from: references,
            matching: pose,
            limit: max(1, min(14, maxMatchedReferences))
        )

        switch selectedEngine {
        case .gemini, .openai, .bytedance:
            guard !matched.isEmpty else {
                throw CloudFaceError.apiError("Add 10–15 good reference photos first so the model knows your real face.")
            }
            guard let targetJPEG = FaceProfileAnalyzer.jpegData(from: targetImage, maxDimension: 1280) else {
                throw ComfyUIError.invalidImage
            }
            let refJPEGs: [Data] = matched.compactMap { ref in
                guard let img = NSImage(contentsOf: ref.url) else { return nil }
                return FaceProfileAnalyzer.jpegData(from: img, maxDimension: 960)
            }
            let editPrompt = CloudFaceClient.buildIdentityFittingPrompt(
                userGuidance: prompt,
                targetPose: pose,
                referenceCount: refJPEGs.count
            )
            progress = 0.45
            statusMessage = "Fitting your face via \(selectedEngine.label) using \(refJPEGs.count) angle-matched references…"
            if selectedEngine == .gemini {
                return try await CloudFaceClient.enhanceWithGemini(
                    apiKey: geminiApiKey,
                    modelName: geminiModel,
                    targetJPEG: targetJPEG,
                    referenceJPEGs: refJPEGs,
                    prompt: editPrompt
                )
            } else if selectedEngine == .openai {
                return try await CloudFaceClient.enhanceWithOpenAI(
                    apiKey: openaiApiKey,
                    modelName: openaiModel,
                    targetJPEG: targetJPEG,
                    referenceJPEGs: refJPEGs,
                    prompt: editPrompt
                )
            } else {
                return try await CloudFaceClient.enhanceWithByteDance(
                    apiKey: bytedanceApiKey,
                    endpointURL: bytedanceEndpoint,
                    modelName: bytedanceModel,
                    targetJPEG: targetJPEG,
                    referenceJPEGs: refJPEGs,
                    prompt: editPrompt
                )
            }

        case .comfyui:
            guard let targetJPEG = FaceProfileAnalyzer.jpegData(from: targetImage, maxDimension: 1536) else {
                throw ComfyUIError.invalidImage
            }
            let token = triggerToken.trimmingCharacters(in: .whitespacesAndNewlines)
            let editPrompt = [token, prompt.trimmingCharacters(in: .whitespacesAndNewlines)]
                .filter { !$0.isEmpty }.joined(separator: ", ")
            let options = ComfyUIClient.Options(
                workflowPath: workflowPath,
                imageNodeID: imageNodeID,
                promptNodeID: promptNodeID,
                denoiseNodeID: denoiseNodeID,
                outputNodeID: outputNodeID,
                prompt: editPrompt,
                denoise: denoise
            )
            return try await ComfyUIClient(baseURL: comfyURL).enhance(
                imageData: targetJPEG,
                filename: inputURL?.lastPathComponent ?? "frame.jpg",
                options: options,
                onProgress: { [weak self] p, msg in
                    Task { @MainActor in
                        self?.progress = p
                        self?.statusMessage = msg
                    }
                }
            )
        }
    }

    func saveResult() {
        guard let resultData else { return }
        let panel = NSSavePanel()
        panel.title = "Save enhanced portrait"
        panel.nameFieldStringValue = "enhanced-portrait.png"
        panel.allowedContentTypes = [.png]
        panel.canCreateDirectories = true
        guard panel.runModal() == .OK, let url = panel.url else { return }
        do {
            try resultData.write(to: url, options: .atomic)
            statusMessage = "Saved to \(url.lastPathComponent)."
        } catch {
            errorMessage = "Could not save the image: \(error.localizedDescription)"
        }
    }

    func saveExportedVideo() {
        guard let exportedVideoURL else { return }
        let panel = NSSavePanel()
        panel.title = "Save enhanced video preview clip"
        panel.nameFieldStringValue = "enhanced-preview.mp4"
        panel.allowedContentTypes = [.mpeg4Movie]
        panel.canCreateDirectories = true
        guard panel.runModal() == .OK, let url = panel.url else { return }
        do {
            if FileManager.default.fileExists(atPath: url.path) {
                try FileManager.default.removeItem(at: url)
            }
            try FileManager.default.copyItem(at: exportedVideoURL, to: url)
            statusMessage = "Saved video clip to \(url.lastPathComponent)."
        } catch {
            errorMessage = "Could not save video clip: \(error.localizedDescription)"
        }
    }
}
