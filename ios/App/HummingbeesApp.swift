import DesertAnt
import SwiftUI

@main
struct HummingbeesApp: App {
    @State private var transcriptie = Transcriptie()

    init() {
        if let sleutel = Bundle.main.object(forInfoDictionaryKey: "DAL_API_KEY") as? String, !sleutel.isEmpty {
            DesertAnt.configure(apiKey: sleutel)
        }
    }

    var body: some Scene {
        WindowGroup {
            HoofdScherm(transcriptie: transcriptie)
                .onOpenURL { transcriptie.start($0) }
        }
    }
}
