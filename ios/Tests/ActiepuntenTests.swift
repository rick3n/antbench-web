import Foundation
import Testing
@testable import Hummingbees

struct ActiepuntenTests {
    private let blokken = [
        Blok(start: 0, spreker: 0, tekst: "Goedemorgen. Wanneer kunnen we de cijfers verwachten?"),
        Blok(start: 21, spreker: 1, tekst: "Ik verwacht ze dinsdag. Dan stuur ik iedereen de begroting toe."),
    ]

    @Test func antwoordVanHetModelMetBewijs() {
        let punten = Actiepunten.lees("""
            wie | wat | wanneer | letterlijke zin
            - Spreker B | Begroting rondsturen | dinsdag | "Dan stuur ik iedereen de begroting toe."
            | Spreker A | Taart bakken | - | Ik bak morgen een taart. |
            zomaar een regel
            geen
            """, in: blokken)
        #expect(punten == [
            Actiepunt(wie: "Spreker B", wat: "Begroting rondsturen", wanneer: "dinsdag", start: 21),
            Actiepunt(wie: "Spreker A", wat: "Taart bakken", wanneer: nil, start: nil, bewezen: false),
        ])
        let tekst = Actiepunten.tekst(punten)
        #expect(tekst.hasPrefix("- **Spreker B:** Begroting rondsturen (dinsdag) · 00:21\n\n## Te controleren\n"))
        #expect(Gesprek.metNamen(tekst, [1: "Sandra"]).hasPrefix("- **Sandra:** "))
    }

    @Test func gemisteToezeggingEnBijnaLetterlijkeZin() async throws {
        let antwoord = "Spreker B | begroting sturen | - | Dan stuur ik iedereen begroting toe."
        let (punten, _, _) = try await Actiepunten.zoek(in: blokken + [Blok(start: 30, spreker: 0, tekst: "Dan plan ik daarna een afspraak.")], metTijd: true, vraag: { _ in antwoord }, meld: { _, _ in })
        #expect(punten == [
            Actiepunt(wie: "Spreker B", wat: "begroting sturen", wanneer: nil, start: 21),
            Actiepunt(wie: "Spreker A", wat: "Dan plan ik daarna een afspraak.", wanneer: nil, start: 30, gemist: true),
        ])
        #expect(Actiepunten.tekst(punten).contains("## Misschien ook"))
    }

    @Test func langGesprekInStukkenEnFoutValtTerugOpRegels() async throws {
        let lang = (0..<300).map { Blok(start: Double($0) * 20, spreker: $0 % 2, tekst: "Dit is zin nummer \($0) over de planning. Ik stuur stuk \($0) rond.") }
        let (punten, geweigerd, _) = try await Actiepunten.zoek(in: lang, metTijd: true, vraag: { tekst in
            #expect(tekst.count < 4000)
            if tekst.contains("[00:00]") { throw Fout("geweigerd") }
            return "geen"
        }, meld: { _, _ in })
        #expect(punten.first == Actiepunt(wie: "Spreker A", wat: "Ik stuur stuk 0 rond.", wanneer: nil, start: 0))
        #expect(geweigerd == 1)
        let geweigerdStuk = punten.filter { !$0.gemist }.count
        #expect(punten.count == 300 && geweigerdStuk > 10 && geweigerdStuk < 100)
        #expect(Actiepunten.tekst([]) == "Geen actiepunten gevonden.")
    }

    @Test func vlamInstellenEnLezen() throws {
        #expect(throws: Fout.self) { try VlamSchrijver(adres: "", model: "", sleutel: "") }
        #expect(throws: Fout.self) { try VlamSchrijver(adres: "http://vlam.voorbeeld.nl/v1", model: "m", sleutel: "s") }
        #expect(try VlamSchrijver(adres: " https://vlam.voorbeeld.nl/v1/ ", model: "m", sleutel: "s").adres.absoluteString == "https://vlam.voorbeeld.nl/v1/chat/completions")
        let goed = Data(#"{"choices":[{"message":{"role":"assistant","content":" Klaar. "},"finish_reason":"stop"}]}"#.utf8)
        #expect(try VlamSchrijver.lees(goed, status: 200) == "Klaar.")
        #expect(throws: Fout.self) { try VlamSchrijver.lees(goed, status: 401) }
        #expect(throws: Fout.self) { try VlamSchrijver.lees(Data("{}".utf8), status: 200) }
    }
}
