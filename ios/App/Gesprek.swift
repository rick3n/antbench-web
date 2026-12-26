import Foundation

/// Een woord uit de opname, met zijn tijd in seconden.
struct Woord: Codable, Equatable, Sendable {
    let tekst: String
    let start: Double
    let eind: Double
}

/// Een stuk waarin één spreker aan het woord is.
struct Beurt: Equatable, Sendable {
    let start: Double
    let eind: Double
    let spreker: Int
}

/// Een blok in het transcript: wie, vanaf wanneer, en wat.
struct Blok: Codable, Equatable, Sendable, Identifiable {
    let start: Double
    let spreker: Int?
    var tekst: String
    var id: Double { start }
}

/// Maakt van woorden en beurten een leesbaar transcript.
enum Gesprek {
    /// Zinnen per spreker bij elkaar, in blokken van ongeveer twintig seconden. Een zin hoort bij de spreker die er het
    /// langst in aan het woord is; zo springt één verkeerd geplaatst woord niet naar een ander.
    static func blokken(_ woorden: [Woord], beurten: [Beurt]) -> [Blok] {
        let beurten = beurten.sorted { $0.start < $1.start }
        var uit: [Blok] = [], eerste = 0
        for zin in zinnen(woorden) {
            let van = zin[0].start, tot = zin[zin.count - 1].eind
            // Beurten die ruim voor deze zin eindigden tellen niet meer mee; dat houdt een opname van uren snel.
            while eerste < beurten.count, beurten[eerste].eind < van - 60 { eerste += 1 }
            let spreker = wieSpreekt(van, tot, in: beurten[eerste...]) ?? uit.last?.spreker
            let tekst = zin.map(\.tekst).joined(separator: " ")
            if let vorig = uit.last, vorig.spreker == spreker, van - vorig.start < 20 {
                uit[uit.count - 1].tekst += " " + tekst
            } else {
                uit.append(Blok(start: van, spreker: spreker, tekst: tekst))
            }
        }
        return uit
    }

    private static func zinnen(_ woorden: [Woord]) -> [[Woord]] {
        var uit: [[Woord]] = [], zin: [Woord] = []
        for woord in woorden where !woord.tekst.trimmingCharacters(in: .whitespaces).isEmpty {
            if let vorig = zin.last, woord.start - vorig.eind > 1.5 || woord.start - zin[0].start > 30 {
                uit.append(zin)
                zin = []
            }
            zin.append(Woord(tekst: woord.tekst.trimmingCharacters(in: .whitespaces), start: woord.start, eind: woord.eind))
            if let laatste = woord.tekst.last, ".?!".contains(laatste) {
                uit.append(zin)
                zin = []
            }
        }
        if !zin.isEmpty { uit.append(zin) }
        return uit
    }

    private static func wieSpreekt(_ van: Double, _ tot: Double, in beurten: ArraySlice<Beurt>) -> Int? {
        var tijd: [Int: Double] = [:], dichtst: (spreker: Int, afstand: Double)?
        for b in beurten {
            if b.start > tot + 5 { break }
            let samen = min(tot, b.eind) - max(van, b.start)
            if samen > 0 { tijd[b.spreker, default: 0] += samen }
            else if -samen < dichtst?.afstand ?? 5 { dichtst = (b.spreker, -samen) }
        }
        return tijd.max { ($0.value, $1.key) < ($1.value, $0.key) }?.key ?? dichtst?.spreker
    }

    static func tekst(_ blokken: [Blok]) -> String {
        blokken.map { b in "[\(tijd(b.start))] " + (b.spreker.map { "\(naam($0)): " } ?? "") + b.tekst }.joined(separator: "\n\n")
    }

    static func tijd(_ seconden: Double) -> String {
        let s = Int(max(0, seconden))
        return s >= 3600 ? String(format: "%d:%02d:%02d", s / 3600, s / 60 % 60, s % 60) : String(format: "%02d:%02d", s / 60, s % 60)
    }

    /// Spreker A tot en met Z, daarna A2, B2.
    static func naam(_ spreker: Int) -> String {
        "Spreker " + String(UnicodeScalar(UInt8(65 + spreker % 26))) + (spreker < 26 ? "" : "\(spreker / 26 + 1)")
    }

    /// Zet de namen die je zelf gaf op de plek van "Spreker A". Dit gebeurt alleen bij het tonen en delen, dus een
    /// taalmodel krijgt deze namen nooit.
    static func metNamen(_ tekst: String, _ namen: [Int: String]) -> String {
        let perNaam = Dictionary(uniqueKeysWithValues: namen.map { (naam($0.key).lowercased(), $0.value) })
        return tekst.replacing(#/\bspreker [a-z]\d*\b/#.ignoresCase()) { m in perNaam[m.output.lowercased()] ?? String(m.output) }
    }
}
