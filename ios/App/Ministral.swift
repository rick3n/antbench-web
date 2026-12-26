import Foundation
import LLM

/// Ministral 3 3B van Mistral AI (Apache 2.0), door Desert Ant klein gemaakt voor de telefoon. Er is er hooguit één geladen.
actor Ministral {
    static let gedeeld = Ministral()

    /// Tokens voor opdracht, tekst en antwoord samen. Een groter venster kost ruim 100 MB geheugen per 1000 tokens.
    private static let venster = 4096
    private var sessie: LLMSession?

    /// Haalt het model op als dat nog niet is gebeurd en opent het.
    func haalOp(_ meld: @escaping Meld) async throws { _ = try await open(meld) }

    func laatLos() { sessie = nil }

    private func open(_ meld: @escaping Meld) async throws -> LLMSession {
        if let sessie { return sessie }
        let klaar = LokaalModel.ministral.staatKlaar
        await meld(klaar ? "Openen" : "Ophalen", klaar ? nil : 0)
        do {
            let model = try await LLM.load(.ministral3_3B, context: Self.venster, cacheRoot: LokaalModel.ministral.map.path) { voortgang in
                let deel = voortgang.fraction
                Task { @MainActor in meld(deel < 1 ? "Ophalen" : "Openen", deel < 1 ? deel : nil) }
            }
            let nieuw = try model.session()
            sessie = nieuw
            return nieuw
        } catch LLMError.incompatibleHardware(let reden) {
            throw Fout("Ministral past niet op dit toestel: te weinig geheugen of vrije ruimte. (\(reden))")
        }
    }

    /// Past een stuk of het antwoord niet, dan in twee helften.
    func vraag(_ opdracht: String, _ tekst: String) async throws -> String {
        try Task.checkCancellation()
        let sessie = try await open { _, _ in }
        func tokens(_ s: String) -> Int { sessie.tokenizer?.encode(s).count ?? s.count / 2 }
        let ruimte = min(1800, Self.venster - tokens(opdracht) - tokens(tekst) - 64)
        if ruimte >= 600 || tekst.count <= 800 {
            var uit = ""
            do {
                for try await stukje in sessie.stream([.system(opdracht), .user("<tekst>\n\(tekst)\n</tekst>")], options: LLMOptions(maxTokens: max(ruimte, 200))) { uit += stukje }
            } catch let fout as LLMError {
                // iOS geeft een app op de achtergrond geen rekentijd op de grafische chip.
                laatLos()
                throw Fout("Ministral is gestopt. Houd Hummingbees open terwijl hij schrijft en probeer het opnieuw. (\(fout.description))")
            }
            try Task.checkCancellation()
            // Zo lang als mag betekent afgekapt. Bij een kort stuk is het een model dat zichzelf herhaalt.
            if tokens(uit) < ruimte - 8 {
                return uit.replacing(#/</?tekst>/#, with: "").trimmingCharacters(in: .whitespacesAndNewlines)
            }
            guard tekst.count > 800 else { throw Fout("Ministral kwam niet uit deze tekst. Kies een ander taalmodel bij Instellingen.") }
        }
        var delen: [String] = []
        for deel in stukken(tekst, hooguit: tekst.count / 2 + 1) { delen.append(try await vraag(opdracht, deel)) }
        return delen.joined(separator: "\n\n")
    }
}

struct MinistralSchrijver: LokaleSchrijver {
    let naam = "Ministral"
    func vraag(_ opdracht: String, _ tekst: String) async throws -> String { try await Ministral.gedeeld.vraag(opdracht, tekst) }
}
