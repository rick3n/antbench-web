import PhotosUI
import SwiftUI
import UniformTypeIdentifiers
import VisionKit

struct RouteScherm: View {
    @Bindable var korf: Korf
    let route: Route
    @State private var bestandKiezen = false
    @State private var fotoKiezen = false
    @State private var scannen = false
    @State private var fotos: [PhotosPickerItem] = []
    @State private var getypt = ""
    @State private var melding: String?

    var body: some View {
        List {
            if korf.honing == nil {
                Section {
                    invoer
                    if let melding { Label(melding, systemImage: "exclamationmark.triangle").foregroundStyle(.red) }
                } footer: {
                    Text(route.soort == .opname ? "\(route.uitleg)\n\nStaat je opname in Dictafoon? Tik daar op ••• of Deel en kies Hummingbees." : route.uitleg)
                }
            }
            if let honing = korf.honing, !honing.blokken.isEmpty {
                Section {
                    NavigationLink { TranscriptScherm(korf: korf) } label: { Label("Lees en beluister het transcript", systemImage: "text.bubble") }
                } footer: { Text("Geef hier ook de sprekers een naam.") }
            }
            Section(route.bijen.count > 1 ? "Bijen" : "") { ForEach(korf.stappen) { StapRij(stap: $0) } }
            if korf.isKlaar, let honing = korf.honing { uitkomst(honing) }
        }
        .opRaat()
        .navigationTitle(route.naam).navigationBarTitleDisplayMode(.inline)
        .safeAreaInset(edge: .bottom) { if korf.honing != nil { knoppen } }
        .navigationBarBackButtonHidden(korf.recorder.loopt)
        .onAppear { korf.kies(route) }
        .fileImporter(isPresented: $bestandKiezen, allowedContentTypes: route.soort == .opname ? [.audio, .movie, UTType("com.apple.quicktime-audio")].compactMap { $0 } : [.image, .pdf],
                      allowsMultipleSelection: route.soort == .scan) { keuze in
            do {
                let urls = try keuze.get()
                guard let eerste = urls.first else { return }
                begin(route.soort == .opname ? .opname(eerste) : .scans(try urls.map(Self.lees)))
            } catch { melding = Korf.uitleg(error) }
        }
        .photosPicker(isPresented: $fotoKiezen, selection: $fotos, maxSelectionCount: 20, selectionBehavior: .ordered, matching: .images)
        .onChange(of: fotos) { _, gekozen in
            guard !gekozen.isEmpty else { return }
            fotos = []
            Task {
                do {
                    var scans: [Data] = []
                    for foto in gekozen {
                        guard let data = try await foto.loadTransferable(type: Data.self) else { throw Fout("Een van de foto's is niet te openen.") }
                        scans.append(data)
                    }
                    begin(.scans(scans))
                } catch { melding = Korf.uitleg(error) }
            }
        }
        .fullScreenCover(isPresented: $scannen) {
            Scanner { uitkomst in
                scannen = false
                switch uitkomst {
                case .success(let scans): if !scans.isEmpty { begin(.scans(scans)) }
                case .failure(let fout): melding = fout.localizedDescription
                }
            }
            .ignoresSafeArea()
        }
        .sheet(item: $korf.verzending, onDismiss: { korf.sluitVerzending() }) { _ in VerzendScherm(korf: korf) }
    }

