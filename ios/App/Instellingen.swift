import Foundation
import Observation
import Security

@MainActor @Observable
final class Instellingen {
    enum Keuze: String, CaseIterable, Identifiable {
        case claudeApp, claude, toestel
        var id: String { rawValue }
        var naam: String {
            switch self {
            case .claudeApp: "Claude-app"
            case .claude: "Claude (API)"
            case .toestel: "Dit toestel"
            }
        }
    }

    var keuze: Keuze { didSet { UserDefaults.standard.set(keuze.rawValue, forKey: "schrijver") } }
    /// Namen die altijd verborgen worden, één per regel. Blijven op het toestel.
    var namenlijst: String { didSet { UserDefaults.standard.set(namenlijst, forKey: "namenlijst") } }
    var claudeSleutel: String { didSet { Sleutelhanger.bewaar(claudeSleutel) } }

    init() {
        keuze = UserDefaults.standard.string(forKey: "schrijver").flatMap(Keuze.init) ?? .claudeApp
        namenlijst = UserDefaults.standard.string(forKey: "namenlijst") ?? ""
        claudeSleutel = Sleutelhanger.lees()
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
        case .toestel:
            if let bezwaar = ToestelModel.bezwaar { throw Fout("\(bezwaar) Of kies bij Instellingen voor Claude.") }
            guard #available(iOS 26.0, *) else { throw Fout("Hiervoor is iOS of iPadOS 26 nodig.") }
            return ToestelSchrijver()
        }
    }
}

/// De API-sleutel staat in de sleutelhanger, alleen op dit toestel en niet in een reservekopie.
private enum Sleutelhanger {
    private static var vraag: [CFString: Any] {
        [kSecClass: kSecClassGenericPassword, kSecAttrService: "eu.hummingbees.claude", kSecAttrAccount: "api-sleutel"]
    }

    static func lees() -> String {
        var uit: CFTypeRef?
        let v = vraag.merging([kSecReturnData: true, kSecMatchLimit: kSecMatchLimitOne]) { $1 }
        guard SecItemCopyMatching(v as CFDictionary, &uit) == errSecSuccess, let data = uit as? Data else { return "" }
        return String(decoding: data, as: UTF8.self)
    }

    static func bewaar(_ sleutel: String) {
        SecItemDelete(vraag as CFDictionary)
        guard !sleutel.isEmpty else { return }
        SecItemAdd(vraag.merging([kSecValueData: Data(sleutel.utf8), kSecAttrAccessible: kSecAttrAccessibleWhenUnlockedThisDeviceOnly]) { $1 } as CFDictionary, nil)
    }
}
