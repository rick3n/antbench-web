import Foundation
import Testing
@testable import Hummingbees

/// De klacht op de iPhone: één keer goed, daarna niet meer. Daarom hetzelfde bestand vijf keer achter elkaar.
/// Zet het pad naar een Nederlandse opname in TEST_RUNNER_OPNAME; zonder pad wordt de test overgeslagen.
@MainActor
struct HerhaalTest {
    nonisolated static let opname = ProcessInfo.processInfo.environment["OPNAME"]

    @Test(.enabled(if: opname != nil), .timeLimit(.minutes(30)))
    func vijfKeerHetzelfdeBestand() async throws {
        let url = URL(filePath: try #require(Self.opname))
        let transcriptie = Transcriptie()
        var eerste: String?
        for ronde in 1...5 {
            await transcriptie.verwerk(url)
            guard case .klaar(let u) = transcriptie.fase else {
                Issue.record("ronde \(ronde): \(transcriptie.fase)")
                return
            }
            print("ronde \(ronde): \(u.duur) s audio in \(u.verwerkt) s: \(u.tekst)")
            #expect(u.tekst.localizedCaseInsensitiveContains("vergadering"))
            if let eerste { #expect(u.tekst == eerste) } else { eerste = u.tekst }
        }
    }

    @Test func onleesbaarBestandGeeftEenMelding() async {
        let transcriptie = Transcriptie()
        await transcriptie.verwerk(URL(filePath: "/bestaat/niet.m4a"))
        guard case .mislukt = transcriptie.fase else { Issue.record("\(transcriptie.fase)"); return }
        #expect(!transcriptie.isBezig)
    }
}
