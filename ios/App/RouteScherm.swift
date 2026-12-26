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
                } footer: { Text(route.uitleg) }
            }
            Section(route.bijen.count > 1 ? "Bijen" : "") { ForEach(korf.stappen) { StapRij(stap: $0) } }
            if korf.isKlaar, let honing = korf.honing { uitkomst(honing) }
        }
        .navigationTitle(route.naam).navigationBarTitleDisplayMode(.inline)
        .safeAreaInset(edge: .bottom) { if korf.honing != nil { knoppen } }
        .onAppear { korf.kies(route) }
        .fileImporter(isPresented: $bestandKiezen, allowedContentTypes: route.soort == .opname ? [.audio, .movie] : [.image, .pdf],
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
            Button("Kies een opname", systemImage: "folder") { bestandKiezen = true }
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

    private func uitkomst(_ honing: Honing) -> some View {
        Section("Uitkomst") {
            Opgemaakt(tekst: honing.tekst)
            Button("Kopieer", systemImage: "doc.on.doc") { UIPasteboard.general.string = honing.tekst }
            ShareLink(item: honing.tekst)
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
                if korf.isMislukt { Button("Probeer opnieuw") { korf.hervat() }.buttonStyle(.borderedProminent) }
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
            DisclosureGroup { Text(stap.tekst).font(.callout).textSelection(.enabled) } label: { kop }
        }
    }

    private var kop: some View {
        HStack(alignment: .firstTextBaseline, spacing: 12) {
            Image(systemName: stap.bij.symbool).foregroundStyle(.tint).frame(width: 28)
            VStack(alignment: .leading, spacing: 4) {
                Text(stap.bij.naam).font(.headline)
                switch stap.toestand {
                case .wacht: Text(stap.bij.uitleg).font(.subheadline).foregroundStyle(.secondary)
                case .bezig(let wat, let deel):
                    Text(wat).font(.subheadline)
                    if let deel { ProgressView(value: min(max(deel, 0), 1)) } else { ProgressView() }
                case .klaar(let wat): Label(wat, systemImage: "checkmark").font(.subheadline).foregroundStyle(.secondary)
                case .mislukt(let waarom): Label(waarom, systemImage: "exclamationmark.triangle").font(.subheadline).foregroundStyle(.red)
                }
            }
        }
    }
}

/// Laat vóór het versturen precies zien wat er weggaat.
private struct VerzendScherm: View {
    let korf: Korf
    @State private var woord = ""

    var body: some View {
        NavigationStack {
            List {
                Section {
                    HStack {
                        TextField("Nog een naam of woord verbergen", text: $woord).autocorrectionDisabled().onSubmit(verberg)
                        Button("Verberg", action: verberg).disabled(woord.trimmingCharacters(in: .whitespaces).count < 2)
                    }
                } footer: { Text("Lees de tekst na: een model kan een naam missen.") }
                Section("Dit gaat naar \(korf.verzending?.naar ?? "")") {
                    Text(korf.verzending?.honing.tekst ?? "").textSelection(.enabled)
                }
            }
            .navigationTitle("Versturen?").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Niet versturen") { korf.beantwoord(nil) } }
                ToolbarItem(placement: .confirmationAction) { Button("Verstuur") { korf.verstuur() } }
            }
        }
    }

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
