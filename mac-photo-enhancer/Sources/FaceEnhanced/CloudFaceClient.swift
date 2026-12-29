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
