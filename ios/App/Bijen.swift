import Foundation

/// Wat de bijen aan elkaar doorgeven.
struct Honing: Codable, Equatable, Sendable {
    enum Invoer: Equatable, Sendable {
        case opname(URL)
        case scans([Data])
        case tekst(String)
        /// Uit het archief: de opname staat in de map van het stuk, een scan is niet bewaard.
        case bewaard
    }

    var invoer: Invoer = .bewaard
    /// Bestandsnaam van de opname in de map van dit stuk.
    var opname: String?
    var woorden: [Woord] = []
    var blokken: [Blok] = []
    /// Namen die je zelf aan sprekers gaf.
    var sprekers: [Int: String] = [:]
    var tekst = ""
    /// Welke code voor welk persoonsgegeven staat. Deze lijst gaat nooit naar een taalmodel.
    var codes: [Code] = []
    /// Willekeurige sleutel achter de hashes; elke keer nieuw, zodat een code buiten dit stuk niets zegt.
    var sleutel = Data()

    private enum CodingKeys: String, CodingKey { case opname, woorden, blokken, sprekers, tekst, codes, sleutel }
}

/// Een werkbij doet één ding: tekst erin, tekst eruit.
enum Bij: String, CaseIterable, Identifiable, Codable, Sendable {
    case transcriberen, sprekers, actiepunten, scanLezen, schonen, verslag, verbeteren, terugzetten

    var id: String { rawValue }

    var naam: String {
        switch self {
        case .transcriberen: "Transcriberen"
        case .sprekers: "Sprekers herkennen"
        case .actiepunten: "Actiepunten zoeken"
        case .scanLezen: "Scan lezen"
        case .schonen: "Namen verbergen"
        case .verslag: "Verslag schrijven"
        case .verbeteren: "Tekst verbeteren"
        case .terugzetten: "Namen terugzetten"
        }
    }

    var symbool: String {
        switch self {
        case .transcriberen: "waveform"
        case .sprekers: "person.2.wave.2"
        case .actiepunten: "checklist"
        case .scanLezen: "doc.text.viewfinder"
        case .schonen: "eye.slash"
        case .verslag: "list.bullet.clipboard"
        case .verbeteren: "wand.and.stars"
        case .terugzetten: "person.text.rectangle"
        }
    }

    var uitleg: String {
        switch self {
        case .transcriberen: "Zet een opname om in tekst met tijden, op dit toestel."
        case .sprekers: "Hoort wie wanneer praat en deelt de tekst per spreker in."
        case .actiepunten: "Zoekt wie wat gaat doen, op dit toestel."
        case .scanLezen: "Leest de tekst op een foto, scan of pdf, op dit toestel."
        case .schonen: "Vervangt namen, adressen en nummers door codes met een hash."
        case .verslag: "Een taalmodel maakt een verslag van de tekst met codes."
        case .verbeteren: "Een taalmodel herstelt leesfouten in de tekst met codes."
        case .terugzetten: "Zet op dit toestel de echte gegevens terug op de plek van de codes."
        }
    }
}

/// Een vaste volgorde van bijen.
struct Route: Identifiable, Hashable, Sendable {
    enum Soort: Hashable, Sendable { case opname, scan, tekst }

    let id: String
    let naam: String
    let uitleg: String
    let soort: Soort
    let bijen: [Bij]

    static let opnameVerslag = Route(id: "opname-verslag", naam: "Opname naar verslag",
                                     uitleg: "Met sprekers en tijden. Het taalmodel ziet alleen codes, geen namen.",
                                     soort: .opname, bijen: [.transcriberen, .sprekers, .schonen, .verslag, .terugzetten])
    static let opnameTranscript = Route(id: "opname-transcript", naam: "Opname naar transcript",
                                        uitleg: "Per spreker, met tijden. Alles blijft op dit toestel.",
                                        soort: .opname, bijen: [.transcriberen, .sprekers])
    static let opnameActiepunten = Route(id: "opname-actiepunten", naam: "Opname naar actiepunten",
                                         uitleg: "Wie doet wat, met de tijd erbij. Alles blijft op dit toestel.",
                                         soort: .opname, bijen: [.transcriberen, .sprekers, .actiepunten])
    static let scanVerbeterd = Route(id: "scan-verbeterd", naam: "Fotoscan naar nette tekst",
                                     uitleg: "Het taalmodel herstelt leesfouten en ziet alleen codes, geen namen.",
                                     soort: .scan, bijen: [.scanLezen, .schonen, .verbeteren, .terugzetten])
    static let routes = [opnameVerslag, opnameActiepunten, opnameTranscript, scanVerbeterd]
    static let losseBijen = [los(.transcriberen, .opname), los(.scanLezen, .scan), los(.schonen, .tekst), los(.actiepunten, .tekst)]

    static func met(_ id: String) -> Route? { (routes + losseBijen).first { $0.id == id } }

    private static func los(_ bij: Bij, _ soort: Soort) -> Route {
        Route(id: bij.rawValue, naam: bij.naam, uitleg: bij.uitleg, soort: soort, bijen: [bij])
    }
}
