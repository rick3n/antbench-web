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
                // Een opname die vanuit een andere app wordt gedeeld, gaat de eerste route in.
                .onOpenURL { url in
                    korf.kies(.opnameVerslag)
                    pad = [.opnameVerslag]
                    korf.start(.opname(url))
                }
        }
    }
}