    @ViewBuilder private var invoer: some View {
        switch route.soort {
        case .opname:
            if korf.recorder.loopt { opnemen } else {
                Button("Neem op", systemImage: "mic") {
                    melding = nil
                    Task { do { try await korf.recorder.begin() } catch { melding = Korf.uitleg(error) } }
                }
                Button("Kies een opname uit Bestanden", systemImage: "folder") { bestandKiezen = true }
                ForEach(korf.recorder.achtergebleven, id: \.self) { url in
                    Button("Ga verder met \(url.deletingPathExtension().lastPathComponent)", systemImage: "arrow.clockwise") { begin(.opname(url)) }
                }
            }
        case .scan:
            if VNDocumentCameraViewController.isSupported { Button("Scan met de camera", systemImage: "camera") { scannen = true } }
            Button("Kies uit Foto's", systemImage: "photo") { fotoKiezen = true }
            Button("Kies een bestand of pdf", systemImage: "folder") { bestandKiezen = true }
        case .tekst:
            TextField("Plak of typ tekst", text: $getypt, axis: .vertical).lineLimit(5...15)
            Button("Begin", systemImage: "play") { begin(.tekst(getypt)) }
                .disabled(getypt.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        }
    }

    @ViewBuilder private var opnemen: some View {
        TimelineView(.periodic(from: .now, by: 1)) { _ in
            Label(korf.recorder.onderbroken ? "Onderbroken op \(Gesprek.tijd(korf.recorder.duur))" : "Neemt op: \(Gesprek.tijd(korf.recorder.duur))",
                  systemImage: korf.recorder.onderbroken ? "pause.circle" : "record.circle")
                .monospacedDigit().foregroundStyle(.red)
        }
        if korf.recorder.onderbroken { Button("Neem verder op", systemImage: "mic") { korf.recorder.verder() } }
        Button("Stop en verwerk", systemImage: "stop.fill") { if let url = korf.recorder.stop() { begin(.opname(url)) } }
    }

    private func uitkomst(_ honing: Honing) -> some View {
        let tekst = Gesprek.metNamen(honing.tekst, honing.sprekers)
        return Section("Uitkomst") {
            Button("Kopieer", systemImage: "doc.on.doc") { UIPasteboard.general.string = tekst }
            ShareLink(item: tekst)
            // Een transcript van een uur staat al in het transcriptscherm.
            if route.bijen.last != .sprekers { Opgemaakt(tekst: tekst) }
            if !honing.codes.isEmpty {
                DisclosureGroup("Codes en gegevens (\(honing.codes.count))") {
                    ForEach(honing.codes) { code in LabeledContent(code.id, value: code.origineel) }
                }
            }
        }
    }

    private var knoppen: some View {
        HStack {
            if korf.isBezig {
                Button("Stop", role: .destructive) { korf.stop() }.buttonStyle(.bordered)
            } else {
                if !korf.isKlaar { Button(korf.isMislukt ? "Probeer opnieuw" : "Ga verder") { korf.hervat() }.buttonStyle(.borderedProminent) }
                Button("Nieuw") { melding = nil; korf.leeg() }.buttonStyle(.bordered)
            }
        }
        .controlSize(.large).frame(maxWidth: .infinity).padding().background(.bar)
    }

    private func begin(_ invoer: Honing.Invoer) {
        melding = nil
        korf.start(invoer)
    }

    private static func lees(_ url: URL) throws -> Data {
        let toegang = url.startAccessingSecurityScopedResource()
        defer { if toegang { url.stopAccessingSecurityScopedResource() } }
        return try Data(contentsOf: url)
    }
}

private struct StapRij: View {
    let stap: Korf.Stap

    var body: some View {
        if stap.tekst.isEmpty { kop } else {
            DisclosureGroup { Text(kort).font(.callout).textSelection(.enabled) } label: { kop }
        }
    }

    private var isBezig: Bool { if case .bezig = stap.toestand { true } else { false } }
    private var isKlaar: Bool { if case .klaar = stap.toestand { true } else { false } }

    /// Een tekst van een uur in één keer tekenen laat het scherm haperen.
    private var kort: String { stap.tekst.count > 5000 ? stap.tekst.prefix(5000) + "…" : stap.tekst }

    private var kop: some View {
        HStack(alignment: .top, spacing: 14) {
            Cel(symbool: stap.bij.symbool, vol: isBezig || isKlaar, maat: 38)
                .overlay(alignment: .topTrailing) { if isBezig { BijTekening(zoemt: true).frame(width: 30).offset(x: 13, y: -12) } }
            VStack(alignment: .leading, spacing: 4) {
                Text(stap.bij.naam).font(.headline)
                switch stap.toestand {
                case .wacht: Text(stap.bij.uitleg).font(.subheadline).foregroundStyle(.secondary)
                case .bezig(let wat, let deel):
                    Text(wat).font(.subheadline)
                    if let deel { ProgressView(value: min(max(deel, 0), 1)).tint(.honing) } else { ProgressView().progressViewStyle(.linear).tint(.honing) }
                case .klaar(let wat): Label(wat, systemImage: "checkmark").font(.subheadline).foregroundStyle(.secondary)
                case .mislukt(let waarom): Label(waarom, systemImage: "exclamationmark.triangle").font(.subheadline).foregroundStyle(.red)
                }
            }
        }
    }
}

/// Laat vóór het versturen precies zien wat er weggaat. Bij de Claude-app kopieert en plakt de gebruiker zelf.
struct VerzendScherm: View {
    let korf: Korf
    @State private var woord = ""
    @State private var antwoord = ""
    @State private var gekopieerd = false

