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
