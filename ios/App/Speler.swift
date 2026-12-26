import AVFoundation
import Observation

/// Speelt de opname af vanaf een plek in het transcript.
@MainActor @Observable
final class Speler {
    private(set) var tijd = 0.0
    private(set) var speelt = false
    private let speler: AVPlayer
    private var klok: Any?

    init(_ opname: URL) {
        speler = AVPlayer(url: opname)
        klok = speler.addPeriodicTimeObserver(forInterval: CMTime(value: 1, timescale: 4), queue: .main) { [weak self] t in
            MainActor.assumeIsolated {
                guard let self else { return }
                self.tijd = t.seconds
                self.speelt = self.speler.timeControlStatus != .paused
            }
        }
    }

    func speel(vanaf: Double) {
        speler.seek(to: CMTime(seconds: vanaf, preferredTimescale: 600), toleranceBefore: .zero, toleranceAfter: .zero)
        verder()
    }

    func verder() {
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio)
        try? AVAudioSession.sharedInstance().setActive(true)
        speler.play()
        speelt = true
    }

    func pauze() {
        speler.pause()
        speelt = false
    }

    func stop() {
        pauze()
        if let klok { speler.removeTimeObserver(klok) }
        klok = nil
    }
}
