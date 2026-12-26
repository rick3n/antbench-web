import SwiftUI

struct HoofdScherm: View {
    let korf: Korf
    @Binding var pad: [Route]
    @State private var instellen = false

    var body: some View {
        NavigationStack(path: $pad) {
            List {
                Section { Kop().listRowBackground(Color.clear).listRowInsets(EdgeInsets()) }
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
            .opRaat()
            .navigationTitle("Hummingbees").navigationBarTitleDisplayMode(.inline)
            .navigationDestination(for: Route.self) { RouteScherm(korf: korf, route: $0) }
            .toolbar {
                ToolbarItem(placement: .principal) { Text("").accessibilityHidden(true) }     // de naam staat al in de kop
                ToolbarItem(placement: .primaryAction) { Button("Instellingen", systemImage: "gearshape") { instellen = true } }
            }
            .sheet(isPresented: $instellen) { InstellingenScherm(korf: korf) }
        }
    }

    private func rij(_ route: Route, bijen: Bool) -> some View {
        NavigationLink(value: route) {
            VStack(alignment: .leading, spacing: 6) {
                if bijen {
                    Text(route.naam).font(.headline)
                    HStack(spacing: 3) {
                        ForEach(Array(route.bijen.enumerated()), id: \.offset) { i, bij in Cel(symbool: bij.symbool, vol: i % 2 == 0) }
                    }
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(route.bijen.map(\.naam).joined(separator: ", daarna "))
                } else {
                    HStack { Cel(symbool: route.bijen[0].symbool, vol: true, maat: 30); Text(route.naam).font(.headline) }
                }
                Text(route.uitleg).font(.subheadline).foregroundStyle(.secondary)
            }
            .padding(.vertical, 4)
        }
    }
}

struct InstellingenScherm: View {
    let korf: Korf
    @Environment(\.dismiss) private var sluit

    var body: some View {
        @Bindable var instellingen = korf.instellingen
        NavigationStack {
            Form {
                Section {
                    Picker("Taalmodel", selection: $instellingen.keuze) { ForEach(Instellingen.Keuze.allCases) { Text($0.naam).tag($0) } }
                        .pickerStyle(.inline).labelsHidden()
                    if instellingen.keuze == .claude {
                        SecureField("API-sleutel van Anthropic", text: $instellingen.claudeSleutel)
                            .textInputAutocapitalization(.never).autocorrectionDisabled()
                    } else if instellingen.keuze == .vlam {
                        TextField("Adres, begint met https://", text: $instellingen.vlamAdres).keyboardType(.URL)
                            .textInputAutocapitalization(.never).autocorrectionDisabled()
                        TextField("Naam van het model", text: $instellingen.vlamModel).textInputAutocapitalization(.never).autocorrectionDisabled()
                        SecureField("API-sleutel van VLAM", text: $instellingen.vlamSleutel).textInputAutocapitalization(.never).autocorrectionDisabled()
                    } else if instellingen.keuze == .toestel, let bezwaar = ToestelModel.bezwaar {
                        Label(bezwaar, systemImage: "exclamationmark.triangle")
                    } else if instellingen.keuze == .ministral, korf.modellen.stand(.ministral) != .klaar {
                        Label("Laad Ministral hieronder eerst.", systemImage: "exclamationmark.triangle")
                    }
                } header: { Text("Wie schrijft?") } footer: {
                    switch instellingen.keuze {
                    case .claudeApp: Text("Je kopieert de tekst met codes naar de Claude-app en plakt het antwoord terug. De echte namen blijven op dit toestel.")
                    case .claude: Text("De tekst met codes gaat vanzelf naar Anthropic, na je akkoord. De sleutel en de echte namen blijven op dit toestel.")
                    case .vlam: Text("Het AI-platform van SSC-ICT voor de Rijksoverheid. Adres, model en sleutel krijg je bij de toegang. De tekst met codes gaat erheen na je akkoord. Nog niet getest met de echte dienst.")
                    case .ministral: Text("Een klein taalmodel van Mistral schrijft op dit toestel. Er gaat geen tekst naar een server. Het maakt meer fouten dan Claude, dus lees het na.")
                    case .toestel: Text("Apple Intelligence schrijft op dit toestel. Er gaat geen tekst naar een server.")
                    }
                }
                ModellenVak(modellen: korf.modellen, opSlot: korf.isBezig)
                Section {
                    TextField("Eén naam per regel", text: $instellingen.namenlijst, axis: .vertical).lineLimit(4...10).autocorrectionDisabled()
                } header: { Text("Altijd verbergen") } footer: {
                    Text("Bijvoorbeeld de deelnemers aan een overleg. Handig voor namen die het model mist.")
                }
                Section { LabeledContent("Versie", value: Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "onbekend") }
            }
            .opRaat()
            .onAppear { korf.modellen.ververs() }
            .navigationTitle("Instellingen").navigationBarTitleDisplayMode(.inline)
            .toolbar { Button("Klaar") { sluit() } }
        }
    }
}

/// Modellen vooraf ophalen en weer verwijderen.
struct ModellenVak: View {
    let modellen: Modellen
    /// Een route die bezig is, gebruikt de modellen.
    let opSlot: Bool
    @State private var weg: LokaalModel?

