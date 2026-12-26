import AVFoundation
import Observation

/// Neemt op in de app, ook met het scherm op slot. Ongecomprimeerd (ruim 100 MB per uur), zodat er iets te redden valt als
/// de app halverwege stopt; het archief maakt er daarna een m4a van.
@MainActor @Observable
final class Recorder: NSObject {
    nonisolated static let map = URL.applicationSupportDirectory.appending(path: "opnames")

    private(set) var loopt = false
    /// Stil door bijvoorbeeld een telefoongesprek.
    private(set) var onderbroken = false
    @ObservationIgnored private var opnemer: AVAudioRecorder?

    var duur: Double { opnemer?.currentTime ?? 0 }

    /// Opnames die nooit een route in gingen, bijvoorbeeld omdat de app stopte.
    var achtergebleven: [URL] {
        guard !loopt else { return [] }
        return ((try? FileManager.default.contentsOfDirectory(at: Self.map, includingPropertiesForKeys: nil)) ?? [])
            .sorted { $0.lastPathComponent > $1.lastPathComponent }
    }

    func begin() async throws {
        guard !loopt else { return }
        guard await AVAudioApplication.requestRecordPermission() else {
            throw Fout("Geef Hummingbees toegang tot de microfoon: Instellingen > Apps > Hummingbees.")
        }
        guard !loopt else { return }
        try AVAudioSession.sharedInstance().setCategory(.record)
        try AVAudioSession.sharedInstance().setActive(true)
        let nieuw = try AVAudioRecorder(url: try Self.nieuwBestand(), settings: Self.vorm)
        guard nieuw.record() else { throw Fout("Opnemen lukt nu niet. Is de microfoon in gebruik door een andere app?") }
        opnemer = nieuw
        loopt = true
        onderbroken = false
        NotificationCenter.default.addObserver(self, selector: #selector(onderbreking), name: AVAudioSession.interruptionNotification, object: nil)
    }

    func verder() {
        try? AVAudioSession.sharedInstance().setActive(true)
        onderbroken = opnemer?.record() != true
    }

    func stop() -> URL? {
        NotificationCenter.default.removeObserver(self)
        let url = opnemer?.url
        opnemer?.stop()
        opnemer = nil
        loopt = false
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        return url
    }

    @objc private func onderbreking(_ bericht: Notification) {
        switch (bericht.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt).flatMap(AVAudioSession.InterruptionType.init) {
        case .began: onderbroken = true
        case .ended: verder()
        default: break
        }
    }

    nonisolated static let vorm: [String: any Sendable] = [
        AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: 16000.0, AVNumberOfChannelsKey: 1, AVLinearPCMBitDepthKey: 16,
        AVLinearPCMIsFloatKey: false, AVLinearPCMIsBigEndianKey: false,
    ]

    private static func nieuwBestand() throws -> URL {
        try FileManager.default.createDirectory(at: map, withIntermediateDirectories: true)
        var m = map, waarden = URLResourceValues()
        waarden.isExcludedFromBackup = true
        try m.setResourceValues(waarden)
        let nu = Date.now.formatted(.verbatim("\(year: .defaultDigits)-\(month: .twoDigits)-\(day: .twoDigits) \(hour: .twoDigits(clock: .twentyFourHour, hourCycle: .zeroBased)).\(minute: .twoDigits).\(second: .twoDigits)", timeZone: .current, calendar: .current))
        return map.appending(path: "Opname \(nu).caf")
    }
}
