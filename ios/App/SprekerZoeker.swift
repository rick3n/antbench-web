import Foundation
import Who

/// Who van Desert Ant hoort wie wanneer spreekt, op het toestel. Het model is ongeveer 32 MB.
@MainActor
final class SprekerZoeker {
    private var who = Who(directory: LokaalModel.who.map.path)

    func haalOp(_ meld: @escaping Meld) async throws {
        let wat = "Model voor sprekers ophalen, eenmalig 32 MB"
        meld(wat, 0)
        try await who.download { deel in Task { @MainActor in meld(wat, deel) } }
    }

    func laatLos() { who = Who(directory: LokaalModel.who.map.path) }

    func zoek(in opname: URL, meld: @escaping Meld) async throws -> [Beurt] {
        if !who.isDownloaded() { try await haalOp(meld) }
        meld("Stemmen uit elkaar houden", nil)
        // Wie minder dan een honderdste van de opname spreekt, is meestal een lach of een geluid.
        return try await who.diarize(contentsOf: opname).keepingSpeakers(minimumShare: 0.01).turns
            .map { Beurt(start: $0.start, eind: $0.end, spreker: $0.speaker) }
    }
}
