import Foundation

enum ComfyUIError: LocalizedError {
    case invalidURL
    case server(String)
    case badResponse
    case invalidWorkflow(String)
    case invalidImage
    case processing(String)
    case timeout

    var errorDescription: String? {
        switch self {
        case .invalidURL: return "Enter a valid ComfyUI address, such as http://127.0.0.1:8188."
        case .server(let detail): return detail
        case .badResponse: return "ComfyUI returned a response the app could not read."
        case .invalidWorkflow(let detail): return detail
        case .invalidImage: return "ComfyUI finished, but the result was not a readable image."
        case .processing(let detail): return detail
        case .timeout: return "ComfyUI did not finish within 30 minutes."
        }
    }
    
    var errorMessage: String? { errorDescription }
}

struct ComfyUIClient {
    struct Options {
        var workflowPath: String
        var imageNodeID: String
        var promptNodeID: String
        var denoiseNodeID: String
        var outputNodeID: String
        var prompt: String
        var denoise: Double
    }

    var baseURL: String
    private let session = URLSession.shared

    func checkConnection() async throws {
        let url = try endpoint("/system_stats")
        var request = URLRequest(url: url)
        request.timeoutInterval = 8
        let (_, response) = try await session.data(for: request)
        try validate(response)
    }

    func enhance(
        imageData: Data,
        filename: String,
        options: Options,
        onProgress: @escaping @Sendable (Double, String) -> Void
    ) async throws -> Data {
        var workflow = try loadWorkflow(path: options.workflowPath)
        let clientID = UUID().uuidString
        let socketURL = try websocketEndpoint("/ws", query: [URLQueryItem(name: "clientId", value: clientID)])
        let socket = session.webSocketTask(with: socketURL)
        socket.resume()
        defer { socket.cancel(with: .normalClosure, reason: nil) }
        let timeoutTask = Task {
            try? await Task.sleep(for: .seconds(30 * 60))
            socket.cancel(with: .goingAway, reason: nil)
        }
        defer { timeoutTask.cancel() }

        onProgress(0.12, "Uploading photo to ComfyUI…")
        let uploaded = try await upload(imageData, filename: filename)
        try patch(workflow: &workflow, uploadedName: uploaded, options: options)

        onProgress(0.2, "Queueing your face enhancement…")
        let submitURL = try endpoint("/prompt")
        var request = URLRequest(url: submitURL)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: ["prompt": workflow, "client_id": clientID])
        let (submitData, submitResponse) = try await session.data(for: request)
        try validate(submitResponse, data: submitData)
        guard let submit = try JSONSerialization.jsonObject(with: submitData) as? [String: Any],
              let promptID = submit["prompt_id"] as? String else { throw ComfyUIError.badResponse }

