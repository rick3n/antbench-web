import Testing
@testable import Hummingbees

struct GesprekTests {
    /// Eén woord per halve seconde.
    private func woorden(_ tekst: String, vanaf: Double = 0) -> [Woord] {
        tekst.split(separator: " ").enumerated().map { Woord(tekst: String($1), start: vanaf + Double($0) / 2, eind: vanaf + Double($0) / 2 + 0.4) }
    }

    @Test func eenZinHoortBijWieHetLangstSpreekt() {
        let w = woorden("Hoe gaat het nu? Het gaat goed. Mooi zo.")
        // De tweede beurt begint iets te vroeg en eindigt iets te laat.
        let b = [Beurt(start: 0, eind: 1.7, spreker: 0), Beurt(start: 1.7, eind: 3.7, spreker: 1), Beurt(start: 3.7, eind: 5, spreker: 0)]
        let blokken = Gesprek.blokken(w, beurten: b)
        #expect(blokken.map(\.spreker) == [0, 1, 0])
        #expect(Gesprek.tekst(blokken) == "[00:00] Spreker A: Hoe gaat het nu?\n\n[00:02] Spreker B: Het gaat goed.\n\n[00:03] Spreker A: Mooi zo.")
    }

    @Test func langeBeurtenWordenGeknipt() {
        let w = woorden(Array(repeating: "Dit is een zin van zeven woorden.", count: 20).joined(separator: " "))
        let blokken = Gesprek.blokken(w, beurten: [Beurt(start: 0, eind: 100, spreker: 0)])
        #expect(blokken.count == 4)
        #expect(blokken.map(\.tekst).joined(separator: " ") == w.map(\.tekst).joined(separator: " "))
    }

    @Test func zonderSprekersOfWoorden() {
        #expect(Gesprek.blokken([], beurten: []).isEmpty)
        #expect(Gesprek.tekst(Gesprek.blokken(woorden("Hallo daar."), beurten: [])) == "[00:00] Hallo daar.")
        #expect(Gesprek.tijd(4745) == "1:19:05")
    }

    @Test func namenVoorSprekers() {
        #expect(Gesprek.metNamen("Spreker A vraagt spreker B. Sprekers AB en Spreker C blijven.", [0: "Sandra", 1: "Tom"])
            == "Sandra vraagt Tom. Sprekers AB en Spreker C blijven.")
    }
}
