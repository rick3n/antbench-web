import DesertAnt
import Foundation
import LLM
import Observation
import Redact
import UIKit
import Voz
import Who

/// De modellen die de app zelf ophaalt. Elk model heeft een eigen map; die weggooien is het model verwijderen.
enum LokaalModel: String, CaseIterable, Identifiable, Sendable {
    case voz, who, redact, ministral

    var id: String { rawValue }
    var naam: String {
        switch self {
        case .voz: "Voz"
        case .who: "Who"
        case .redact: "Redact"
        case .ministral: "Ministral 3 3B"
        }
    }
    var doel: String {
        switch self {
        case .voz: "Spraak naar tekst"
        case .who: "Sprekers herkennen"
        case .redact: "Namen zoeken"
        case .ministral: "Verslag en actiepunten schrijven"
        }
    }
    var grootte: String {
        switch self {
        case .voz: "390 MB"
        case .who: "32 MB"
        case .redact: "25 MB"
        case .ministral: "1,8 GB"
        }
    }
    var symbool: String {
        switch self {
        case .voz: Bij.transcriberen.symbool
        case .who: Bij.sprekers.symbool
        case .redact: Bij.schonen.symbool
        case .ministral: Bij.verslag.symbool
        }
    }

    /// Niet in de cachemap: die mag iOS leegmaken als de opslag vol raakt, en dan staat een voorbereid toestel zonder modellen.
    private static let basis = URL.applicationSupportDirectory.appending(path: "modellen")
    var map: URL { Self.basis.appending(path: rawValue) }

    var staatKlaar: Bool {
        switch self {
        case .voz: Voz.isDownloaded(directory: map.path)
        case .who: Who.isDownloaded(directory: map.path)
        case .redact: Redact(directory: map.path).isDownloaded()
        case .ministral: LLMDescriptor.ministral3_3B.isDownloaded(cacheRoot: map.path)
        }
    }

    /// Maakt de map, buiten de reservekopie, en verhuist wat een oudere versie van de app in de cachemap zette.
    static func maakPlek() {
        let fm = FileManager.default
        try? fm.createDirectory(at: basis, withIntermediateDirectories: true)
        var b = basis, waarden = URLResourceValues()
        waarden.isExcludedFromBackup = true
        try? b.setResourceValues(waarden)

        let oud = URL.cachesDirectory.appending(path: "desert-ant-models")
        guard fm.fileExists(atPath: oud.path) else { return }
        let compleet: [(LokaalModel, Bool)] = [(.voz, Voz.isDownloaded()), (.who, Who.isDownloaded()), (.redact, Redact().isDownloaded())]
        for (model, klaar) in compleet where klaar && !fm.fileExists(atPath: model.map.path) {
            let versies = (try? fm.contentsOfDirectory(at: oud.appending(path: "desert-ant-labs/\(model.rawValue)"), includingPropertiesForKeys: nil)) ?? []
            if versies.count == 1 { try? fm.moveItem(at: versies[0], to: model.map) }
        }
        try? fm.removeItem(at: oud)
    }
}

/// Haalt modellen vooraf op en verwijdert ze weer, zodat een toestel klaar is voor een demo zonder goed internet.
@MainActor @Observable
final class Modellen {
    enum Stand: Equatable {
        case weg, wacht, klaar
        case laadt(String, Double?)
        case mislukt(String)
    }

    private(set) var standen: [LokaalModel: Stand] = [:]
    @ObservationIgnored let transcribeerder = Transcribeerder()
    @ObservationIgnored let sprekerZoeker = SprekerZoeker()
    @ObservationIgnored let namenZoeker = NamenZoeker()
    @ObservationIgnored private var rij: [LokaalModel] = []
    @ObservationIgnored private var taak: Task<Void, Never>?

    init() { LokaalModel.maakPlek() }

    func stand(_ m: LokaalModel) -> Stand { standen[m] ?? .weg }
    var isBezig: Bool { standen.values.contains { if case .laadt = $0 { true } else { $0 == .wacht } } }

    /// Kijkt wat er op het toestel staat; een bij kan onderweg ook iets hebben opgehaald.
    func ververs() {
        for m in LokaalModel.allCases {
            switch stand(m) {
            case .wacht, .laadt: continue
            case .mislukt where !m.staatKlaar: continue
            default: standen[m] = m.staatKlaar ? .klaar : .weg
            }
        }
    }

    /// Eén model tegelijk, in de volgorde waarin je tikt.
    func laad(_ modellen: [LokaalModel]) {
        for m in modellen {
            switch stand(m) {
            case .weg, .mislukt: standen[m] = .wacht; rij.append(m)
            default: continue
            }
        }
        guard taak == nil, !rij.isEmpty else { return }
        taak = Task {
            UIApplication.shared.isIdleTimerDisabled = true
            while let m = rij.first {
                rij.removeFirst()
                await haalOp(m)
            }
            UIApplication.shared.isIdleTimerDisabled = false
            taak = nil
        }
    }

    func stop() {
        for m in rij { standen[m] = .weg }
        rij = []
        taak?.cancel()
    }

    /// Wacht tot alles is opgehaald; voor de tests.
    func wacht() async { await taak?.value }

    func verwijder(_ m: LokaalModel) async {
        guard !isBezig else { return }
        // Eerst loslaten: een geladen model houdt zijn bestand open en dan komt de ruimte niet vrij.
        switch m {
        case .voz: transcribeerder.laatLos()
        case .who: sprekerZoeker.laatLos()
        case .redact: namenZoeker.laatLos()
        case .ministral: await Ministral.gedeeld.laatLos()
        }
        try? FileManager.default.removeItem(at: m.map)
        standen[m] = m.staatKlaar ? .klaar : .weg
    }

    private func haalOp(_ m: LokaalModel) async {
        standen[m] = .laadt("Ophalen", nil)
        let meld: Meld = { [weak self] wat, deel in
            guard let self, case .laadt = stand(m) else { return }
            standen[m] = .laadt(wat, deel)
        }
        do {
            try Task.checkCancellation()
            for poging in 1... {
                do {
                    try await haalOpEnOpen(m, meld)
                    break
                } catch ModelStoreError.unreachable where poging < 3 {
                    // Eén haperende verbinding hoort een rij downloads niet te stoppen; wat er al staat blijft staan.
                    standen[m] = .laadt("Opnieuw verbinden", nil)
                    try await Task.sleep(for: .seconds(5 * poging))
                }
            }
            standen[m] = .klaar
        } catch {
            standen[m] = Task.isCancelled || error is CancellationError ? (m.staatKlaar ? .klaar : .weg) : .mislukt(Korf.uitleg(error))
        }
    }

    private func haalOpEnOpen(_ m: LokaalModel, _ meld: @escaping Meld) async throws {
        // Ophalen én openen: dan is de voorbereiding voor deze chip gedaan en blijkt meteen of het model hier past.
        switch m {
        case .voz:
            try await transcribeerder.haalOp(meld)
            transcribeerder.laatLos()
        case .who: try await sprekerZoeker.haalOp(meld)
        case .redact: try await namenZoeker.haalOp(meld)
        case .ministral:
            transcribeerder.laatLos()
            try await Ministral.gedeeld.haalOp(meld)
            await Ministral.gedeeld.laatLos()
        }
    }
}