    var body: some View {
        Section {
            ForEach(LokaalModel.allCases) { rij($0) }
            if modellen.isBezig {
                Button("Stop met laden", role: .destructive) { modellen.stop() }
            } else if LokaalModel.allCases.contains(where: { modellen.stand($0) != .klaar }) {
                Button("Laad alles") { modellen.laad(LokaalModel.allCases) }.disabled(opSlot)
            }
        } header: { Text("Modellen op dit toestel") } footer: {
            if opSlot { Text("Wacht tot de route klaar is.") } else {
                Text("Tik om een model vooraf te laden, bijvoorbeeld voor een demo. Tik op een geladen model om het te verwijderen. Houd de app open tijdens het laden en gebruik wifi.")
            }
        }
    }

    private func rij(_ m: LokaalModel) -> some View {
        let stand = modellen.stand(m)
        return Button {
            switch stand {
            case .weg, .mislukt: modellen.laad([m])
            case .klaar: if !modellen.isBezig { weg = m }
            case .wacht, .laadt: break
            }
        } label: {
            HStack(spacing: 12) {
                Cel(symbool: m.symbool, vol: stand == .klaar)
                VStack(alignment: .leading, spacing: 2) {
                    Text(m.naam).font(.headline).foregroundStyle(Color.primary)
                    Text("\(m.doel), \(m.grootte)").font(.subheadline).foregroundStyle(Color.secondary)
                    switch stand {
                    case .laadt(let wat, let deel):
                        Text(wat).font(.footnote).foregroundStyle(Color.secondary)
                        if let deel { ProgressView(value: min(max(deel, 0), 1)) } else { ProgressView().progressViewStyle(.linear) }
                    case .wacht: Text("Wacht op het vorige model").font(.footnote).foregroundStyle(Color.secondary)
                    case .mislukt(let reden): Text(reden).font(.footnote).foregroundStyle(.red)
                    case .weg, .klaar: EmptyView()
                    }
                }
                Spacer(minLength: 0)
                switch stand {
                case .klaar: Image(systemName: "checkmark.circle.fill").foregroundStyle(.green).accessibilityLabel("Geladen")
                case .weg, .mislukt: Image(systemName: "arrow.down.circle").accessibilityLabel("Laden")
                case .wacht, .laadt: EmptyView()
                }
            }
        }
        .disabled(opSlot)
        .confirmationDialog("\(m.naam) verwijderen?", isPresented: Binding { weg == m } set: { if !$0 { weg = nil } }, titleVisibility: .visible) {
            Button("Verwijder, maakt \(m.grootte) vrij", role: .destructive) { Task { await modellen.verwijder(m) } }
        } message: { Text("Je kunt het later opnieuw laden.") }
    }
}
