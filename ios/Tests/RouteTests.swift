import AVFoundation
import SwiftUI
import Testing
import UIKit
import UniformTypeIdentifiers
@testable import Hummingbees

/// Schrijft niets zelf, maar onthoudt wat hij kreeg en geeft het terug: zo is te zien wat een taalmodel te zien krijgt.
private actor NepSchrijver: Schrijver {
    nonisolated let naam = "Nepmodel"
    nonisolated let verlaatToestel: Bool
    private(set) var gekregen: [String] = []
    private var fouten: Int

    init(verlaatToestel: Bool = false, fouten: Int = 0) {
        self.verlaatToestel = verlaatToestel
        self.fouten = fouten
    }

    func schrijf(_ opdracht: Opdracht, over tekst: String, meld: @escaping Meld) async throws -> String {
        gekregen.append(tekst)
        if fouten > 0 { fouten -= 1; throw Fout("Nepfout") }
        return "## Samenvatting\n- \(tekst)"
    }
}

/// De hele routes, met de echte modellen voor spraak, tekstherkenning en namen. Alleen het taalmodel is nagebootst, want
/// dat is er niet in de simulator van GitHub. Zet het pad naar een Nederlandse opname in TEST_RUNNER_OPNAME.
@MainActor @Suite(.serialized)
struct RouteTests {
    nonisolated static let opname = ProcessInfo.processInfo.environment["OPNAME"]
    nonisolated static let schermen = ProcessInfo.processInfo.environment["SCHERMEN"]

    nonisolated static let gesprek = ProcessInfo.processInfo.environment["GESPREK"]
    nonisolated static let ministral = ProcessInfo.processInfo.environment["MINISTRAL"] == "1"
    nonisolated static let lang = ProcessInfo.processInfo.environment["LANG_GESPREK"]
    private let archief = Archief(map: .temporaryDirectory.appending(path: UUID().uuidString))

    private func korf(_ schrijver: any Schrijver) -> Korf {
        let instellingen = Instellingen()
        instellingen.namenlijst = ""
        return Korf(instellingen: instellingen, archief: archief) { schrijver }
    }

