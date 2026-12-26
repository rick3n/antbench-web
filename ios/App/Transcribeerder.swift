import Foundation
import Voz

/// Opname → Voz → tekst. Voz blijft geladen, zodat een volgend bestand meteen kan beginnen.
@MainActor
final class Transcribeerder {
    private var voz: Voz?

    func tekst(van url: URL, meld: @escaping Meld) async throws -> String {
        let kopie = try await Self.haalOp(url)
        defer { try? FileManager.default.removeItem(at: kopie.deletingLastPathComponent()) }
        let model = try await laad(meld)
        meld("Transcriberen", 0)
        // Met een pad leest Voz het bestand in stukken; het geheugen groeit dus niet mee met de opname.
        let r = try await model.transcribe(kopie) { voortgang in
            let deel = voortgang.fractionCompleted
            Task { @MainActor in meld("Transcriberen", deel) }
        }
        return r.text.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private func laad(_ meld: @escaping Meld) async throws -> Voz {
        if let voz { return voz }
        meld(Voz.isDownloaded() ? "Spraakmodel voorbereiden, de eerste keer een halve minuut" : "Spraakmodel ophalen, eenmalig 390 MB", nil)
        let nieuw = try await Voz { voortgang in
            let deel = voortgang.fraction
            Task { @MainActor in
                meld(deel < 1 ? "Spraakmodel ophalen, eenmalig 390 MB" : "Spraakmodel voorbereiden, de eerste keer een halve minuut", deel < 1 ? deel : nil)
            }
        }
        voz = nieuw
        return nieuw
    }

    /// Kopie in een eigen tijdelijke map. De bestandscoördinator haalt een bestand uit iCloud eerst binnen.
    private nonisolated static func haalOp(_ url: URL) async throws -> URL {
        try await Task.detached {
            let toegang = url.startAccessingSecurityScopedResource()
            defer { if toegang { url.stopAccessingSecurityScopedResource() } }
            let map = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
            try FileManager.default.createDirectory(at: map, withIntermediateDirectories: true)
            let doel = map.appending(path: url.lastPathComponent)
            var leesfout: NSError?
            var kopieerfout: (any Error)?
            NSFileCoordinator().coordinate(readingItemAt: url, error: &leesfout) { bron in
                do { try FileManager.default.copyItem(at: bron, to: doel) } catch { kopieerfout = error }
            }
            if let fout = leesfout ?? kopieerfout {
                try? FileManager.default.removeItem(at: map)
                throw fout
            }
            return doel
        }.value
    }

    static func uitleg(_ fout: any Error) -> String? {
        if case VozError.invalidAudio = fout { return "Dit bestand bevat geen leesbaar geluid." }
        return nil
    }
}
