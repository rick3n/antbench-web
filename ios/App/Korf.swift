import DesertAnt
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
        /// Alleen als de gebruiker zelf kopieert en plakt: de opdracht die bij de tekst hoort.
        var opdracht: String?
        var honing: Honing

        /// Opdracht en tekst samen, om te kopiëren.
        var pakket: String? { opdracht.map { "\($0)\n\n<tekst>\n\(honing.tekst)\n</tekst>" } }
    }

    let instellingen: Instellingen
    let recorder = Recorder()
    let modellen = Modellen()
    /// Een opname die vanuit een andere app is gedeeld en nog op een route wacht.
    private(set) var binnen: URL?
    private(set) var route: Route?
    private(set) var stappen: [Stap] = []
    private(set) var honing: Honing?
    var verzending: Verzending?
    private(set) var stukken: [Stuk]
    private var stuk = UUID()
    private var titel = ""
    private var datum = Date.now
    private let archief: Archief

    private let kiesSchrijver: @MainActor () throws -> any Schrijver
    private var taak: Task<Void, Never>?
    /// Telt op bij elke nieuwe route, zodat werk dat nog uitloopt niets meer in het scherm schrijft.
    private var beurt = 0
    private var antwoord: CheckedContinuation<(honing: Honing, geplakt: String?)?, Never>?

    init(instellingen: Instellingen, archief: Archief = Archief(), schrijver: (@MainActor () throws -> any Schrijver)? = nil) {
        self.instellingen = instellingen
        self.archief = archief
        stukken = archief.alles()
        kiesSchrijver = schrijver ?? { try instellingen.schrijver() }
    }

    var isBezig: Bool { taak != nil }
    var isKlaar: Bool { !stappen.isEmpty && stappen.allSatisfy { if case .klaar = $0.toestand { true } else { false } } }
    var isMislukt: Bool { stappen.contains { if case .mislukt = $0.toestand { true } else { false } } }

    func kies(_ nieuw: Route) {
        guard nieuw != route else { return }
        laatLos()
        route = nieuw
        leeg()
    }

    /// Een andere app deelde een opname. Wat nu op Claude wacht, staat in het archief.
    func ontvang(_ url: URL) {
        weigerBinnen()
        if verzending != nil { stop() }
        binnen = url
    }

    /// Stuurt de binnengekomen opname een route in. Een route die nog bezig was, gaat later verder vanuit het archief.
    func verwerkBinnen(_ nieuw: Route) {
        guard let url = binnen else { return }
        binnen = nil
        laatLos()
        route = nieuw
        start(.opname(url))
    }

    func weigerBinnen() {
        if let binnen, binnen.path.contains("/Documents/Inbox/") { try? FileManager.default.removeItem(at: binnen) }
        binnen = nil
    }

    private func laatLos() {
        stop()
        taak = nil
        beurt += 1
    }

    // MARK: Archief

    @discardableResult
    func open(_ s: Stuk) -> Bool {
        guard let r = Route.met(s.route) else { return false }
        if s.id == stuk, isBezig { return true }
        laatLos()
        (route, stuk, titel, datum, honing) = (r, s.id, s.titel, s.datum, s.honing)
        stappen = r.bijen.map { bij in
            guard let oud = s.stappen.first(where: { $0.bij == bij }), let klaar = oud.klaar else { return Stap(bij: bij) }
            return Stap(bij: bij, toestand: .klaar(klaar), tekst: oud.tekst)
        }
        return true
    }

    func verwijder(_ id: UUID) {
        if id == stuk { laatLos(); leeg() }
        archief.verwijder(id)
        stukken.removeAll { $0.id == id }
    }

    private func bewaar() throws {
        guard let honing, let route else { return }
        let s = Stuk(id: stuk, datum: datum, titel: titel, route: route.id, stappen: stappen.map {
            if case .klaar(let wat) = $0.toestand { Stuk.Stap(bij: $0.bij, klaar: wat, tekst: $0.tekst) } else { Stuk.Stap(bij: $0.bij, klaar: nil, tekst: "") }
        }, honing: honing)
        try archief.bewaar(s)
        if let i = stukken.firstIndex(where: { $0.id == s.id }) { stukken[i] = s } else { stukken.insert(s, at: 0) }
    }

    // MARK: Transcript

    /// De opname van dit stuk, als die er is.
    var opname: URL? { honing?.opname.map { archief.plek(stuk).appending(path: $0) } }
    func sprekerNaam(_ s: Int) -> String { honing?.sprekers[s] ?? Gesprek.naam(s) }
    var transcript: String { Gesprek.metNamen(Gesprek.tekst(honing?.blokken ?? []), honing?.sprekers ?? [:]) }

    func noem(_ s: Int, _ naam: String) {
        let n = naam.trimmingCharacters(in: .whitespacesAndNewlines)
        honing?.sprekers[s] = n.isEmpty ? nil : n
        try? bewaar()
    }

    // MARK: Route

    func leeg() {
        guard !isBezig else { return }
        honing = nil
        stappen = route?.bijen.map { Stap(bij: $0) } ?? []
    }

    func start(_ invoer: Honing.Invoer) {
        guard !isBezig, route != nil else { return }
        leeg()
        honing = Honing(invoer: invoer)
        stuk = UUID()
        datum = .now
        titel = if case .opname(let url) = invoer { url.deletingPathExtension().lastPathComponent } else { route?.naam ?? "" }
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

    func verstuur() { beantwoord(verzending.map { ($0.honing, nil) }) }
    func plak(_ tekst: String) { beantwoord(verzending.map { ($0.honing, tekst) }) }
    func verbergOok(_ woord: String) {
        guard let v = verzending else { return }
        let nieuw = Schoner.verberg(Schoner.metWoorden([woord], in: v.honing.tekst), in: v.honing)
        verzending?.honing = nieuw
        // Meteen bewaren: wie eerst naar Claude gaat en later terugkomt, heeft deze codes nodig.
        honing = nieuw
        try? bewaar()
    }

    func beantwoord(_ uitkomst: (honing: Honing, geplakt: String?)?) {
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
                // Een naam die je intussen aan een spreker gaf, blijft staan.
                h.sprekers = honing?.sprekers ?? h.sprekers
                honing = h
                stappen[i].tekst = h.tekst
                stappen[i].toestand = .klaar(uitkomst)
                try bewaar()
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
            if h.opname == nil {
                guard case .opname(let url) = h.invoer else { throw Fout("Kies de opname opnieuw.") }
                meld("Opname openen", nil)
                h.opname = try await archief.neemOp(url, in: stuk)
                // Meteen bewaren, zodat een onderbroken transcriptie vanuit het archief verder kan.
                try Task.checkCancellation()
                honing = h
                try bewaar()
            }
            guard let naam = h.opname else { throw Fout("Kies de opname opnieuw.") }
            await Ministral.gedeeld.laatLos()       // Voz en Ministral samen kosten te veel geheugen
            let r = try await modellen.transcribeerder.woorden(van: archief.plek(stuk).appending(path: naam), meld: meld)
            guard !r.tekst.isEmpty else { throw Fout("Geen spraak gevonden in deze opname.") }
            h.woorden = r.woorden
            h.tekst = r.tekst
            h.blokken = Gesprek.blokken(r.woorden, beurten: [])
            return "\(Self.woorden(h.tekst)), \(Gesprek.tijd(r.woorden.last?.eind ?? 0))"

        case .sprekers:
            guard let naam = h.opname else { throw Fout("Kies de opname opnieuw.") }
            let beurten = try await modellen.sprekerZoeker.zoek(in: archief.plek(stuk).appending(path: naam), meld: meld)
            h.blokken = Gesprek.blokken(h.woorden, beurten: beurten)
            h.tekst = Gesprek.tekst(h.blokken)
            let aantal = Set(h.blokken.compactMap(\.spreker)).count
            return aantal == 1 ? "1 spreker" : "\(aantal) sprekers"

        case .actiepunten:
            if case .tekst(let t) = h.invoer { h.tekst = t }
            let metTijd = !h.blokken.isEmpty, blokken = metTijd ? h.blokken : Hummingbees.stukken(h.tekst, hooguit: 1500).map { Blok(start: 0, spreker: nil, tekst: $0) }
            var vraag: (@Sendable (String) async throws -> String)?
            let schrijver = try instellingen.lokaleSchrijver()
            if let schrijver {
                if schrijver is MinistralSchrijver { try await maakPlaats(meld) }
                vraag = { try await schrijver.vraag(Actiepunten.opdracht, $0) }
            }
            let (punten, geweigerd, delen) = try await Actiepunten.zoek(in: blokken, metTijd: metTijd, vraag: vraag, meld: meld)
            h.tekst = Actiepunten.tekst(punten)
            let aantal = punten.count == 1 ? "1 actiepunt" : "\(punten.count) actiepunten"
            guard let schrijver else { return "\(aantal), met vaste regels. \(ToestelModel.bezwaar ?? "")" }
            if geweigerd == 0 { return "\(aantal), door \(schrijver.naam)" }
            return geweigerd == delen ? "\(aantal), met vaste regels: \(schrijver.naam) kwam er niet uit"
                : "\(aantal), door \(schrijver.naam); \(geweigerd) van de \(delen) stukken met vaste regels"

        case .scanLezen:
            guard case .scans(let scans) = h.invoer else { throw Fout("Kies eerst een scan.") }
            h.tekst = try await ScanLezer.tekst(van: scans, meld: meld)
            guard !h.tekst.isEmpty else { throw Fout("Geen tekst gevonden. Maak de foto recht van boven, met genoeg licht.") }
            return Self.woorden(h.tekst)

        case .schonen:
            if case .tekst(let t) = h.invoer { h.tekst = t }
            if !LokaalModel.redact.staatKlaar { try await modellen.namenZoeker.haalOp(meld) }
            meld("Namen en nummers zoeken", nil)
            // Volgorde is voorrang: een kloppend BSN of een naam uit de eigen lijst gaat voor wat het model denkt.
            // Bij een transcript worden alleen de gesproken woorden doorzocht, niet de tijden en "Spreker A" ervoor.
            let naad = "\n\n", metSprekers = h.blokken.contains { $0.spreker != nil }
            if metSprekers { h.tekst = h.blokken.map(\.tekst).joined(separator: naad) }
            let vondsten = Schoner.metRegels(h.tekst) + Schoner.metWoorden(instellingen.namen, in: h.tekst) + (try await modellen.namenZoeker.zoek(h.tekst))
            let ns = h.tekst as NSString
            h = Schoner.verberg(vondsten.filter { !metSprekers || !ns.substring(with: $0.plek).contains("\n") }, in: h)
            if metSprekers {
                h.tekst = Gesprek.tekst(zip(h.blokken, h.tekst.components(separatedBy: naad)).map { Blok(start: $0.start, spreker: $0.spreker, tekst: $1) })
            }
            return h.codes.isEmpty ? "Geen persoonsgegevens gevonden" : h.codes.count == 1 ? "1 gegeven verborgen" : "\(h.codes.count) gegevens verborgen"

        case .verslag, .verbeteren:
            let schrijver = try kiesSchrijver()
            // Namen die je aan sprekers gaf, kunnen ook in de tekst voorkomen.
            h = Schoner.verberg(Schoner.metWoorden(Array(h.sprekers.values), in: h.tekst), in: h)
            let opdracht: Opdracht = bij == .verslag ? .verslag : .verbeteren
            if schrijver.verlaatToestel {
                meld(schrijver.metDeHand ? "Wacht op het antwoord van Claude" : "Wacht op je akkoord", nil)
                let akkoord = try await vraagAkkoord(h, naar: schrijver.naam, opdracht: schrijver.metDeHand ? opdracht.heel : nil)
                if let geplakt = akkoord.geplakt {
                    h = akkoord.honing
                    guard !geplakt.contains("<tekst>") else { throw Fout("Dit is de tekst die naar Claude ging, niet het antwoord.") }
                    h.tekst = geplakt.trimmingCharacters(in: .whitespacesAndNewlines)
                    return "Door Claude"
                }
                h = akkoord.honing
                // Bij een fout hierna zijn de extra verborgen woorden al bewaard.
                honing = h
            }
            if schrijver is MinistralSchrijver { try await maakPlaats(meld) }
            meld("\(schrijver.naam) schrijft", nil)
            h.tekst = try await schrijver.schrijf(opdracht, over: h.tekst, meld: meld)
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

    /// Voz weg uit het geheugen, dan Ministral openen. Lukt dat niet, dan stopt de bij met de reden.
    private func maakPlaats(_ meld: @escaping Meld) async throws {
        modellen.transcribeerder.laatLos()
        meld("Ministral openen", nil)
        try await Ministral.gedeeld.haalOp { _, _ in }
    }

    private func vraagAkkoord(_ h: Honing, naar: String, opdracht: String?) async throws -> (honing: Honing, geplakt: String?) {
        let akkoord = await withCheckedContinuation { c in
            antwoord = c
            verzending = Verzending(naar: naar, opdracht: opdracht, honing: h)
        }
        guard let akkoord else { throw Fout(opdracht == nil ? "Niet verstuurd." : "Nog geen antwoord geplakt. Je kunt later verder.") }
        return akkoord
    }

    private static func woorden(_ tekst: String) -> String { "\(tekst.split(whereSeparator: \.isWhitespace).count) woorden" }

    static func uitleg(_ fout: any Error) -> String {
        let geenVerbinding = "Geen verbinding. Controleer je internet en probeer het opnieuw."
        if fout is URLError { return geenVerbinding }
        if case ModelStoreError.unreachable = fout { return geenVerbinding }
        return Transcribeerder.uitleg(fout) ?? fout.localizedDescription
    }
}
