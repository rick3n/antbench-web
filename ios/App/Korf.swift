import Foundation
import Observation
import UIKit

/// Laat de bijen van een route na elkaar werken. Eén route tegelijk.
@MainActor @Observable
final class Korf {
    enum Toestand: Equatable {
        case wacht
        case bezig(String, Double?)
        case klaar(String)
        case mislukt(String)
    }

    struct Stap: Identifiable, Equatable {
        let bij: Bij
        var toestand: Toestand = .wacht
        /// De tekst zoals deze bij hem doorgaf.
        var tekst = ""
        var id: String { bij.id }
    }

    /// Wat er naar een server zou gaan, voordat het gaat.
    struct Verzending: Identifiable, Equatable {
        let id = UUID()
        let naar: String
        var honing: Honing
    }

    let instellingen: Instellingen
    private(set) var route: Route?
    private(set) var stappen: [Stap] = []
    private(set) var honing: Honing?
    var verzending: Verzending?

    private let transcribeerder = Transcribeerder()
    private let namenZoeker = NamenZoeker()
    private let kiesSchrijver: @MainActor () throws -> any Schrijver
    private var taak: Task<Void, Never>?
    /// Telt op bij elke nieuwe route, zodat werk dat nog uitloopt niets meer in het scherm schrijft.
    private var beurt = 0
    private var antwoord: CheckedContinuation<Honing?, Never>?

    init(instellingen: Instellingen, schrijver: (@MainActor () throws -> any Schrijver)? = nil) {
        self.instellingen = instellingen
        kiesSchrijver = schrijver ?? { try instellingen.schrijver() }
    }

    var isBezig: Bool { taak != nil }
    var isKlaar: Bool { !stappen.isEmpty && stappen.allSatisfy { if case .klaar = $0.toestand { true } else { false } } }
    var isMislukt: Bool { stappen.contains { if case .mislukt = $0.toestand { true } else { false } } }

    func kies(_ nieuw: Route) {
        guard nieuw != route else { return }
        stop()
        taak = nil
        beurt += 1
        route = nieuw
        leeg()
    }

    func leeg() {
        guard !isBezig else { return }
        honing = nil
        stappen = route?.bijen.map { Stap(bij: $0) } ?? []
    }

    func start(_ invoer: Honing.Invoer) {
        guard !isBezig, route != nil else { return }
        leeg()
        honing = Honing(invoer: invoer)
        hervat()
    }

    /// Gaat verder bij de eerste bij die nog niet klaar is. Na een fout hoeft een opname dus niet opnieuw.
    func hervat() {
        guard !isBezig, honing != nil else { return }
        let mijn = beurt
        taak = Task {
            await werk(mijn)
            if mijn == beurt { taak = nil }
        }
    }

    func stop() {
        taak?.cancel()
        beantwoord(nil)
    }

    /// Wacht tot de route klaar is of stopt; voor de tests.
    func wacht() async { await taak?.value }

    // MARK: Akkoord voor versturen

    func verstuur() { beantwoord(verzending?.honing) }
    func verbergOok(_ woord: String) {
        guard let v = verzending else { return }
        verzending?.honing = Schoner.verberg(Schoner.metWoorden([woord], in: v.honing.tekst), in: v.honing)
    }

    func beantwoord(_ uitkomst: Honing?) {
        verzending = nil
        antwoord?.resume(returning: uitkomst)
        antwoord = nil
    }

    /// Het scherm is weggeveegd zonder te kiezen: dan gaat er niets weg.
    func sluitVerzending() { if verzending == nil { beantwoord(nil) } }

    // MARK: Werk

    private func werk(_ mijn: Int) async {
        // Gaat het scherm op slot, dan legt iOS de app stil midden in het werk.
        UIApplication.shared.isIdleTimerDisabled = true
        defer { UIApplication.shared.isIdleTimerDisabled = false }
        for i in stappen.indices {
            if case .klaar = stappen[i].toestand { continue }
            guard var h = honing else { return }
            stappen[i].toestand = .bezig("Begint", nil)
            do {
                try Task.checkCancellation()
                let uitkomst = try await voerUit(stappen[i].bij, &h) { [weak self] wat, deel in
                    guard let self, mijn == beurt, case .bezig = stappen[i].toestand else { return }
                    stappen[i].toestand = .bezig(wat, deel)
                }
                guard mijn == beurt else { return }
                try Task.checkCancellation()
                honing = h
                stappen[i].tekst = h.tekst
                stappen[i].toestand = .klaar(uitkomst)
            } catch {
                guard mijn == beurt else { return }
                stappen[i].toestand = .mislukt(Task.isCancelled || error is CancellationError ? "Gestopt." : Self.uitleg(error))
                return
            }
        }
    }

