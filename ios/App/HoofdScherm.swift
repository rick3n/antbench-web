import SwiftUI
import UIKit
import UniformTypeIdentifiers

struct HoofdScherm: View {
    let transcriptie: Transcriptie
    @State private var kiezen = false

    var body: some View {
        NavigationStack {
            inhoud
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .navigationTitle("Hummingbees")
                .safeAreaInset(edge: .bottom) { onderkant }
        }
        .fileImporter(isPresented: $kiezen, allowedContentTypes: [.audio, .movie]) { keuze in
            switch keuze {
            case .success(let url): transcriptie.start(url)
            case .failure(let fout): transcriptie.meldFout(fout)
            }
        }
    }

    @ViewBuilder private var inhoud: some View {
        switch transcriptie.fase {
        case .rust:
            ContentUnavailableView("Kies een opname", systemImage: "waveform",
                                   description: Text("De opname blijft op je toestel. De eerste keer wordt het spraakmodel opgehaald (ongeveer 340 MB)."))
        case .downloaden(let deel):
            voortgang("Spraakmodel ophalen, eenmalig", deel)
        case .voorbereiden:
            ProgressView("Voz voorbereiden. De eerste keer kan dit een halve minuut duren.")
                .multilineTextAlignment(.center).padding()
        case .bezig(let deel):
            voortgang("Transcriberen", deel)
        case .klaar(let u):
            uitkomst(u)
        case .mislukt(let uitleg):
            ContentUnavailableView("Dat ging niet goed", systemImage: "exclamationmark.triangle", description: Text(uitleg))
        }
    }

    private func voortgang(_ titel: String, _ deel: Double) -> some View {
        ProgressView(value: deel) { Text(titel) } currentValueLabel: { Text(deel, format: .percent.precision(.fractionLength(0))) }
            .padding(32)
    }

    private func uitkomst(_ u: Transcriptie.Uitkomst) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                Text(u.bestand).font(.headline)
                Text("\(tijd(u.duur)) audio in \(u.verwerkt.formatted(.number.precision(.fractionLength(1)))) s")
                    .font(.subheadline).foregroundStyle(.secondary)
                Text(u.tekst.isEmpty ? "Geen spraak gevonden." : u.tekst).textSelection(.enabled)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding()
        }
        .toolbar {
            if !u.tekst.isEmpty {
                ToolbarItemGroup(placement: .topBarTrailing) {
                    Button("Kopieer", systemImage: "doc.on.doc") { UIPasteboard.general.string = u.tekst }
                    ShareLink(item: u.tekst)
                }
            }
        }
    }

    private var onderkant: some View {
        VStack(spacing: 8) {
            Button { kiezen = true } label: {
                Label("Kies audiobestand", systemImage: "folder").frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent).controlSize(.large)
            .foregroundStyle(Color(uiColor: .systemBackground))
            .disabled(transcriptie.isBezig)
            Text("Spraakherkenning: [Voz van Desert Ant Labs](https://desertant.com/models/voz/), gebaseerd op NVIDIA Parakeet (CC BY 4.0)")
                .font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center)
        }
        .padding().background(.bar)
    }

    private func tijd(_ s: TimeInterval) -> String {
        Duration.seconds(s).formatted(.time(pattern: s >= 3600 ? .hourMinuteSecond : .minuteSecond))
    }
}
