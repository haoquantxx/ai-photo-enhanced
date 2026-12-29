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
