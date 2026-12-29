import SwiftUI

@main
@MainActor
struct FaceEnhancedApp: App {
    var body: some Scene {
        WindowGroup("Face Enhanced") {
            FaceEnhancedWindow()
                .frame(minWidth: 980, minHeight: 680)
        }
        .windowResizability(.contentSize)
    }
}

@MainActor
private struct FaceEnhancedWindow: View {
    @StateObject private var model = FaceEnhancerModel()
    @State private var showingSettings = false

    var body: some View {
        HStack(spacing: 0) {
            previewPanel
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            Divider()
            controlsPanel
                .frame(width: 390)
        }
        .background(.background)
        .sheet(isPresented: $showingSettings) {
            ConnectionSettingsView(model: model)
        }
        .alert("Couldn’t complete face fit", isPresented: Binding(
            get: { model.errorMessage != nil },
            set: { if !$0 { model.errorMessage = nil } }
        )) {
            Button("OK", role: .cancel) { model.errorMessage = nil }
        } message: {
            Text(model.errorMessage ?? "Check your API key or ComfyUI settings and try again.")
        }
    }

    private var previewPanel: some View {
        VStack(spacing: 0) {
            HStack(spacing: 10) {
                Image(systemName: "face.smiling.inverse")
                    .font(.title2)
                    .foregroundStyle(Color.accentColor)
                Text("Face Enhanced")
                    .font(.title2.weight(.semibold))
                Spacer()
                connectionBadge
                Button {
                    showingSettings = true
                } label: {
                    Label("API & Engine", systemImage: "slider.horizontal.3")
                        .font(.caption.weight(.medium))
                }
                .buttonStyle(.bordered)
                .help("Configure Gemini, OpenAI, or local ComfyUI")
            }
            .padding(16)

            ZStack {
                RoundedRectangle(cornerRadius: 14)
                    .fill(Color(nsColor: .controlBackgroundColor).opacity(0.72))
                if let shownImage = model.displayedImage {
                    Image(nsImage: shownImage)
                        .resizable()
                        .scaledToFit()
                        .padding(18)
                        .accessibilityLabel(model.showingResult ? "Enhanced preview" : "Original preview")
                } else {
                    ContentUnavailableView(
                        "Add 10–15 good photos, then choose a bad photo or video",
                        systemImage: "person.crop.rectangle.stack",
                        description: Text("Your Mac locally analyzes 3D head angles across your good photos, then fits your authentic face naturally via Gemini, OpenAI, or ComfyUI.")
                    )
                }
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 12)

            if model.inputIsVideo && model.videoDuration > 0 {
                VStack(spacing: 6) {
                    HStack {
                        Text("Video frame scrubber")
                            .font(.caption.weight(.medium))
                        Spacer()
                        Text(String(format: "%.2fs / %.2fs", model.videoTimestamp, model.videoDuration))
                            .font(.caption.monospacedDigit())
                            .foregroundStyle(.secondary)
                    }
                    Slider(
                        value: Binding(
                            get: { model.videoTimestamp },
                            set: { newVal in Task { await model.loadVideoFrame(at: newVal) } }
                        ),
                        in: 0...max(0.1, model.videoDuration - 0.05)
                    )
                    .disabled(model.isProcessing)
                }
                .padding(.horizontal, 18)
                .padding(.bottom, 10)
            }

            HStack {
                if model.resultImage != nil {
                    Picker("Preview", selection: $model.showingResult) {
                        Text("Original").tag(false)
                        Text("Enhanced").tag(true)
                    }
                    .pickerStyle(.segmented)
                    .frame(width: 210)
                } else {
                    Text(model.selectedFileName ?? "No target photo or video selected")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
                Spacer()
                if model.exportedVideoURL != nil {
                    Button("Save Video Clip…") { model.saveExportedVideo() }
                }
                if model.resultData != nil {
                    Button("Save Enhanced Frame…") { model.saveResult() }
                }
            }
            .padding(.horizontal, 18)
            .padding(.bottom, 14)
        }
        .frame(minWidth: 500)
    }

    private var controlsPanel: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                // STEP 1: 10-15 Reference Photos
                VStack(alignment: .leading, spacing: 8) {
                    HStack {
                        Text("1. Your Face Profile (10–15 good photos)")
                            .font(.headline)
                        Spacer()
                    }
                    HStack(spacing: 8) {
                        Button("Choose good photos…") { model.chooseReferencePhotos() }
                            .buttonStyle(.borderedProminent)
                            .disabled(model.isProcessing)
                        if !model.references.isEmpty {
                            Button("Clear") { model.clearReferences() }
                                .buttonStyle(.bordered)
                                .disabled(model.isProcessing)
                        }
                    }
                    Text(model.angleCoverageSummary)
                        .font(.caption)
                        .foregroundStyle(.secondary)

                    if !model.references.isEmpty {
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 8) {
                                ForEach(model.references) { ref in
                                    VStack(spacing: 3) {
                                        Image(nsImage: ref.thumbnail)
                                            .resizable()
                                            .scaledToFill()
                                            .frame(width: 54, height: 54)
                                            .clipShape(RoundedRectangle(cornerRadius: 8))
                                        Text(ref.angleBucket)
                                            .font(.system(size: 9))
                                            .foregroundStyle(.secondary)
                                    }
                                }
                            }
                            .padding(.vertical, 2)
                        }
                    }
                }

                Divider()

                // STEP 2: Target Bad Photo or Video
                VStack(alignment: .leading, spacing: 8) {
                    Text("2. Bad Photo or Video to Fix")
                        .font(.headline)
                    HStack(spacing: 8) {
                        Button("Choose bad photo…") { model.choosePhoto() }
                            .buttonStyle(.bordered)
                            .disabled(model.isProcessing)
                        Button("Choose bad video…") { model.chooseVideo() }
                            .buttonStyle(.bordered)
                            .disabled(model.isProcessing)
                    }
                    if model.targetPose.detected {
                        Text(String(format: "Detected target angle: yaw %.0f°, pitch %.0f°, roll %.0f°", model.targetPose.yawDegrees, model.targetPose.pitchDegrees, model.targetPose.rollDegrees))
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                }

                Divider()

                // STEP 3: Engine & Guidance
                VStack(alignment: .leading, spacing: 8) {
                    HStack {
                        Text("3. Engine")
                            .font(.headline)
                        Spacer()
                        Button("API Keys…") { showingSettings = true }
                            .font(.caption)
                    }
                    Picker("Engine", selection: $model.selectedEngineRaw) {
                        ForEach(FaceEngine.allCases) { engine in
                            Text(engine.label).tag(engine.rawValue)
                        }
                    }
                    .labelsHidden()
                    .disabled(model.isProcessing)

                    Text("Fitting instructions")
                        .font(.subheadline.weight(.medium))
                    TextEditor(text: $model.prompt)
                        .font(.system(size: 12))
                        .scrollContentBackground(.hidden)
                        .padding(6)
                        .frame(minHeight: 74, maxHeight: 110)
                        .background(.quaternary.opacity(0.45), in: RoundedRectangle(cornerRadius: 8))
                        .disabled(model.isProcessing)
                }

                if model.isProcessing {
                    VStack(alignment: .leading, spacing: 6) {
                        ProgressView(value: model.progress)
                        Text(model.statusMessage)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                } else if !model.statusMessage.isEmpty {
                    Label(model.statusMessage, systemImage: model.engineReady ? "checkmark.circle.fill" : "info.circle")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                }

                Button {
                    Task { await model.enhance() }
                } label: {
                    Label(model.inputIsVideo ? "Fit face on current video frame" : "Fit face onto photo", systemImage: "sparkles")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
                .disabled(model.inputImage == nil || model.isProcessing)
                .keyboardShortcut(.return, modifiers: [.command])

                if model.inputIsVideo {
                    Button {
                        Task { await model.enhanceVideoPreviewClip() }
                    } label: {
                        Label("Render 3s Video Preview Clip (MP4)", systemImage: "film")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.bordered)
                    .disabled(model.inputImage == nil || model.isProcessing)
                }
            }
            .padding(20)
        }
    }

    private var connectionBadge: some View {
        HStack(spacing: 6) {
            Circle()
                .fill(model.engineReady ? Color.green : Color.orange)
                .frame(width: 7, height: 7)
            Text(model.engineReady ? "\(model.selectedEngine.rawValue.uppercased()) ready" : "Set API key")
                .font(.caption2.weight(.medium))
                .foregroundStyle(.secondary)
        }
        .padding(.horizontal, 9)
        .padding(.vertical, 6)
        .background(.quaternary, in: Capsule())
    }
}
