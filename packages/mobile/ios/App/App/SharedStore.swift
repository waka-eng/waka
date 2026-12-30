import Foundation

/// WHAT ANOTHER APP SHARED TO WAKA, UNTIL THE APP IS OPENED. Compiled into both the
/// app and its share extension: the extension puts down, the app takes. It lies in
/// the folder the two share, in the shape Android keeps (`SharedInPlugin.java`).
///
/// UNDER SOMEBODY, OR NOT AT ALL. An iPhone does not open WAKA by itself, so a share
/// may wait for days, and while its person is signed in it does, with no limit. The
/// app writes down whose it is (`belongTo`); with nobody signed in the extension keeps
/// nothing and says so. Signing out empties it, and so does WAKA when it opens and
/// learns that nobody is signed in any more (`nobody`), as on Android.
struct SharedStore {
    static let mostPictures = 6
    static let largestPicture = 25 * 1024 * 1024
    static let mostWaiting = 20
    /// All that may wait together. Past it the newest is refused in words; none is pushed out.
    static let mostBytes = 300 * 1024 * 1024

    struct Picture: Codable { var file: String; var name: String; var type: String }
    struct Share: Codable {
        var at: Double
        var account: String
        var title = "", text = "", url = "", left = "", missed = ""
        var pictures: [Picture] = []
    }
    enum Refused: Error { case nobody, full }

    let root: URL
    private var files: FileManager { .default }
    private var owner: URL { root.appendingPathComponent("owner") }
    private var waiting: URL { root.appendingPathComponent("waiting", isDirectory: true) }

    /// Nil when this build was not given the shared folder (`WakaShareGroup`).
    init?() {
        guard let group = Bundle.main.object(forInfoDictionaryKey: "WakaShareGroup") as? String,
              let folder = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) else { return nil }
        root = folder.appendingPathComponent("waka-shared", isDirectory: true)
    }

    func account() -> String? {
        guard let said = try? String(contentsOf: owner, encoding: .utf8), !said.isEmpty else { return nil }
        return said
    }
    /// Somebody else's share does not wait for this one.
    func belong(to account: String) throws {
        if self.account() == account { return }
        try? files.removeItem(at: waiting)
        try makeFolder(root)
        try Data(account.utf8).write(to: owner, options: [.atomic, .completeFileProtection])
    }
    /// The session ended by itself. What was shared before goes, pictures and words: the
    /// next one here may be somebody else. True when something went, and the page then
    /// says to share it once more.
    func nobody() -> Bool {
        let any = !shares().isEmpty
        try? files.removeItem(at: owner)
        try? files.removeItem(at: waiting)
        return any
    }
    func forget() { try? files.removeItem(at: root) }

    /// A place for one share's pictures; nothing waits until `keep`.
    func begin() throws -> (id: String, folder: URL) {
        guard account() != nil else { throw Refused.nobody }
        /* An extension the phone closed halfway left its pictures here. */
        let folders = (try? files.contentsOfDirectory(at: waiting, includingPropertiesForKeys: [.contentModificationDateKey])) ?? []
        for one in folders where one.pathExtension == "part" {
            let at = (try? one.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate ?? .distantPast
            if at < Date(timeIntervalSinceNow: -3600) { drop(folder: one) }
        }
        guard shares().count < Self.mostWaiting else { throw Refused.full }
        let id = UUID().uuidString.lowercased()
        let folder = waiting.appendingPathComponent("\(id).part", isDirectory: true)
        try makeFolder(folder)
        return (id, folder)
    }
    /// What is still free of `mostBytes`, with what other sheets are copying now.
    func room() -> Int {
        guard let all = files.enumerator(at: waiting, includingPropertiesForKeys: [.fileSizeKey]) else { return Self.mostBytes }
        var taken = 0
        for case let one as URL in all { taken += (try? one.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0 }
        return Self.mostBytes - taken
    }
    func keep(_ share: Share, id: String, folder: URL) throws {
        /* They may have signed out while it was copied. */
        guard account() == share.account else { throw Refused.nobody }
        try JSONEncoder().encode(share).write(to: folder.appendingPathComponent("share.json"), options: .completeFileProtection)
        try files.moveItem(at: folder, to: waiting.appendingPathComponent(id, isDirectory: true))
    }
    func drop(folder: URL) { try? files.removeItem(at: folder) }

    /// The first first.
    func shares() -> [(id: String, folder: URL, share: Share)] {
        let folders = (try? files.contentsOfDirectory(at: waiting, includingPropertiesForKeys: nil)) ?? []
        return folders.filter { $0.pathExtension != "part" }.compactMap { folder in
            guard let data = try? Data(contentsOf: folder.appendingPathComponent("share.json")),
                  let share = try? JSONDecoder().decode(Share.self, from: data) else { return nil }
            return (folder.lastPathComponent, folder, share)
        }.sorted { $0.share.at < $1.share.at }
    }
    func done(_ id: String) { try? files.removeItem(at: waiting.appendingPathComponent(id, isDirectory: true)) }

    private func makeFolder(_ folder: URL) throws {
        try files.createDirectory(at: folder, withIntermediateDirectories: true, attributes: [.protectionKey: FileProtectionType.complete])
        var top = root, stays = URLResourceValues()
        stays.isExcludedFromBackup = true
        try top.setResourceValues(stays)
    }
}
