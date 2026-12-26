import SwiftUI

/// Het transcript per spreker met tijden. Tik op een blok om het te horen, op een spreker om hem een naam te geven.
struct TranscriptScherm: View {
    let korf: Korf
    @State private var speler: Speler?
    @State private var zoek = ""
    @State private var hernoem: Int?
    @State private var naam = ""
    /// Begin van het blok dat nu klinkt.
    @State private var huidig: Double?

    private var blokken: [Blok] {
        let alle = korf.honing?.blokken ?? []
        return zoek.isEmpty ? alle : alle.filter { $0.tekst.localizedStandardContains(zoek) }
    }

    var body: some View {
        List(blokken) { blok in
            VStack(alignment: .leading, spacing: 4) {
                HStack {
                    if let s = blok.spreker {
                        Button { naam = korf.honing?.sprekers[s] ?? ""; hernoem = s } label: {
                            HStack(spacing: 6) {
                                Text(korf.sprekerNaam(s).replacing("Spreker ", with: "").prefix(1)).font(.caption.bold()).foregroundStyle(Color.inkt)
                                    .frame(width: 24, height: 27).background { Zeshoek().fill(Color.spreker(s)) }.accessibilityHidden(true)
                                Text(korf.sprekerNaam(s))
                            }
                        }
                            .font(.subheadline.bold()).buttonStyle(.borderless)
                            .accessibilityHint("Geef deze spreker een naam")
                    }
                    Spacer()
                    Text(Gesprek.tijd(blok.start)).font(.caption.monospacedDigit()).foregroundStyle(.secondary)
                }
                Text(blok.tekst)
            }
            .contentShape(Rectangle())
            .onTapGesture { speler?.speel(vanaf: blok.start) }
            .accessibilityAction(named: "Speel af") { speler?.speel(vanaf: blok.start) }
            .listRowBackground(blok.id == huidig ? Color.honing.opacity(0.3) : Color.paneel)
        }
        .opRaat()
        .searchable(text: $zoek, prompt: "Zoek in deze opname")
        .navigationTitle("Transcript").navigationBarTitleDisplayMode(.inline)
        .toolbar { ShareLink(item: korf.transcript) }
        .safeAreaInset(edge: .bottom) {
            if let speler { SpelerBalk(speler: speler, blokken: korf.honing?.blokken ?? [], huidig: $huidig) }
        }
        .alert("Wie is dit?", isPresented: Binding(get: { hernoem != nil }, set: { if !$0 { hernoem = nil } })) {
            TextField("Naam", text: $naam)
            Button("Bewaar") { if let s = hernoem { korf.noem(s, naam) } }
            Button("Annuleer", role: .cancel) {}
        } message: { Text("De naam komt overal in dit stuk te staan en gaat niet naar een taalmodel.") }
        .onAppear { if let opname = korf.opname { speler = Speler(opname) } }
        .onDisappear { speler?.stop(); speler = nil }
    }
}

/// Apart van de lijst, zodat alleen deze balk vier keer per seconde ververst.
private struct SpelerBalk: View {
    let speler: Speler
    let blokken: [Blok]
    @Binding var huidig: Double?

    var body: some View {
        HStack(spacing: 16) {
            Button(speler.speelt ? "Pauze" : "Speel af", systemImage: speler.speelt ? "pause.fill" : "play.fill") {
                if speler.speelt { speler.pauze() } else { speler.verder() }
            }
            .labelStyle(.iconOnly).font(.title2)
            Text(Gesprek.tijd(speler.tijd)).monospacedDigit()
            Spacer()
        }
        .padding().background(.bar)
        .onChange(of: speler.tijd) { _, nu in
            let blok = blokken.last { $0.start <= nu + 0.05 }?.id
            if blok != huidig { huidig = blok }
        }
    }
}