    /// Voert één bij uit en geeft in een paar woorden terug wat hij deed.
    private func voerUit(_ bij: Bij, _ h: inout Honing, meld: @escaping Meld) async throws -> String {
        switch bij {
        case .transcriberen:
            guard case .opname(let url) = h.invoer else { throw Fout("Kies eerst een opname.") }
            h.tekst = try await transcribeerder.tekst(van: url, meld: meld)
            guard !h.tekst.isEmpty else { throw Fout("Geen spraak gevonden in deze opname.") }
            return Self.woorden(h.tekst)

        case .scanLezen:
            guard case .scans(let scans) = h.invoer else { throw Fout("Kies eerst een scan.") }
            h.tekst = try await ScanLezer.tekst(van: scans, meld: meld)
            guard !h.tekst.isEmpty else { throw Fout("Geen tekst gevonden. Maak de foto recht van boven, met genoeg licht.") }
            return Self.woorden(h.tekst)

        case .schonen:
            if case .tekst(let t) = h.invoer { h.tekst = t }
            if !namenZoeker.isOpgehaald {
                meld("Model voor namen ophalen, eenmalig 25 MB", 0)
                try await namenZoeker.haalOp { deel in Task { @MainActor in meld("Model voor namen ophalen, eenmalig 25 MB", deel) } }
            }
            meld("Namen en nummers zoeken", nil)
            // Volgorde is voorrang: een kloppend BSN of een naam uit de eigen lijst gaat voor wat het model denkt.
            let vondsten = Schoner.metRegels(h.tekst) + Schoner.metWoorden(instellingen.namen, in: h.tekst)
            h = Schoner.verberg(vondsten + (try await namenZoeker.zoek(h.tekst)), in: h)
            return h.codes.isEmpty ? "Geen persoonsgegevens gevonden" : h.codes.count == 1 ? "1 gegeven verborgen" : "\(h.codes.count) gegevens verborgen"

        case .verslag, .verbeteren:
            let schrijver = try kiesSchrijver()
            if schrijver.verlaatToestel {
                meld("Wacht op je akkoord", nil)
                h = try await vraagAkkoord(h, naar: schrijver.naam)
                // Bij een fout hierna zijn de extra verborgen woorden al bewaard.
                honing = h
            }
            meld("\(schrijver.naam) schrijft", nil)
            h.tekst = try await schrijver.schrijf(bij == .verslag ? .verslag : .verbeteren, over: h.tekst, meld: meld)
            return "Door \(schrijver.naam)"

        case .terugzetten:
            let terug = Schoner.zetTerug(h.tekst, codes: h.codes)
            h.tekst = terug.tekst
            var delen = ["\(terug.teruggezet) keer teruggezet"]
            if !terug.ongebruikt.isEmpty { delen.append("niet overgenomen door het taalmodel: " + terug.ongebruikt.map(\.origineel).joined(separator: ", ")) }
            if !terug.onbekend.isEmpty { delen.append("onbekende codes, controleer deze: " + Set(terug.onbekend).sorted().joined(separator: ", ")) }
            return delen.joined(separator: "; ")
        }
    }

    private func vraagAkkoord(_ h: Honing, naar: String) async throws -> Honing {
        let akkoord = await withCheckedContinuation { c in
            antwoord = c
            verzending = Verzending(naar: naar, honing: h)
        }
        guard let akkoord else { throw Fout("Niet verstuurd.") }
        return akkoord
    }

    private static func woorden(_ tekst: String) -> String { "\(tekst.split(whereSeparator: \.isWhitespace).count) woorden" }

    static func uitleg(_ fout: any Error) -> String {
        if fout is URLError { return "Geen verbinding. Controleer je internet en probeer het opnieuw." }
        return Transcribeerder.uitleg(fout) ?? fout.localizedDescription
    }
}
