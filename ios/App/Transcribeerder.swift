import Foundation
import Voz

/// Opname → Voz → woorden met tijden. Voz blijft geladen, zodat een volgend bestand meteen kan beginnen.
@MainActor
final class Transcribeerder {
    private var voz: Voz?

    func haalOp(_ meld: @escaping Meld) async throws { _ = try await laad(meld) }
    func laatLos() { voz = nil }

    func woorden(van url: URL, meld: @escaping Meld) async throws -> (tekst: String, woorden: [Woord]) {
        let model = try await laad(meld)
        meld("Transcriberen", 0)
        // Met een pad leest Voz het bestand in stukken; het geheugen groeit dus niet mee met de opname.
        let r = try await model.transcribe(url) { voortgang in
            let deel = voortgang.fractionCompleted
            Task { @MainActor in meld("Transcriberen", deel) }
        }
        return (r.text.trimmingCharacters(in: .whitespacesAndNewlines), r.words.map { Woord(tekst: $0.text, start: $0.start, eind: $0.end) })
    }

    private func laad(_ meld: @escaping Meld) async throws -> Voz {
        if let voz { return voz }
        let ophalen = "Spraakmodel ophalen, eenmalig 390 MB", voorbereiden = "Spraakmodel voorbereiden, de eerste keer een halve minuut"
        meld(LokaalModel.voz.staatKlaar ? voorbereiden : ophalen, nil)
        let nieuw = try await Voz(directory: LokaalModel.voz.map.path) { voortgang in
            let deel = voortgang.fraction
            Task { @MainActor in meld(deel < 1 ? ophalen : voorbereiden, deel < 1 ? deel : nil) }
        }
        voz = nieuw
        return nieuw
    }

    static func uitleg(_ fout: any Error) -> String? {
        if case VozError.invalidAudio = fout { return "Dit bestand bevat geen leesbaar geluid." }
        return nil
    }
}
