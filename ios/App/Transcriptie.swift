import Foundation
import Observation
import UIKit
import Voz

/// Eén opname tegelijk: bestand → Voz → tekst. Voz blijft geladen, zodat een volgend bestand meteen kan beginnen.
@MainActor @Observable
final class Transcriptie {
    enum Fase: Equatable {
        case rust
        case downloaden(Double)
        case voorbereiden
        case bezig(Double)
        case klaar(Uitkomst)
        case mislukt(String)
    }

    struct Uitkomst: Equatable {
        let bestand: String
        let tekst: String
        let duur: TimeInterval
        let verwerkt: TimeInterval
    }

    private(set) var fase: Fase = .rust
    private var voz: Voz?

    var isBezig: Bool {
        switch fase {
        case .downloaden, .voorbereiden, .bezig: true
        case .rust, .klaar, .mislukt: false
        }
    }

    func start(_ url: URL) {
        guard !isBezig else { return }
        fase = .voorbereiden
        Task { await verwerk(url) }
    }

    func meldFout(_ fout: any Error) { fase = .mislukt(Self.uitleg(fout)) }

    func verwerk(_ url: URL) async {
        // Gaat het scherm op slot, dan legt iOS de app stil midden in de opname.
        UIApplication.shared.isIdleTimerDisabled = true
        defer { UIApplication.shared.isIdleTimerDisabled = false }
        do {
            fase = .voorbereiden
            let kopie = try await Self.haalOp(url)
            defer { try? FileManager.default.removeItem(at: kopie.deletingLastPathComponent()) }
            let model = try await laad()
            fase = .bezig(0)
            // Met een pad leest Voz het bestand in stukken; het geheugen groeit dus niet mee met de opname.
            let r = try await model.transcribe(kopie) { voortgang in
                let deel = voortgang.fractionCompleted
                Task { @MainActor in if case .bezig = self.fase { self.fase = .bezig(deel) } }
            }
            fase = .klaar(Uitkomst(bestand: url.lastPathComponent,
                                   tekst: r.text.trimmingCharacters(in: .whitespacesAndNewlines),
                                   duur: r.duration, verwerkt: r.processingTime))
        } catch {
            meldFout(error)
        }
    }

    private func laad() async throws -> Voz {
        if let voz { return voz }
        if !Voz.isDownloaded() { fase = .downloaden(0) }
        let nieuw = try await Voz { voortgang in
            let deel = voortgang.fraction
            Task { @MainActor in
                if case .downloaden = self.fase { self.fase = deel < 1 ? .downloaden(deel) : .voorbereiden }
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

    private static func uitleg(_ fout: any Error) -> String {
        if fout is URLError { return "Het model kon niet worden opgehaald. Controleer je internetverbinding en probeer het opnieuw." }
        if case VozError.invalidAudio = fout { return "Dit bestand bevat geen leesbaar geluid." }
        return "Transcriberen is mislukt: \(fout.localizedDescription)"
    }
}
