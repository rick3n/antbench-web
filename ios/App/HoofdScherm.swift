import SwiftUI

struct HoofdScherm: View {
    let korf: Korf
    @Binding var pad: [Route]
    @State private var instellen = false

    var body: some View {
        NavigationStack(path: $pad) {
            List {
                if let binnen = korf.binnen {
                    Section {
                        ForEach(Route.routes.filter { $0.soort == .opname }) { route in
                            Button(route.naam, systemImage: route.bijen[route.bijen.count - 1].symbool) {
                                korf.verwerkBinnen(route)
                                pad = [route]
                            }
                        }
                        Button("Niet gebruiken", systemImage: "xmark", role: .destructive) { korf.weigerBinnen() }
                    } header: { Text("Binnengekomen: \(binnen.deletingPathExtension().lastPathComponent)") } footer: {
                        if korf.recorder.loopt { Text("Stop eerst de opname die nu loopt.") }
                    }
                    .disabled(korf.recorder.loopt)
                }
                Section("Routes") { ForEach(Route.routes) { rij($0, bijen: true) } }
                Section("Losse bijen") { ForEach(Route.losseBijen) { rij($0, bijen: false) } }
                if !korf.stukken.isEmpty {
                    Section("Archief") {
                        ForEach(korf.stukken) { stuk in
                            Button {
                                if korf.open(stuk) { pad = [korf.route].compactMap { $0 } }
                            } label: {
                                VStack(alignment: .leading) {
                                    Text(stuk.titel).foregroundStyle(Color.primary)
                                    Text(stuk.datum, format: .dateTime.day().month().year().hour().minute()).font(.subheadline).foregroundStyle(.secondary)
                                }
                            }
                        }
                        .onDelete { plekken in for id in plekken.map({ korf.stukken[$0].id }) { korf.verwijder(id) } }
                    }
                }
                Section {} footer: {
                    Text("Spraak, sprekers en namen: [Voz, Who en Redact van Desert Ant Labs](https://desertant.com/models/). Voz is gebaseerd op NVIDIA Parakeet (CC BY 4.0).")
                }
            }
            .navigationTitle("Hummingbees")
            .navigationDestination(for: Route.self) { RouteScherm(korf: korf, route: $0) }
            .toolbar { Button("Instellingen", systemImage: "gearshape") { instellen = true } }
            .sheet(isPresented: $instellen) { InstellingenScherm(instellingen: korf.instellingen) }
        }
    }

    private func rij(_ route: Route, bijen: Bool) -> some View {
        NavigationLink(value: route) {
            VStack(alignment: .leading, spacing: 6) {
                if bijen {
                    Text(route.naam).font(.headline)
                    HStack(spacing: 8) {
                        ForEach(route.bijen) { bij in
                            if bij != route.bijen.first { Image(systemName: "chevron.right").font(.caption2).foregroundStyle(.tertiary) }
                            Image(systemName: bij.symbool)
                        }
                    }
                    .foregroundStyle(.tint)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(route.bijen.map(\.naam).joined(separator: ", daarna "))
                } else {
                    Label(route.naam, systemImage: route.bijen[0].symbool).font(.headline)
                }
                Text(route.uitleg).font(.subheadline).foregroundStyle(.secondary)
            }
            .padding(.vertical, 4)
        }
    }
}

struct InstellingenScherm: View {
    @Bindable var instellingen: Instellingen
    @Environment(\.dismiss) private var sluit

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Picker("Taalmodel", selection: $instellingen.keuze) { ForEach(Instellingen.Keuze.allCases) { Text($0.naam).tag($0) } }
                        .pickerStyle(.segmented)
                    if instellingen.keuze == .claude {
                        SecureField("API-sleutel van Anthropic", text: $instellingen.claudeSleutel)
                            .textInputAutocapitalization(.never).autocorrectionDisabled()
                    } else if instellingen.keuze == .toestel, let bezwaar = ToestelModel.bezwaar {
                        Label(bezwaar, systemImage: "exclamationmark.triangle")
                    }
                } header: { Text("Wie schrijft?") } footer: {
                    switch instellingen.keuze {
                    case .claudeApp: Text("Je kopieert de tekst met codes naar de Claude-app en plakt het antwoord terug. De echte namen blijven op dit toestel.")
                    case .claude: Text("De tekst met codes gaat vanzelf naar Anthropic, na je akkoord. De sleutel en de echte namen blijven op dit toestel.")
                    case .toestel: Text("Apple Intelligence schrijft op dit toestel. Er gaat geen tekst naar een server.")
                    }
                }
                Section {
                    TextField("Eén naam per regel", text: $instellingen.namenlijst, axis: .vertical).lineLimit(4...10).autocorrectionDisabled()
                } header: { Text("Altijd verbergen") } footer: {
                    Text("Bijvoorbeeld de deelnemers aan een overleg. Handig voor namen die het model mist.")
                }
            }
            .navigationTitle("Instellingen").navigationBarTitleDisplayMode(.inline)
            .toolbar { Button("Klaar") { sluit() } }
        }
    }
}