    @Test(.enabled(if: opname != nil), .timeLimit(.minutes(30)))
    func vijfKeerDezelfdeOpname() async throws {
        let korf = korf(NepSchrijver())
        korf.kies(Route.losseBijen[0])
        var eerste: String?
        for ronde in 1...5 {
            korf.start(.opname(URL(filePath: try #require(Self.opname))))
            await korf.wacht()
            try #require(korf.isKlaar, "ronde \(ronde): \(korf.stappen)")
            let tekst = try #require(korf.honing?.tekst)
            print("ronde \(ronde): \(tekst)")
            #expect(tekst.localizedCaseInsensitiveContains("vergadering"))
            if let eerste { #expect(tekst == eerste) } else { eerste = tekst }
        }
    }

    /// Twee stemmen om en om; de eerste begint en sluit af.
    @Test(.enabled(if: gesprek != nil), .timeLimit(.minutes(30)))
    func opnameNaarVerslag() async throws {
        let schrijver = NepSchrijver(), korf = korf(schrijver)
        korf.kies(.opnameVerslag)
        korf.start(.opname(URL(filePath: try #require(Self.gesprek))))
        await korf.wacht()
        try #require(korf.isKlaar, "\(korf.stappen)")
        let verstuurd = try #require(await schrijver.gekregen.first), uitkomst = try #require(korf.honing)
        print("naar het taalmodel: \(verstuurd)\nuitkomst: \(uitkomst.tekst)\ncodes: \(uitkomst.codes)")
        #expect(!uitkomst.codes.isEmpty)
        #expect(!verstuurd.contains("Jansen"))
        #expect(uitkomst.tekst.contains("Jansen"))
        #expect(uitkomst.tekst.hasSuffix(korf.stappen[1].tekst))
        #expect(uitkomst.blokken.map(\.spreker) == [0, 1, 0, 1])
        #expect(verstuurd.contains("[00:00] Spreker A: "))

        // Een naam voor een spreker staat in het transcript en gaat niet naar het taalmodel.
        korf.noem(0, "Sandra")
        #expect(korf.transcript.contains("] Sandra: ") && !korf.transcript.contains("Spreker A"))
        #expect(korf.honing?.tekst.contains("Sandra") == false)
        await leg(TranscriptScherm(korf: korf), als: "transcript")
        await leg(korf, vast: "opname")
    }

    @Test(.enabled(if: lang != nil), .timeLimit(.minutes(30)))
    func opnameVanEenUur() async throws {
        let korf = korf(NepSchrijver()), klok = ContinuousClock()
        korf.kies(.opnameTranscript)
        let duur = try await klok.measure {
            korf.start(.opname(URL(filePath: try #require(Self.lang))))
            await korf.wacht()
        }
        try #require(korf.isKlaar, "\(korf.stappen)")
        let blokken = try #require(korf.honing?.blokken)
        print("een uur: \(duur), \(korf.stappen.map(\.toestand)), \(blokken.count) blokken, laatste \(Gesprek.tijd(blokken[blokken.count - 1].start))")
        #expect(blokken[blokken.count - 1].start > 3600)
        #expect(Set(blokken.map(\.spreker)) == [0, 1])
        #expect(zip(blokken, blokken.dropFirst()).allSatisfy { $0.start < $1.start })
    }

    @Test(.enabled(if: gesprek != nil), .timeLimit(.minutes(10)))
    func opnameNaarActiepunten() async throws {
        let schrijver = NepSchrijver(), korf = korf(schrijver)
        korf.kies(.opnameActiepunten)
        korf.start(.opname(URL(filePath: try #require(Self.gesprek))))
        await korf.wacht()
        try #require(korf.isKlaar, "\(korf.stappen)")
        let tekst = try #require(korf.honing?.tekst)
        print("actiepunten: \(korf.stappen[2].toestand)\n\(tekst)")
        #expect(tekst.contains("**Spreker B:**") && tekst.contains("· 00:2"))
        #expect(await schrijver.gekregen.isEmpty)
        await leg(korf, vast: "actiepunten")
        await leg(InstellingenScherm(korf: korf), als: "instellingen")
        await leg(HoofdScherm(korf: korf, pad: .constant([.opnameActiepunten])), als: "donker", donker: true)
    }

    /// Een opname zoals Dictafoon die deelt: ruimtelijke audio in een .qta, of op een oudere iOS een .mov. Via het delen.
    @Test(.enabled(if: gesprek != nil), .timeLimit(.minutes(10)))
    func gedeeldeOpname() async throws {
        let bron = AVURLAsset(url: URL(filePath: try #require(Self.gesprek)))
        let export = try #require(AVAssetExportSession(asset: bron, presetName: AVAssetExportPresetPassthrough))
        let qta = AVFileType("com.apple.quicktime-audio"), soort = export.supportedFileTypes.contains(qta) ? qta : .mov
        let gedeeld = URL.temporaryDirectory.appending(path: "\(UUID())/Mahoniehout.\(soort == .mov ? "mov" : "qta")")
        try FileManager.default.createDirectory(at: gedeeld.deletingLastPathComponent(), withIntermediateDirectories: true)
        try await export.export(to: gedeeld, as: soort)
        let type = UTType("com.apple.quicktime-audio")
        print("gedeeld als \(soort.rawValue); qta is geluid: \(type?.conforms(to: .audio) == true); Voz leest het zelf: \((try? AVAudioFile(forReading: gedeeld)) != nil)")

        let korf = korf(NepSchrijver())
        korf.ontvang(gedeeld)
        await leg(HoofdScherm(korf: korf, pad: .constant([])), als: "binnen")
        korf.verwerkBinnen(.opnameTranscript)
        await korf.wacht()
        try #require(korf.isKlaar, "\(korf.stappen)")
        #expect(korf.binnen == nil && korf.stukken.first?.titel == "Mahoniehout")
        #expect(korf.honing?.tekst.contains("Jansen") == true)
        #expect(korf.opname?.pathExtension == "m4a")
    }

    /// Stopt de app tijdens het opnemen, dan is het bestand niet netjes gesloten.
    @Test func afgebrokenOpnameIsNogTeLezen() async throws {
        let map = URL.temporaryDirectory.appending(path: UUID().uuidString)
        try FileManager.default.createDirectory(at: map, withIntermediateDirectories: true)
        let open = map.appending(path: "open.caf"), over = map.appending(path: "over.caf")
        let bestand = try AVAudioFile(forWriting: open, settings: Recorder.vorm)
        let stuk = try #require(AVAudioPCMBuffer(pcmFormat: bestand.processingFormat, frameCapacity: 16000))
        stuk.frameLength = 16000
        for _ in 0..<60 { try bestand.write(from: stuk) }
        try FileManager.default.copyItem(at: open, to: over)
        let id = UUID(), naam = try await archief.neemOp(over, in: id)
        #expect(naam.hasSuffix("m4a"))
        let gered = archief.plek(id).appending(path: naam)
        let duur = try await AVURLAsset(url: gered).load(.duration).seconds
        #expect(duur > 55)
        withExtendedLifetime(bestand) {}
    }

    /// Kopiëren naar de Claude-app, de app sluiten, later terugkomen via het archief en het antwoord plakken.
    @Test(.timeLimit(.minutes(10)))
    func viaDeClaudeApp() async throws {
        let eerst = korf(ClaudeApp())
        eerst.kies(.scanVerbeterd)
        eerst.start(.scans([Self.brief]))
        try await wachtOpVraag(eerst)
        eerst.verbergOok("vergunning")
        let pakket = try #require(eerst.verzending?.pakket)
        #expect(pakket.hasPrefix(Opdracht.verbeteren.heel))
        #expect(!pakket.contains("Jansen") && !pakket.contains("vergunning"))
        await leg(VerzendScherm(korf: eerst), als: "claude")

        let later = korf(ClaudeApp())
        let stuk = try #require(later.stukken.first)
        #expect(later.open(stuk) && !later.isKlaar)
        later.hervat()
        try await wachtOpVraag(later)
        #expect(later.verzending?.pakket == pakket)
        later.plak(pakket)
        await later.wacht()
        #expect(later.isMislukt)
        later.hervat()
        try await wachtOpVraag(later)
        later.plak("Beste \(try #require(stuk.honing.codes.first { $0.origineel.contains("Jansen") }).tekst)")
        await later.wacht()
        #expect(later.isKlaar && later.honing?.tekst.contains("Jansen") == true)
        #expect(archief.alles().first?.honing.tekst == later.honing?.tekst)
        later.verwijder(stuk.id)
        #expect(archief.alles().isEmpty && later.stukken.isEmpty)
        eerst.stop()
    }

    @Test(.timeLimit(.minutes(30)))
    func scanNaarNetteTekst() async throws {
        let schrijver = NepSchrijver(), korf = korf(schrijver)
        korf.kies(.scanVerbeterd)
        korf.start(.scans([Self.brief]))
        await korf.wacht()
        try #require(korf.isKlaar, "\(korf.stappen)")
        let verstuurd = try #require(await schrijver.gekregen.first), uitkomst = try #require(korf.honing)
        print("gelezen: \(korf.stappen[0].tekst)\nnaar het taalmodel: \(verstuurd)\nuitkomst: \(uitkomst.tekst)")
        for geheim in ["Jansen", "123456782", "1234 AB", "NL91"] {
            #expect(korf.stappen[0].tekst.contains(geheim))
            #expect(!verstuurd.contains(geheim))
            #expect(uitkomst.tekst.contains(geheim))
        }
        await leg(korf, vast: "scan")
    }

    @Test(.timeLimit(.minutes(10)))
    func naarEenServerAlleenNaAkkoord() async throws {
        let schrijver = NepSchrijver(verlaatToestel: true, fouten: 1), korf = korf(schrijver)
        korf.kies(.scanVerbeterd)
        korf.start(.scans([Self.brief]))
        try await wachtOpVraag(korf)
        #expect(await schrijver.gekregen.isEmpty)
        korf.beantwoord(nil)
        await korf.wacht()
        #expect(korf.isMislukt)
        #expect(await schrijver.gekregen.isEmpty)

        // Opnieuw, nu met een extra woord verborgen en een fout bij het taalmodel; daarna verder waar hij was.
        korf.hervat()
        try await wachtOpVraag(korf)
        korf.verbergOok("vergunning")
        korf.verstuur()
        await korf.wacht()
        #expect(korf.isMislukt)
        korf.hervat()
        try await wachtOpVraag(korf)
        korf.verstuur()
        await korf.wacht()
        #expect(korf.isKlaar)
        let gekregen = await schrijver.gekregen
        #expect(gekregen.count == 2)
        #expect(gekregen.allSatisfy { !$0.contains("vergunning") })
        #expect(korf.honing?.tekst.contains("vergunning") == true)
    }

    @Test(.timeLimit(.minutes(10)))
    func modelLadenEnVerwijderen() async throws {
        let modellen = Modellen()
        modellen.laad([.redact])
        await modellen.wacht()
        #expect(modellen.stand(.redact) == .klaar && LokaalModel.redact.staatKlaar)
        await modellen.verwijder(.redact)
        #expect(modellen.stand(.redact) == .weg && !FileManager.default.fileExists(atPath: LokaalModel.redact.map.path))
        modellen.laad([.who, .redact])
        modellen.stop()
        await modellen.wacht()
        #expect(!modellen.isBezig && modellen.stand(.redact) == .weg)
    }

    /// Het echte taalmodel, in de simulator op de processor. Wat het schrijft staat in het log; een oordeel daarover is aan de lezer.
    @Test(.enabled(if: gesprek != nil && ministral), .timeLimit(.minutes(40)))
    func ministralSchrijftOpHetToestel() async throws {
        let instellingen = Instellingen(), vorige = instellingen.keuze, klok = ContinuousClock()
        defer { instellingen.keuze = vorige }
        instellingen.namenlijst = ""
        instellingen.keuze = .ministral
        #expect(throws: Fout.self) { try instellingen.schrijver() }
        let korf = Korf(instellingen: instellingen, archief: archief)
        let ophalen = await klok.measure { korf.modellen.laad([.ministral]); await korf.modellen.wacht() }
        print("ministral ophalen: \(ophalen), \(korf.modellen.stand(.ministral))")
        try #require(korf.modellen.stand(.ministral) == .klaar)
        let proef = "[00:02] Spreker A: Ik verwacht ze dinsdag, dan stuur ik iedereen de begroting toe.\n[00:09] Spreker B: Goed. Hoe is het weer daar?"
        print("ministral kaal: \(try await Ministral.gedeeld.vraag(Actiepunten.opdracht, proef))\nministral einde")
        for route in [Route.opnameActiepunten, .opnameVerslag] {
            korf.kies(route)
            let duur = try await klok.measure {
                korf.start(.opname(URL(filePath: try #require(Self.gesprek))))
                await korf.wacht()
            }
            print("ministral \(route.id): \(duur)\n\(korf.stappen.map(\.toestand))\n\(korf.stappen.map(\.tekst).suffix(2).joined(separator: "\n---\n"))\nministral einde")
            #expect(korf.isKlaar)
        }
        korf.modellen.ververs()
        await leg(NavigationStack { Form { ModellenVak(modellen: korf.modellen, opSlot: false) }.opRaat() }, als: "modellen")
        await korf.modellen.verwijder(.ministral)
        #expect(korf.modellen.stand(.ministral) == .weg)
    }

    /// Alleen om na te kijken; op GitHub ook op een iPad.
    @Test(.enabled(if: schermen != nil)) func beginschermInBeeld() async {
        let korf = korf(NepSchrijver())
        await leg(HoofdScherm(korf: korf, pad: .constant([])), als: "begin")
        await leg(HoofdScherm(korf: korf, pad: .constant([])), als: "begin-donker", donker: true)
    }

    @Test func onleesbaarBestandGeeftEenMelding() async {
        let korf = korf(NepSchrijver())
        korf.kies(.opnameVerslag)
        korf.start(.opname(URL(filePath: "/bestaat/niet.m4a")))
        await korf.wacht()
        #expect(korf.isMislukt && !korf.isBezig)
    }

    private func wachtOpVraag(_ korf: Korf) async throws {
        for _ in 0..<3000 where korf.verzending == nil && korf.isBezig { try await Task.sleep(for: .milliseconds(100)) }
        try #require(korf.verzending != nil, "\(korf.stappen)")
    }

    private static var brief: Data {
        let maat = CGSize(width: 1240, height: 1000)
        return UIGraphicsImageRenderer(size: maat).jpegData(withCompressionQuality: 0.8) { vel in
            UIColor.white.setFill()
            vel.fill(CGRect(origin: .zero, size: maat))
            let tekst = """
                Geachte mevrouw Jansen,

                Wij hebben uw aanvraag voor een vergunning ontvangen.
                Uw adres is Kerkstraat 12, 1234 AB Utrecht.
                Uw burgerservicenummer is 123456782.
                Het bedrag komt op rekening NL91 ABNA 0417 1643 00.

                Met vriendelijke groet,
                Pieter de Vries
                """
            tekst.draw(in: CGRect(x: 80, y: 80, width: 1080, height: 840), withAttributes: [.font: UIFont.systemFont(ofSize: 36)])
        }
    }

    private func leg(_ korf: Korf, vast naam: String) async {
        guard let route = korf.route else { return }
        await leg(HoofdScherm(korf: korf, pad: .constant([])), als: "begin")
        await leg(HoofdScherm(korf: korf, pad: .constant([route])), als: naam)
    }

    /// Schermafdruk om na te kijken, alleen als SCHERMEN een map aanwijst.
    private func leg(_ scherm: some View, als naam: String, donker: Bool = false) async {
        guard let map = Self.schermen, let toneel = UIApplication.shared.connectedScenes.first as? UIWindowScene else { return }
        let venster = UIWindow(windowScene: toneel)
        venster.rootViewController = UIHostingController(rootView: scherm.fontDesign(.rounded))
        if donker { venster.overrideUserInterfaceStyle = .dark }
        venster.makeKeyAndVisible()
        try? await Task.sleep(for: .seconds(3))
        let beeld = UIGraphicsImageRenderer(bounds: venster.bounds).pngData { _ in venster.drawHierarchy(in: venster.bounds, afterScreenUpdates: true) }
        try? beeld.write(to: URL(filePath: map).appending(path: "\(UIDevice.current.userInterfaceIdiom == .pad ? "ipad-" : "")\(naam).png"))
        venster.isHidden = true
    }
}
