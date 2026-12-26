import Foundation
import Testing
@testable import Hummingbees

struct SchonerTests {
    private func verberg(_ tekst: String, _ vondsten: [(String, String)] = [], sleutel: Data = Data("vast".utf8)) -> Honing {
        let ns = tekst as NSString
        let v = Schoner.metRegels(tekst) + vondsten.map { Vondst(plek: ns.range(of: $0.0), label: $0.1) }
        return Schoner.verberg(v, in: Honing(invoer: .tekst(tekst), tekst: tekst, sleutel: sleutel))
    }

    @Test func heenEnTerugGeeftDezelfdeTekst() {
        let tekst = "Tom de Wit (BSN 123456782) mailt tom@voorbeeld.nl. Tom belt 06-12345678 over zaaknummer: Z-2026/0042, kenteken AB-12-CD 👍."
        let h = verberg(tekst, [("Tom", "VOORNAAM"), ("Wit", "ACHTERNAAM")])
        for geheim in ["Tom", "Wit", "123456782", "tom@voorbeeld.nl", "06-12345678", "Z-2026/0042", "AB-12-CD"] { #expect(!h.tekst.contains(geheim)) }
        #expect(h.tekst.contains("👍."))
        let terug = Schoner.zetTerug(h.tekst, codes: h.codes)
        #expect(terug.tekst == tekst)
        #expect(terug.ongebruikt.isEmpty && terug.onbekend.isEmpty)
    }

    @Test func dezelfdeNaamKrijgtDezelfdeCode() {
        let h = verberg("Anna belt. Later mailt Anna. Annabel niet.", [("Anna", "VOORNAAM")])
        #expect(h.codes.count == 1)
        #expect(h.tekst == "\(h.codes[0].tekst) belt. Later mailt \(h.codes[0].tekst). Annabel niet.")
    }

    @Test func eenAndereSleutelGeeftEenAndereHash() {
        #expect(verberg("Anna", [("Anna", "VOORNAAM")]).tekst != verberg("Anna", [("Anna", "VOORNAAM")], sleutel: Data("anders".utf8)).tekst)
        #expect(Schoner.nieuweSleutel() != Schoner.nieuweSleutel())
    }

    @Test func ongeldigeNummersBlijvenStaan() {
        for tekst in ["Order 123456789 is klaar.", "NL00 ABNA 1417 1643 00", "In 2026 of 1234 stuks"] { #expect(verberg(tekst).codes.isEmpty, "\(tekst)") }
        #expect(verberg("NL91 ABNA 0417 1643 00").codes.map(\.label) == ["IBAN"])
    }

    @Test func eigenNamenlijstWerktZonderModel() {
        let tekst = "Volgens jansen klopt het. Jansens niet."
        let h = Schoner.verberg(Schoner.metWoorden(["Jansen", " "], in: tekst), in: Honing(invoer: .tekst(tekst), tekst: tekst))
        #expect(h.codes.map(\.origineel) == ["jansen"])
        #expect(h.tekst.hasSuffix("Jansens niet."))
    }

    @Test func eenRommeligTaalmodelMagHakenEnHoofdlettersVergeten() {
        let codes = [Code(label: "VOORNAAM", hash: "7F3A", origineel: "Anna"), Code(label: "PLAATS", hash: "09BC", origineel: "Ede")]
        let terug = Schoner.zetTerug("voornaam-7f3a en [Voornaam-7F3A] zagen [VOORNAAM-0000].", codes: codes)
        #expect(terug.tekst == "Anna en Anna zagen [VOORNAAM-0000].")
        #expect(terug.teruggezet == 2)
        #expect(terug.ongebruikt.map(\.origineel) == ["Ede"])
        #expect(terug.onbekend == ["[VOORNAAM-0000]"])
    }

    @Test func redactPaktSomsTeVeelMee() {
        #expect(verberg("Ik zag Tom de hele dag", [("Tom de hele dag", "VOORNAAM")]).codes.map(\.origineel) == ["Tom"])
        #expect(verberg("Dag Tom. Tom lacht", [("Tom. Tom", "VOORNAAM")]).codes.map(\.origineel) == ["Tom"])
    }

    @Test func stukkenKnippenNooitInEenCode() {
        let zin = "Hier vertelt [VOORNAAM-7F3A] iets over [PLAATS-09BC] en de begroting. "
        for tekst in [String(repeating: zin, count: 100), String(repeating: "[VOORNAAM-7F3A] ", count: 400)] {
            let delen = stukken(tekst, hooguit: 500)
            #expect(delen.count > 5 && delen.allSatisfy { $0.count <= 500 })
            #expect(delen.joined(separator: " ") == tekst.trimmingCharacters(in: .whitespaces))
        }
        #expect(stukken("  kort ", hooguit: 500) == ["kort"])
    }

    @Test func antwoordVanClaudeLezen() throws {
        let goed = #"{"content":[{"type":"thinking","thinking":""},{"type":"text","text":"Klaar"}],"stop_reason":"end_turn"}"#
        #expect(try ClaudeSchrijver.lees(Data(goed.utf8), status: 200) == "Klaar")
        let afgekapt = goed.replacing("end_turn", with: "max_tokens")
        #expect(throws: Fout.self) { try ClaudeSchrijver.lees(Data(afgekapt.utf8), status: 200) }
        #expect(throws: Fout("Claude meldt: vol")) { try ClaudeSchrijver.lees(Data(#"{"error":{"message":"vol"}}"#.utf8), status: 529) }
    }
}
