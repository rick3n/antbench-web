import Foundation

/// Het taalmodel van vlam.ai (SSC-ICT) voor de Rijksoverheid. De API heeft het formaat van OpenAI; adres, model en sleutel
/// krijg je bij de toegang en zijn niet openbaar. Alleen de tekst met codes gaat weg.
struct VlamSchrijver: Schrijver {
    let naam = "VLAM"
    let verlaatToestel = true
    let adres: URL
    let model: String
    let sleutel: String
    var sessie = URLSession(configuration: .ephemeral)

    private struct Vraag: Encodable {
        struct Bericht: Encodable { let role: String; let content: String }
        let model: String
        let messages: [Bericht]
    }
    private struct Antwoord: Decodable {
        struct Keuze: Decodable {
            struct Bericht: Decodable { let content: String? }
            let message: Bericht
            let finish_reason: String?
        }
        let choices: [Keuze]
    }

    init(adres: String, model: String, sleutel: String) throws {
        let kaal = adres.trimmingCharacters(in: .whitespacesAndNewlines.union(.init(charactersIn: "/")))
        let model = model.trimmingCharacters(in: .whitespacesAndNewlines), sleutel = sleutel.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !kaal.isEmpty, !model.isEmpty, !sleutel.isEmpty else {
            throw Fout("VLAM is nog niet ingesteld. Vul bij Instellingen het adres, het model en de sleutel in die je bij de toegang kreeg.")
        }
        guard let url = URL(string: kaal), url.scheme == "https", url.host() != nil else { throw Fout("Het adres van VLAM moet met https:// beginnen.") }
        self.adres = url.path.hasSuffix("/chat/completions") ? url : url.appending(path: "chat/completions")
        self.model = model
        self.sleutel = sleutel
    }

    func schrijf(_ opdracht: Opdracht, over tekst: String, meld: @escaping Meld) async throws -> String {
        var verzoek = URLRequest(url: adres, timeoutInterval: 600)
        verzoek.httpMethod = "POST"
        verzoek.setValue("application/json", forHTTPHeaderField: "content-type")
        verzoek.setValue("Bearer \(sleutel)", forHTTPHeaderField: "authorization")
        verzoek.httpBody = try JSONEncoder().encode(Vraag(model: model, messages: [
            .init(role: "system", content: opdracht.heel), .init(role: "user", content: "<tekst>\n\(tekst)\n</tekst>"),
        ]))
        let (data, reactie) = try await sessie.data(for: verzoek)
        return try Self.lees(data, status: (reactie as? HTTPURLResponse)?.statusCode ?? 0)
    }

    static func lees(_ data: Data, status: Int) throws -> String {
        switch status {
        case 200: break
        case 401, 403: throw Fout("VLAM accepteert de sleutel niet. Controleer hem bij Instellingen.")
        case 404: throw Fout("VLAM kent dit adres of model niet. Controleer het bij Instellingen.")
        default: throw Fout("VLAM meldt foutcode \(status).")
        }
        guard let keuze = (try? JSONDecoder().decode(Antwoord.self, from: data))?.choices.first else { throw Fout("Het antwoord van VLAM is niet te lezen.") }
        guard keuze.finish_reason != "length" else { throw Fout("Het antwoord van VLAM werd te lang en is afgekapt. Probeer een korter stuk.") }
        let tekst = (keuze.message.content ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !tekst.isEmpty else { throw Fout("VLAM gaf geen tekst terug.") }
        return tekst
    }
}
