import DesertAnt
import SwiftUI

@main
struct HummingbeesApp: App {
    @State private var korf = Korf(instellingen: Instellingen())
    @State private var pad: [Route] = []

    init() {
        if let sleutel = Bundle.main.object(forInfoDictionaryKey: "DAL_API_KEY") as? String, !sleutel.isEmpty {
            DesertAnt.configure(apiKey: sleutel)
        }
    }

    var body: some Scene {
        WindowGroup {
            HoofdScherm(korf: korf, pad: $pad)
                .fontDesign(.rounded)
                .onOpenURL { url in
                    korf.ontvang(url)
                    if !korf.recorder.loopt { pad = [] }
                }
        }
    }
}
