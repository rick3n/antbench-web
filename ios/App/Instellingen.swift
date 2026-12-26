import Foundation
import Observation
import Security

@MainActor @Observable
final class Instellingen {
    enum Keuze: String, CaseIterable, Identifiable {
        case claudeApp, claude, toestel, ministral, vlam
        var id: String { rawValue }
        var naam: String {
            switch self {
            case .claudeApp: "Claude-app, kopiëren en plakken"
            case .claude: "Claude, met API-sleutel"
            case .toestel: "Apple Intelligence, op dit toestel"
            case .ministral: "Ministral, op dit toestel"
            case .vlam: "VLAM (Rijksoverheid)"
            }
        }
    }

    var keuze: Keuze { didSet { UserDefaults.standard.set(keuze.rawValue, forKey: "schrijver") } }
    /// Namen die altijd verborgen worden, één per regel. Blijven op het toestel.
    var namenlijst: String { didSet { UserDefaults.standard.set(namenlijst, forKey: "namenlijst") } }
    var claudeSleutel: String { didSet { Sleutelhanger.bewaar(claudeSleutel, voor: "claude") } }
    var vlamAdres: String { didSet { UserDefaults.standard.set(vlamAdres, forKey: "vlamAdres") } }
    var vlamModel: String { didSet { UserDefaults.standard.set(vlamModel, forKey: "vlamModel") } }
    var vlamSleutel: String { didSet { Sleutelhanger.bewaar(vlamSleutel, voor: "vlam") } }

    init() {
        keuze = UserDefaults.standard.string(forKey: "schrijver").flatMap(Keuze.init) ?? .claudeApp
        namenlijst = UserDefaults.standard.string(forKey: "namenlijst") ?? ""
        claudeSleutel = Sleutelhanger.lees("claude")
        vlamAdres = UserDefaults.standard.string(forKey: "vlamAdres") ?? ""
        vlamModel = UserDefaults.standard.string(forKey: "vlamModel") ?? ""
        vlamSleutel = Sleutelhanger.lees("vlam")
    }

    var namen: [String] { namenlijst.split(whereSeparator: { $0.isNewline || $0 == "," || $0 == ";" }).map(String.init) }

    /// De gekozen schrijver, of een fout die zegt wat er nog moet gebeuren. Er wordt nooit vanzelf naar Claude gewisseld.
    func schrijver() throws -> any Schrijver {
        switch keuze {
        case .claudeApp: return ClaudeApp()
        case .claude:
            let sleutel = claudeSleutel.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !sleutel.isEmpty else { throw Fout("Vul bij Instellingen je API-sleutel voor Claude in.") }
            return ClaudeSchrijver(sleutel: sleutel)
        case .vlam: return try VlamSchrijver(adres: vlamAdres, model: vlamModel, sleutel: vlamSleutel)
        case .ministral:
            guard LokaalModel.ministral.staatKlaar else { throw Fout("Ministral staat nog niet op dit toestel. Laad hem bij Instellingen.") }
            return MinistralSchrijver()
        case .toestel:
            if let bezwaar = ToestelModel.bezwaar { throw Fout("\(bezwaar) Of kies bij Instellingen voor Claude.") }
            guard #available(iOS 26.0, *) else { throw Fout("Hiervoor is iOS of iPadOS 26 nodig.") }
            return ToestelSchrijver()
        }
    }

    /// Voor de actiepunten, die altijd op het toestel blijven: je keuze als die lokaal is, anders wat er klaarstaat.
    /// Nil als er geen taalmodel is; dan gelden de vaste regels.
    func lokaleSchrijver() throws -> (any LokaleSchrijver)? {
        if keuze == .ministral || keuze == .toestel { return try schrijver() as? any LokaleSchrijver }
        if #available(iOS 26.0, *), ToestelModel.bezwaar == nil { return ToestelSchrijver() }
        return LokaalModel.ministral.staatKlaar ? MinistralSchrijver() : nil
    }
}

/// De API-sleutel staat in de sleutelhanger, alleen op dit toestel en niet in een reservekopie.
private enum Sleutelhanger {
    private static func vraag(_ dienst: String) -> [CFString: Any] {
        [kSecClass: kSecClassGenericPassword, kSecAttrService: "eu.hummingbees.\(dienst)", kSecAttrAccount: "api-sleutel"]
    }

    static func lees(_ dienst: String) -> String {
        var uit: CFTypeRef?
        let v = vraag(dienst).merging([kSecReturnData: true, kSecMatchLimit: kSecMatchLimitOne]) { $1 }
        guard SecItemCopyMatching(v as CFDictionary, &uit) == errSecSuccess, let data = uit as? Data else { return "" }
        return String(decoding: data, as: UTF8.self)
    }

    static func bewaar(_ sleutel: String, voor dienst: String) {
        SecItemDelete(vraag(dienst) as CFDictionary)
        guard !sleutel.isEmpty else { return }
        SecItemAdd(vraag(dienst).merging([kSecValueData: Data(sleutel.utf8), kSecAttrAccessible: kSecAttrAccessibleWhenUnlockedThisDeviceOnly]) { $1 } as CFDictionary, nil)
    }
}