        let deadline = Date().addingTimeInterval(30 * 60)
        while Date() < deadline {
            try Task.checkCancellation()
            let message = try await socket.receive()
            let data: Data
            switch message {
            case .data(let value): data = value
            case .string(let value): data = Data(value.utf8)
            @unknown default: continue
            }
            guard let event = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let type = event["type"] as? String,
                  let payload = event["data"] as? [String: Any] else { continue }

            if type == "execution_error", payload["prompt_id"] as? String == promptID {
                let detail = payload["exception_message"] as? String ?? "ComfyUI reported an execution error."
                throw ComfyUIError.processing(detail)
            }
            if type == "executing", payload["prompt_id"] as? String == promptID {
                onProgress(0.55, "ComfyUI is processing your photo…")
            }
            if type == "executed",
               payload["prompt_id"] as? String == promptID,
               String(describing: payload["node"] ?? "") == options.outputNodeID,
               let output = payload["output"] as? [String: Any],
               let images = output["images"] as? [[String: Any]],
               let image = images.first {
                onProgress(0.9, "Loading your enhanced photo…")
                return try await download(image)
            }
        }
        throw ComfyUIError.timeout
    }

    private func loadWorkflow(path: String) throws -> [String: Any] {
        let data: Data
        if path.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            guard let url = Bundle.module.url(forResource: "face-enhance-api", withExtension: "json") else {
                throw ComfyUIError.invalidWorkflow("The bundled sample workflow is missing.")
            }
            data = try Data(contentsOf: url)
        } else {
            data = try Data(contentsOf: URL(fileURLWithPath: path))
        }
        guard let object = try JSONSerialization.jsonObject(with: data) as? [String: Any], !object.isEmpty else {
            throw ComfyUIError.invalidWorkflow("Workflow must be a non-empty ComfyUI API-format JSON object.")
        }
        return object
    }

    private func patch(workflow: inout [String: Any], uploadedName: String, options: Options) throws {
        guard var imageNode = workflow[options.imageNodeID] as? [String: Any],
              var imageInputs = imageNode["inputs"] as? [String: Any],
              var promptNode = workflow[options.promptNodeID] as? [String: Any],
              var promptInputs = promptNode["inputs"] as? [String: Any] else {
            throw ComfyUIError.invalidWorkflow("The selected image or prompt node ID was not found in the workflow.")
        }
        imageInputs["image"] = uploadedName
        promptInputs["text"] = options.prompt
        imageNode["inputs"] = imageInputs
        promptNode["inputs"] = promptInputs

        workflow[options.imageNodeID] = imageNode
        workflow[options.promptNodeID] = promptNode
        if var denoiseNode = workflow[options.denoiseNodeID] as? [String: Any],
           var denoiseInputs = denoiseNode["inputs"] as? [String: Any] {
            denoiseInputs["denoise"] = options.denoise
            denoiseNode["inputs"] = denoiseInputs
            workflow[options.denoiseNodeID] = denoiseNode
        }
    }

    private func upload(_ data: Data, filename: String) async throws -> String {
        let boundary = "Boundary-\(UUID().uuidString)"
        let safeName = filename.replacingOccurrences(of: "[\r\n\"]", with: "_", options: .regularExpression)
        var body = Data()
        body.appendUTF8("--\(boundary)\r\nContent-Disposition: form-data; name=\"image\"; filename=\"\(safeName)\"\r\nContent-Type: application/octet-stream\r\n\r\n")
        body.append(data)
        body.appendUTF8("\r\n--\(boundary)\r\nContent-Disposition: form-data; name=\"overwrite\"\r\n\r\ntrue\r\n--\(boundary)--\r\n")
        var request = URLRequest(url: try endpoint("/upload/image"))
        request.httpMethod = "POST"
        request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        request.httpBody = body
        let (responseData, response) = try await session.data(for: request)
        try validate(response, data: responseData)
        guard let result = try JSONSerialization.jsonObject(with: responseData) as? [String: Any],
              let name = result["name"] as? String else { throw ComfyUIError.badResponse }
        let subfolder = result["subfolder"] as? String ?? ""
        return [subfolder, name].filter { !$0.isEmpty }.joined(separator: "/")
    }

    private func download(_ image: [String: Any]) async throws -> Data {
        guard let filename = image["filename"] as? String else { throw ComfyUIError.badResponse }
        var components = URLComponents(url: try endpoint("/view"), resolvingAgainstBaseURL: false)!
        components.queryItems = [
            URLQueryItem(name: "filename", value: filename),
            URLQueryItem(name: "subfolder", value: image["subfolder"] as? String ?? ""),
            URLQueryItem(name: "type", value: image["type"] as? String ?? "output")
        ]
        let (data, response) = try await session.data(from: components.url!)
        try validate(response, data: data)
        return data
    }

    private func endpoint(_ path: String) throws -> URL {
        guard var components = URLComponents(string: baseURL.trimmingCharacters(in: .whitespacesAndNewlines)) else {
            throw ComfyUIError.invalidURL
        }
        components.path = components.path.trimmingCharacters(in: CharacterSet(charactersIn: "/")) + path
        guard let url = components.url, ["http", "https"].contains(url.scheme?.lowercased() ?? "") else {
            throw ComfyUIError.invalidURL
        }
        return url
    }

    private func websocketEndpoint(_ path: String, query: [URLQueryItem]) throws -> URL {
        var components = URLComponents(url: try endpoint(path), resolvingAgainstBaseURL: false)!
        components.scheme = components.scheme == "https" ? "wss" : "ws"
        components.queryItems = query
        guard let url = components.url else { throw ComfyUIError.invalidURL }
        return url
    }

    private func validate(_ response: URLResponse, data: Data? = nil) throws {
        guard let http = response as? HTTPURLResponse else { throw ComfyUIError.badResponse }
        guard (200..<300).contains(http.statusCode) else {
            let detail = data.flatMap { String(data: $0, encoding: .utf8) } ?? ""
            throw ComfyUIError.server("ComfyUI returned HTTP \(http.statusCode). \(detail.prefix(500))")
        }
    }
}

private extension Data {
    mutating func appendUTF8(_ string: String) { append(Data(string.utf8)) }
}
