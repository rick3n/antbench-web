import AVFoundation

/// Alles wat van één keer werken bewaard blijft.
struct Stuk: Codable, Identifiable, Equatable, Sendable {
    struct Stap: Codable, Equatable, Sendable {
        let bij: Bij
        /// Wat de bij deed; nil als hij nog niet klaar is.
        let klaar: String?
        let tekst: String
    }

    let id: UUID
    let datum: Date
    var titel: String
    let route: String
    var stappen: [Stap] = []
    var honing: Honing
}

/// Opnames en teksten op dit toestel, per stuk een map. Ze gaan niet mee in een reservekopie en zijn versleuteld als het
/// toestel op slot is.
struct Archief: Sendable {
    let map: URL

    init(map: URL = .applicationSupportDirectory.appending(path: "archief")) { self.map = map }

    func plek(_ id: UUID) -> URL { map.appending(path: id.uuidString) }

    func alles() -> [Stuk] {
        let mappen = (try? FileManager.default.contentsOfDirectory(at: map, includingPropertiesForKeys: nil)) ?? []
        return mappen.compactMap { m in
            (try? Data(contentsOf: m.appending(path: "stuk.json"))).flatMap { try? JSONDecoder().decode(Stuk.self, from: $0) }
        }.sorted { $0.datum > $1.datum }
    }

    func bewaar(_ stuk: Stuk) throws {
        try maak(stuk.id)
        try JSONEncoder().encode(stuk).write(to: plek(stuk.id).appending(path: "stuk.json"), options: [.atomic, .completeFileProtectionUnlessOpen])
    }

    func verwijder(_ id: UUID) { try? FileManager.default.removeItem(at: plek(id)) }

    private func maak(_ id: UUID) throws {
        try FileManager.default.createDirectory(at: plek(id), withIntermediateDirectories: true)
        var m = map, waarden = URLResourceValues()
        waarden.isExcludedFromBackup = true
        try m.setResourceValues(waarden)
    }

    /// Zet een kopie van de opname bij het stuk en geeft de bestandsnaam terug. De bestandscoördinator haalt een bestand
    /// uit iCloud eerst binnen. Wat Voz niet zelf leest, zoals de ruimtelijke opnames van Dictafoon (.qta), wordt m4a.
    func neemOp(_ url: URL, in id: UUID) async throws -> String {
        try await Task.detached {
            let toegang = url.startAccessingSecurityScopedResource()
            defer { if toegang { url.stopAccessingSecurityScopedResource() } }
            try maak(id)
            let naam = "opname." + (url.pathExtension.isEmpty ? "m4a" : url.pathExtension), doel = plek(id).appending(path: naam)
            try? FileManager.default.removeItem(at: doel)
            var leesfout: NSError?
            var kopieerfout: (any Error)?
            NSFileCoordinator().coordinate(readingItemAt: url, error: &leesfout) { bron in
                do { try FileManager.default.copyItem(at: bron, to: doel) } catch { kopieerfout = error }
            }
            if let leesfout { throw leesfout }
            if let kopieerfout { throw kopieerfout }
            let klaar = try await leesbaar(doel)
            try FileManager.default.setAttributes([.protectionKey: FileProtectionType.completeUnlessOpen], ofItemAtPath: klaar.path)
            // Wat iOS bij het delen voor ons neerzette en wat de app zelf opnam, staat nu in het archief.
            if url.path.contains("/Documents/Inbox/") || url.path.contains("/Application Support/opnames/") { try? FileManager.default.removeItem(at: url) }
            return klaar.lastPathComponent
        }.value
    }

    private func leesbaar(_ opname: URL) async throws -> URL {
        let leest = (try? AVAudioFile(forReading: opname)) != nil
        if leest, ["m4a", "mp3", "wav", "aac"].contains(opname.pathExtension.lowercased()) { return opname }
        let m4a = opname.deletingLastPathComponent().appending(path: "opname-omgezet.m4a")
        try? FileManager.default.removeItem(at: m4a)
        do {
            guard let export = AVAssetExportSession(asset: AVURLAsset(url: opname), presetName: AVAssetExportPresetAppleM4A) else { throw Fout("Omzetten kan niet.") }
            try await export.export(to: m4a, as: .m4a)
        } catch {
            try? FileManager.default.removeItem(at: m4a)
            try Task.checkCancellation()
            guard leest else { throw Fout("Dit bestand bevat geen leesbaar geluid.") }
            return opname
        }
        try? FileManager.default.removeItem(at: opname)
        return m4a
    }
}
