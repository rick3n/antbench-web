import Foundation
import Redact

/// Redact van Desert Ant zoekt namen en adressen op het toestel. Het model is ongeveer 25 MB.
@MainActor
final class NamenZoeker {
    private var redact = Redact(directory: LokaalModel.redact.map.path)

    func haalOp(_ meld: @escaping Meld) async throws {
        let wat = "Model voor namen ophalen, eenmalig 25 MB"
        if !redact.isDownloaded() { meld(wat, 0) }
        try await redact.download { deel in Task { @MainActor in meld(wat, deel) } }
    }

    func laatLos() { redact = Redact(directory: LokaalModel.redact.map.path) }

    func zoek(_ tekst: String) async throws -> [Vondst] {
        try await redact.redaction(of: tekst).items.map { Vondst(plek: NSRange($0.range, in: tekst), label: Self.naam($0.label)) }
    }

    private static func naam(_ label: Label) -> String {
        switch label {
        case .givenName: "VOORNAAM"
        case .surname: "ACHTERNAAM"
        case .streetName: "STRAAT"
        case .buildingNumber: "HUISNUMMER"
        case .secondaryAddress: "TOEVOEGING"
        case .city: "PLAATS"
        case .state: "PROVINCIE"
        case .zipCode: "POSTCODE"
        case .email: "EMAIL"
        case .phone: "TELEFOON"
        case .creditCard: "CREDITCARD"
        case .bankAccount: "REKENING"
        case .routingNumber: "BANKCODE"
        case .ipAddress: "IPADRES"
        case .url: "WEBADRES"
        case .governmentID: "IDNUMMER"
        case .passport: "PASPOORT"
        case .driversLicense: "RIJBEWIJS"
        case .taxID: "BELASTINGNUMMER"
        case .ssn: "BSN"
        case .imei: "IMEI"
        case .org: "ORGANISATIE"
        }
    }
}
