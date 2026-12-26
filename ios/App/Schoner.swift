import CryptoKit
import Foundation

/// Een persoonsgegeven en de code die ervoor in de plaats komt, bijvoorbeeld [VOORNAAM-7F3A].
struct Code: Codable, Equatable, Sendable, Identifiable {
    let label: String
    let hash: String
    let origineel: String
    var id: String { "\(label)-\(hash)" }
    var tekst: String { "[\(id)]" }
}

/// Een plek in de tekst met een persoonsgegeven, in UTF-16-posities.
struct Vondst: Equatable, Sendable {
    let plek: NSRange
    let label: String
}

/// Persoonsgegevens vervangen door codes en later terugzetten. Zonder model: Redact levert zijn vondsten aan.
enum Schoner {
    static let labels = ["VOORNAAM", "ACHTERNAAM", "NAAM", "STRAAT", "HUISNUMMER", "TOEVOEGING", "PLAATS", "PROVINCIE", "POSTCODE",
                         "EMAIL", "TELEFOON", "CREDITCARD", "REKENING", "BANKCODE", "IPADRES", "WEBADRES", "IDNUMMER", "PASPOORT",
                         "RIJBEWIJS", "BELASTINGNUMMER", "BSN", "IMEI", "ORGANISATIE", "IBAN", "KENTEKEN", "DATUM", "ZAAKNUMMER"]

    static func nieuweSleutel() -> Data { SymmetricKey(size: .bits256).withUnsafeBytes { Data($0) } }

    // MARK: Zoeken met vaste regels

