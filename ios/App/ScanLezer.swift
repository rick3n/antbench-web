import CoreGraphics
import Foundation
import ImageIO
import Vision

/// Leest tekst van foto's, scans en pdf's met de tekstherkenning van Apple, op het toestel.
enum ScanLezer {
    static func tekst(van scans: [Data], meld: @escaping Meld) async throws -> String {
        var uit: [String] = []
        for (i, scan) in scans.enumerated() {
            let paginas = paginas(in: scan)
            guard paginas > 0 else { throw Fout("Dit bestand is geen leesbare foto of pdf.") }
            for p in 1...paginas {
                try Task.checkCancellation()
                await meld(scans.count * paginas > 1 ? "Pagina \(uit.count + 1) lezen" : "Tekst lezen",
                           (Double(i) + Double(p - 1) / Double(paginas)) / Double(scans.count))
                guard let beeld = beeld(scan, pagina: p) else { throw Fout("Pagina \(uit.count + 1) is niet te openen.") }
                uit.append(try await lees(beeld))
            }
        }
        return uit.joined(separator: "\n\n").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Vanaf iOS 26 herkent Apple ook de opbouw van een bladzijde, zoals kolommen. Lukt dat niet, dan regel voor regel.
    private static func lees(_ beeld: CGImage) async throws -> String {
        if #available(iOS 26.0, *) {
            var vraag = RecognizeDocumentsRequest()
            vraag.textRecognitionOptions.recognitionLanguages = talen(vraag.supportedRecognitionLanguages)
            if let gevonden = try? await vraag.perform(on: beeld) {
                let tekst = gevonden.map(\.document.text.transcript).joined(separator: "\n\n")
                if !tekst.isEmpty { return tekst }
            }
        }
        var vraag = RecognizeTextRequest()
        vraag.recognitionLevel = .accurate
        vraag.usesLanguageCorrection = true
        vraag.recognitionLanguages = talen(vraag.supportedRecognitionLanguages)
        return try await vraag.perform(on: beeld).compactMap { $0.topCandidates(1).first?.string }.joined(separator: "\n")
    }

    /// Nederlands eerst, dan Engels, voor zover deze iOS-versie ze kent.
    private static func talen(_ bekend: [Locale.Language]) -> [Locale.Language] {
        ["nl", "en"].compactMap { taal in bekend.first { $0.languageCode?.identifier == taal } }
    }

    private static func pdf(_ data: Data) -> CGPDFDocument? {
        guard data.starts(with: Data("%PDF".utf8)), let bron = CGDataProvider(data: data as CFData) else { return nil }
        return CGPDFDocument(bron)
    }

    private static func paginas(in data: Data) -> Int {
        if let pdf = pdf(data) { return pdf.numberOfPages }
        return CGImageSourceCreateWithData(data as CFData, nil).map { CGImageSourceGetCount($0) > 0 ? 1 : 0 } ?? 0
    }

    /// Rechtop gezet en hooguit 4000 beeldpunten breed of hoog, zodat een grote foto het geheugen niet vult.
    private static func beeld(_ data: Data, pagina: Int) -> CGImage? {
        guard let pdf = pdf(data) else {
            guard let bron = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
            return CGImageSourceCreateThumbnailAtIndex(bron, 0, [kCGImageSourceCreateThumbnailFromImageAlways: true,
                                                                 kCGImageSourceCreateThumbnailWithTransform: true,
                                                                 kCGImageSourceThumbnailMaxPixelSize: 4000] as CFDictionary)
        }
        guard let blad = pdf.page(at: pagina) else { return nil }
        let vak = blad.getBoxRect(.cropBox), gedraaid = blad.rotationAngle % 180 != 0
        let maat = gedraaid ? CGSize(width: vak.height, height: vak.width) : vak.size
        guard maat.width > 0, maat.height > 0 else { return nil }
        let schaal = min(3, 4000 / max(maat.width, maat.height))
        let doel = CGRect(x: 0, y: 0, width: (maat.width * schaal).rounded(), height: (maat.height * schaal).rounded())
        guard let vel = CGContext(data: nil, width: Int(doel.width), height: Int(doel.height), bitsPerComponent: 8, bytesPerRow: 0,
                                  space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return nil }
        vel.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1))
        vel.fill(doel)
        vel.scaleBy(x: schaal, y: schaal)
        vel.concatenate(blad.getDrawingTransform(.cropBox, rect: CGRect(origin: .zero, size: maat), rotate: 0, preserveAspectRatio: true))
        vel.drawPDFPage(blad)
        return vel.makeImage()
    }
}