    private var tekst: String { korf.verzending?.honing.tekst ?? "" }
    private var metDeHand: Bool { korf.verzending?.opdracht != nil }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    HStack {
                        TextField("Nog een naam of woord verbergen", text: $woord).autocorrectionDisabled().onSubmit(verberg)
                        Button("Verberg", action: verberg).buttonStyle(.borderless).disabled(woord.trimmingCharacters(in: .whitespaces).count < 2)
                    }
                    DisclosureGroup("Bekijk de hele tekst") { ForEach(Array(alineas.enumerated()), id: \.offset) { Text($0.element).font(.callout) } }
                } header: { Text("1. Controleer") } footer: { Text("Een model kan een naam missen. Dit gaat naar \(korf.verzending?.naar ?? "").") }
                if let pakket = korf.verzending?.pakket {
                    Section("2. Breng naar Claude") {
                        Button(gekopieerd ? "Gekopieerd" : "Kopieer opdracht en tekst", systemImage: gekopieerd ? "checkmark" : "doc.on.doc") {
                            UIPasteboard.general.string = pakket
                            gekopieerd = true
                        }
                        ShareLink("Of deel de tekst", item: pakket)
                    }
                    Section {
                        PasteButton(payloadType: String.self) { delen in
                            let plak = delen.joined(separator: "\n")
                            Task { @MainActor in antwoord = plak }
                        }
                        TextField("Antwoord van Claude", text: $antwoord, axis: .vertical).lineLimit(3...8)
                    } header: { Text("3. Plak het antwoord") } footer: { Text("Kopieer in Claude het hele antwoord. De namen worden daarna hier teruggezet.") }
                }
            }
            .opRaat()
            .onChange(of: tekst) { gekopieerd = false }
            .navigationTitle(metDeHand ? "Naar Claude" : "Versturen?").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button(metDeHand ? "Later" : "Niet versturen") { korf.beantwoord(nil) } }
                ToolbarItem(placement: .confirmationAction) {
                    if metDeHand {
                        Button("Klaar") { korf.plak(antwoord) }.disabled(antwoord.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    } else {
                        Button("Verstuur") { korf.verstuur() }
                    }
                }
            }
        }
        .interactiveDismissDisabled(!antwoord.isEmpty)
    }

    /// Per alinea, zodat een tekst van een uur het scherm niet laat haperen.
    private var alineas: [Substring] { tekst.split(separator: "\n") }

    private func verberg() {
        korf.verbergOok(woord)
        woord = ""
    }
}

/// Markdown van een taalmodel, regel voor regel: kopjes, lijstjes en gewone alinea's.
private struct Opgemaakt: View {
    let tekst: String

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            ForEach(Array(tekst.split(separator: "\n").enumerated()), id: \.offset) { _, regel in
                let r = regel.trimmingCharacters(in: .whitespaces)
                if r.hasPrefix("#") {
                    Text(inline(r.drop { $0 == "#" || $0 == " " })).font(.headline).padding(.top, 4)
                } else if r.hasPrefix("- ") || r.hasPrefix("* ") {
                    HStack(alignment: .firstTextBaseline) { Text("•"); Text(inline(r.dropFirst(2))) }
                } else {
                    Text(inline(r[...]))
                }
            }
        }
        .textSelection(.enabled)
    }

    private func inline(_ s: Substring) -> AttributedString {
        (try? AttributedString(markdown: String(s), options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace))) ?? AttributedString(String(s))
    }
}

/// De documentscanner van Apple: zoekt de randen van het vel en zet het recht.
private struct Scanner: UIViewControllerRepresentable {
    let klaar: (Result<[Data], any Error>) -> Void

    func makeCoordinator() -> Regelaar { Regelaar(klaar) }
    func makeUIViewController(context: Context) -> VNDocumentCameraViewController {
        let scherm = VNDocumentCameraViewController()
        scherm.delegate = context.coordinator
        return scherm
    }
    func updateUIViewController(_: VNDocumentCameraViewController, context: Context) {}

    final class Regelaar: NSObject, VNDocumentCameraViewControllerDelegate {
        let klaar: (Result<[Data], any Error>) -> Void
        init(_ klaar: @escaping (Result<[Data], any Error>) -> Void) { self.klaar = klaar }

        func documentCameraViewController(_: VNDocumentCameraViewController, didFinishWith scan: VNDocumentCameraScan) {
            klaar(.success((0..<scan.pageCount).compactMap { scan.imageOfPage(at: $0).jpegData(compressionQuality: 0.9) }))
        }
        func documentCameraViewControllerDidCancel(_: VNDocumentCameraViewController) { klaar(.success([])) }
        func documentCameraViewController(_: VNDocumentCameraViewController, didFailWithError error: any Error) { klaar(.failure(error)) }
    }
}