    /// Dezelfde regels als in de webstudio (src/ketting/eigenlabels.js). Een eerdere regel gaat voor.
    private static let regels: [(label: String, patroon: String, groep: Int, hoofdletters: Bool, klopt: @Sendable (String) -> Bool)] = [
        ("BSN", #"(?<![\p{L}\p{N}])(?:\d{3}[ .]?\d{2}[ .]?\d{2}[ .]?\d{2}|\d{4}[ .]?\d{2}[ .]?\d{3})(?![\p{L}\p{N}])"#, 0, true, elfproef),
        ("IBAN", #"(?<![\p{L}\p{N}])[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?(?![\p{L}\p{N}])"#, 0, true, ibanKlopt),
        ("KENTEKEN", #"(?<![\p{L}\p{N}-])(?:[A-Z]{2}-\d{2}-\d{2}|\d{2}-\d{2}-[A-Z]{2}|\d{2}-[A-Z]{2}-\d{2}|[A-Z]{2}-\d{2}-[A-Z]{2}|[A-Z]{2}-[A-Z]{2}-\d{2}|\d{2}-[A-Z]{2}-[A-Z]{2}|\d{2}-[A-Z]{3}-\d|\d-[A-Z]{3}-\d{2}|[A-Z]{2}-\d{3}-[A-Z]|[A-Z]-\d{3}-[A-Z]{2}|[A-Z]{3}-\d{2}-[A-Z]|[A-Z]-\d{2}-[A-Z]{3}|\d-[A-Z]{2}-\d{3}|\d{3}-[A-Z]{2}-\d)(?![\p{L}\p{N}-])"#, 0, true, { _ in true }),
        ("POSTCODE", #"(?<![\p{L}\p{N}])[1-9]\d{3} ?(?!SA|SD|SS)[A-Z]{2}(?![\p{L}\p{N}])"#, 0, true, { _ in true }),
        ("EMAIL", #"(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[A-Za-z]{2,}(?![\p{L}\p{N}])"#, 0, true, { _ in true }),
        ("DATUM", #"(?<![\p{L}\p{N}\-/.])(?:0?[1-9]|[12]\d|3[01])([-/.])(?:0?[1-9]|1[0-2])\1(?:\d{4}|\d{2})(?![\p{L}\p{N}\-/]|\.\d)"#, 0, true, { _ in true }),
        ("ZAAKNUMMER", #"\b(?:(?:zaak|dossier|klant|cliënt|client|referentie)(?:nummer|nr\.?)|kenmerk)\s*:?\s*([A-Z0-9](?=[A-Z0-9./-]*\d)[A-Z0-9./-]{2,}[A-Z0-9])"#, 1, false, { _ in true }),
        ("TELEFOON", #"(?<![\p{L}\p{N}+])(?:\+31|0031|0)(?:[ -]?\(?0?\)?[ -]?)?(?:\d[ -]?){8}\d(?![\p{L}\p{N}])"#, 0, true, { $0.filter(\.isNumber).count >= 10 }),
    ]

    @Sendable static func elfproef(_ tekst: String) -> Bool {
        let c = tekst.compactMap(\.wholeNumberValue)
        guard c.count == 9, c.contains(where: { $0 != 0 }) else { return false }
        let som = (0..<8).reduce(0) { $0 + c[$1] * (9 - $1) }
        return (som - c[8]) % 11 == 0
    }

    @Sendable static func ibanKlopt(_ tekst: String) -> Bool {
        let t = tekst.filter { !$0.isWhitespace }.uppercased()
        guard (15...34).contains(t.count) else { return false }
        var rest = 0
        for teken in t.dropFirst(4) + t.prefix(4) {
            guard let w = Int(String(teken), radix: 36) else { return false }
            rest = (rest * (w > 9 ? 100 : 10) + w) % 97
        }
        return rest == 1
    }

    static func metRegels(_ tekst: String) -> [Vondst] {
        let ns = tekst as NSString
        var uit: [Vondst] = []
        for regel in regels {
            for plek in plekken(regel.patroon, in: tekst, groep: regel.groep, hoofdletters: regel.hoofdletters)
            where regel.klopt(ns.substring(with: plek)) && !uit.contains(where: { raakt($0.plek, plek) }) {
                uit.append(Vondst(plek: plek, label: regel.label))
            }
        }
        return uit
    }

    /// Woorden die altijd verborgen moeten worden, zoals namen van deelnemers. Hoofdletters maken niet uit.
    static func metWoorden(_ woorden: [String], in tekst: String) -> [Vondst] {
        woorden.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { $0.count >= 2 }
            .sorted { $0.count > $1.count }
            .flatMap { woord in heleWoorden(woord, in: tekst, hoofdletters: false).map { Vondst(plek: $0, label: "NAAM") } }
    }

    // MARK: Vervangen

    /// Vervangt de vondsten door codes. Bij overlap wint de eerste in de lijst. Dezelfde naam krijgt overal dezelfde
    /// code, ook op plekken die niet als vondst zijn aangeleverd. Codes die al in de tekst staan blijven staan.
    static func verberg(_ vondsten: [Vondst], in honing: Honing) -> Honing {
        var honing = honing
        if honing.sleutel.isEmpty { honing.sleutel = nieuweSleutel() }
        let tekst = honing.tekst, ns = tekst as NSString
        let bezet = plekken(codePatroon(labels), in: tekst)
        var gekozen: [Vondst] = []
        func kies(_ v: Vondst) {
            guard v.plek.length > 0, NSMaxRange(v.plek) <= ns.length,
                  !bezet.contains(where: { raakt($0, v.plek) }), !gekozen.contains(where: { raakt($0.plek, v.plek) }) else { return }
            gekozen.append(v)
        }
        vondsten.flatMap { netjes($0, in: ns) }.forEach(kies)
        // Een model mist soms een latere vindplaats van iets wat het eerder wél vond. Losse huisnummers niet: "123" kan van alles zijn.
        for v in gekozen where v.label != "HUISNUMMER" && v.plek.length >= 3 {
            heleWoorden(ns.substring(with: v.plek), in: tekst, hoofdletters: true).forEach { kies(Vondst(plek: $0, label: v.label)) }
        }

        var uit = "", vanaf = 0
        for v in gekozen.sorted(by: { $0.plek.location < $1.plek.location }) {
            let code = code(voor: ns.substring(with: v.plek), label: v.label, in: &honing)
            uit += ns.substring(with: NSRange(location: vanaf, length: v.plek.location - vanaf)) + code.tekst
            vanaf = NSMaxRange(v.plek)
        }
        honing.tekst = uit + ns.substring(from: vanaf)
        return honing
    }

    /// De code is het begin van een HMAC-SHA256 over het gegeven, met de sleutel van dit stuk. Een gewone hash van een
    /// naam is met een namenlijst zo terug te rekenen; met een geheime sleutel niet.
    private static func code(voor origineel: String, label: String, in honing: inout Honing) -> Code {
        let gelijk = gelijkgemaakt(origineel)
        if let al = honing.codes.first(where: { $0.label == label && gelijkgemaakt($0.origineel) == gelijk }) { return al }
        let mac = HMAC<SHA256>.authenticationCode(for: Data("\(label)|\(gelijk)".utf8), using: SymmetricKey(data: honing.sleutel))
        let hex = mac.map { String(format: "%02X", $0) }.joined()
        var lengte = 4
        while honing.codes.contains(where: { $0.hash == hex.prefix(lengte) }) { lengte += 2 }
        let code = Code(label: label, hash: String(hex.prefix(lengte)), origineel: origineel)
        honing.codes.append(code)
        return code
    }

    private static func gelijkgemaakt(_ s: String) -> String {
        s.split(whereSeparator: \.isWhitespace).joined(separator: " ").lowercased()
    }

    /// Redact pakt soms een woord te veel mee ("Tom de") of twee keer dezelfde naam over een zinsgrens ("Tom. Tom").
    private static func netjes(_ v: Vondst, in ns: NSString) -> [Vondst] {
        guard v.label == "VOORNAAM" || v.label == "ACHTERNAAM", v.plek.length > 0, NSMaxRange(v.plek) <= ns.length else { return [v] }
        let s = ns.substring(with: v.plek)
        func deel(_ r: NSRange) -> Vondst { Vondst(plek: NSRange(location: v.plek.location + r.location, length: r.length), label: v.label) }
        if let m = try? NSRegularExpression(pattern: #"^(.+?)[.!?,;:]\s+(\1)$"#).firstMatch(in: s, range: NSRange(location: 0, length: v.plek.length)) {
            return [deel(m.range(at: 1)), deel(m.range(at: 2))]
        }
        if v.label == "VOORNAAM", let staart = plekken(#"(?<=\S)(?:\s+\p{Ll}[\p{Ll}']*)+$"#, in: s).first {
            return [deel(NSRange(location: 0, length: staart.location))]
        }
        return [v]
    }

    // MARK: Terugzetten

    struct Terug: Equatable, Sendable {
        var tekst: String
        var teruggezet = 0
        /// Gegevens die het taalmodel niet heeft overgenomen.
        var ongebruikt: [Code] = []
        /// Codes die het taalmodel zelf bedacht of verhaspelde; die blijven zichtbaar staan.
        var onbekend: [String] = []
    }

    /// Eén keer door de tekst, zodat een teruggezet gegeven nooit zelf weer als code wordt gelezen. Een taalmodel laat
    /// soms de haken weg of schrijft kleine letters; dat mag.
    static func zetTerug(_ tekst: String, codes: [Code]) -> Terug {
        let ns = tekst as NSString
        let perCode = Dictionary(codes.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        var terug = Terug(tekst: ""), gebruikt: Set<String> = [], vanaf = 0
        for plek in plekken(codePatroon(labels), in: tekst, hoofdletters: false) {
            let gevonden = ns.substring(with: plek)
            terug.tekst += ns.substring(with: NSRange(location: vanaf, length: plek.location - vanaf))
            if let code = perCode[gevonden.trimmingCharacters(in: CharacterSet(charactersIn: "[]")).uppercased()] {
                terug.tekst += code.origineel
                terug.teruggezet += 1
                gebruikt.insert(code.id)
            } else {
                terug.tekst += gevonden
                terug.onbekend.append(gevonden)
            }
            vanaf = NSMaxRange(plek)
        }
        terug.tekst += ns.substring(from: vanaf)
        terug.ongebruikt = codes.filter { !gebruikt.contains($0.id) }
        return terug
    }

    // MARK: Hulp

    private static func codePatroon(_ labels: [String]) -> String {
        #"\[(?:"# + labels.joined(separator: "|") + #")-[0-9A-F]{4,}\]|(?<![\p{L}\p{N}])(?:"# + labels.joined(separator: "|") + #")-[0-9A-F]{4,}(?![\p{N}])"#
    }

    private static func heleWoorden(_ woord: String, in tekst: String, hoofdletters: Bool) -> [NSRange] {
        plekken(#"(?<![\p{L}\p{N}])"# + NSRegularExpression.escapedPattern(for: woord) + #"(?![\p{L}\p{N}])"#, in: tekst, hoofdletters: hoofdletters)
    }

    private static func plekken(_ patroon: String, in tekst: String, groep: Int = 0, hoofdletters: Bool = true) -> [NSRange] {
        guard let re = try? NSRegularExpression(pattern: patroon, options: hoofdletters ? [] : [.caseInsensitive]) else {
            assertionFailure("ongeldig patroon: \(patroon)")
            return []
        }
        return re.matches(in: tekst, range: NSRange(location: 0, length: (tekst as NSString).length)).map { $0.range(at: groep) }
    }

    private static func raakt(_ a: NSRange, _ b: NSRange) -> Bool { a.location < NSMaxRange(b) && b.location < NSMaxRange(a) }
}
