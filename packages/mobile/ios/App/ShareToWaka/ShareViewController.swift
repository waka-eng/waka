import UIKit
import UniformTypeIdentifiers

/// WAKA IN THE IPHONE'S SHARE SHEET. It puts what was shared down on this phone and
/// says where it will be asked about: on WAKA's home, when WAKA is next opened. It
/// saves nothing and sends nothing. An extension may not open its app, so it does not
/// say that it did.
@objc(ShareViewController)
final class ShareViewController: UIViewController {
    private let said = UILabel()
    private let close = UIButton(type: .system)

    override func viewDidLoad() {
        super.viewDidLoad()
        /* The app's own ground and light, whatever the phone is set to. */
        overrideUserInterfaceStyle = .dark
        view.backgroundColor = UIColor(red: 0x06 / 255, green: 0x08 / 255, blue: 0x0d / 255, alpha: 1)
        said.numberOfLines = 0
        said.textAlignment = .center
        said.font = .preferredFont(forTextStyle: .title3)
        said.adjustsFontForContentSizeCategory = true
        said.textColor = UIColor(red: 0xe9 / 255, green: 0xe5 / 255, blue: 0xdb / 255, alpha: 1)
        close.setTitle(NSLocalizedString("close", comment: ""), for: .normal)
        close.titleLabel?.font = .preferredFont(forTextStyle: .headline)
        close.titleLabel?.adjustsFontForContentSizeCategory = true
        close.tintColor = said.textColor
        close.addTarget(self, action: #selector(finish), for: .touchUpInside)
        let stack = UIStackView(arrangedSubviews: [said, close])
        stack.axis = .vertical
        stack.spacing = 28
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerYAnchor.constraint(equalTo: view.safeAreaLayoutGuide.centerYAnchor),
            stack.leadingAnchor.constraint(equalTo: view.layoutMarginsGuide.leadingAnchor, constant: 12),
            stack.trailingAnchor.constraint(equalTo: view.layoutMarginsGuide.trailingAnchor, constant: -12),
            close.heightAnchor.constraint(greaterThanOrEqualToConstant: 44)
        ])
        let items = (extensionContext?.inputItems ?? []).compactMap { $0 as? NSExtensionItem }
        Task { @MainActor in
            let line = await Self.put(items)
            said.text = NSLocalizedString(line, comment: "")
            UIAccessibility.post(notification: .screenChanged, argument: said)
        }
    }
    @objc private func finish() { extensionContext?.completeRequest(returningItems: nil) }

    /// The line to say.
    private static func put(_ items: [NSExtensionItem]) async -> String {
        guard let store = SharedStore() else { return "missed" }
        let place: (id: String, folder: URL)
        do { place = try store.begin() } catch SharedStore.Refused.nobody { return "nobody" } catch SharedStore.Refused.full { return "full" } catch { return "missed" }
        var share = SharedStore.Share(at: Date().timeIntervalSince1970 * 1000, account: store.account() ?? "")
        var texts: [String] = []
        for item in items {
            for provider in item.attachments ?? [] {
                if let kind = provider.registeredTypeIdentifiers.first(where: { UTType($0)?.conforms(to: .image) == true }) {
                    if share.pictures.count == SharedStore.mostPictures { if share.left.isEmpty { share.left = "many" }; continue }
                    switch await picture(provider, kind: kind, room: store.room(), to: place.folder.appendingPathComponent(String(share.pictures.count))) {
                    case .came(let one): share.pictures.append(one)
                    case .large: share.left = "large"
                    case .missed: share.missed = "1"
                    case .full: store.drop(folder: place.folder); return "full"
                    }
                } else if provider.hasItemConformingToTypeIdentifier(UTType.url.identifier) {
                    if let url = await address(provider), ["http", "https"].contains(url.scheme?.lowercased() ?? ""), share.url.isEmpty { share.url = String(url.absoluteString.prefix(4000)) }
                } else if provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) {
                    if let text = await words(provider), !text.isEmpty { texts.append(text) }
                }
            }
            /* A browser says the page's name here. */
            if share.title.isEmpty { share.title = String((item.attributedTitle?.string ?? item.attributedContentText?.string ?? "").prefix(2000)) }
        }
        share.text = String(texts.joined(separator: "\n").prefix(20000))
        if share.title.isEmpty, share.text.isEmpty, share.url.isEmpty, share.pictures.isEmpty, share.left.isEmpty { store.drop(folder: place.folder); return "missed" }
        do { try store.keep(share, id: place.id, folder: place.folder) } catch SharedStore.Refused.nobody { store.drop(folder: place.folder); return "nobody" } catch { store.drop(folder: place.folder); return "missed" }
        return "waits"
    }

    private enum Came { case came(SharedStore.Picture), large, missed, full }
    /// Copied from file to file: an extension is closed if it holds much in memory.
    private static func picture(_ provider: NSItemProvider, kind: String, room: Int, to place: URL) async -> Came {
        let name = String((provider.suggestedName ?? "").prefix(255))
        return await withCheckedContinuation { answer in
            _ = provider.loadFileRepresentation(forTypeIdentifier: kind) { file, _ in
                guard let file, let size = try? file.resourceValues(forKeys: [.fileSizeKey]).fileSize, size > 0 else { answer.resume(returning: .missed); return }
                guard size <= SharedStore.largestPicture else { answer.resume(returning: .large); return }
                guard size <= room else { answer.resume(returning: .full); return }
                do {
                    try FileManager.default.copyItem(at: file, to: place)
                    try? FileManager.default.setAttributes([.protectionKey: FileProtectionType.complete], ofItemAtPath: place.path)
                } catch { answer.resume(returning: .missed); return }
                answer.resume(returning: .came(SharedStore.Picture(file: place.lastPathComponent, name: name, type: UTType(kind)?.preferredMIMEType ?? "image/jpeg")))
            }
        }
    }
    private static func address(_ provider: NSItemProvider) async -> URL? {
        await withCheckedContinuation { answer in _ = provider.loadObject(ofClass: URL.self) { url, _ in answer.resume(returning: url) } }
    }
    private static func words(_ provider: NSItemProvider) async -> String? {
        await withCheckedContinuation { answer in _ = provider.loadObject(ofClass: String.self) { text, _ in answer.resume(returning: text) } }
    }
}
