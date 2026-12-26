import SwiftUI
import Testing
import UIKit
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

    private func korf(_ schrijver: NepSchrijver) -> Korf {
        let instellingen = Instellingen()
        instellingen.namenlijst = ""
        return Korf(instellingen: instellingen) { schrijver }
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

    @Test(.enabled(if: opname != nil), .timeLimit(.minutes(30)))
    func opnameNaarVerslag() async throws {
        let schrijver = NepSchrijver(), korf = korf(schrijver)
        korf.kies(.opnameVerslag)
        korf.start(.opname(URL(filePath: try #require(Self.opname))))
        await korf.wacht()
        try #require(korf.isKlaar, "\(korf.stappen)")
        let verstuurd = try #require(await schrijver.gekregen.first), uitkomst = try #require(korf.honing)
        print("naar het taalmodel: \(verstuurd)\nuitkomst: \(uitkomst.tekst)\ncodes: \(uitkomst.codes)")
        #expect(!uitkomst.codes.isEmpty)
        #expect(!verstuurd.contains("Jansen"))
        #expect(uitkomst.tekst.contains("Jansen"))
        #expect(uitkomst.tekst.hasSuffix(korf.stappen[0].tekst))
        await leg(korf, vast: "opname")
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

    /// Schermafdrukken om na te kijken, alleen als SCHERMEN een map aanwijst.
    private func leg(_ korf: Korf, vast naam: String) async {
        guard let map = Self.schermen, let route = korf.route,
              let toneel = UIApplication.shared.connectedScenes.first as? UIWindowScene else { return }
        for (deel, pad) in [("begin", []), (naam, [route])] {
            let venster = UIWindow(windowScene: toneel)
            venster.rootViewController = UIHostingController(rootView: HoofdScherm(korf: korf, pad: .constant(pad)))
            venster.makeKeyAndVisible()
            try? await Task.sleep(for: .seconds(3))
            let beeld = UIGraphicsImageRenderer(bounds: venster.bounds).pngData { _ in venster.drawHierarchy(in: venster.bounds, afterScreenUpdates: true) }
            try? beeld.write(to: URL(filePath: map).appending(path: "\(deel).png"))
            venster.isHidden = true
        }
    }
}
