import SwiftUI

/// De huisstijl van de webstudio (src/merk.css en public/logo.svg): honing, inkt en raat.
extension Color {
    static let honing = Color(red: 0.965, green: 0.718, blue: 0.235)
    static let inkt = Color(red: 0.118, green: 0.137, blue: 0.251)
    static let vlak = wissel(licht: 0xFBF6EC, donker: 0x12162B)
    static let paneel = wissel(licht: 0xFFFDF7, donker: 0x1B2140)
    static let raatrand = wissel(licht: 0x1E2340, donker: 0xF6B73C)
    static let raatvul = wissel(licht: 0xFFFFFF, donker: 0x1E2548)

    private static func wissel(licht: UInt32, donker: UInt32) -> Color {
        Color(UIColor { $0.userInterfaceStyle == .dark ? kleur(donker) : kleur(licht) })
    }
    private static func kleur(_ h: UInt32) -> UIColor {
        UIColor(red: CGFloat(h >> 16 & 255) / 255, green: CGFloat(h >> 8 & 255) / 255, blue: CGFloat(h & 255) / 255, alpha: 1)
    }

    /// Elke spreker een eigen kleur, licht genoeg voor letters in inkt.
    static func spreker(_ i: Int) -> Color {
        let kleuren: [UInt32] = [0xF6B73C, 0x8FC1EC, 0x9AD3AE, 0xF3A48F, 0xC4B2EA, 0xE8D06B]
        return Color(kleur(kleuren[i % kleuren.count]))
    }
}

/// Een cel van de raat, met de punt omhoog.
struct Zeshoek: Shape {
    func path(in r: CGRect) -> Path {
        Path { p in
            p.addLines([
                CGPoint(x: r.midX, y: r.minY), CGPoint(x: r.maxX, y: r.minY + r.height / 4), CGPoint(x: r.maxX, y: r.maxY - r.height / 4),
                CGPoint(x: r.midX, y: r.maxY), CGPoint(x: r.minX, y: r.maxY - r.height / 4), CGPoint(x: r.minX, y: r.minY + r.height / 4),
            ])
            p.closeSubpath()
        }
    }
}

/// Een raatcel met een symbool erin.
struct Cel: View {
    let symbool: String
    var vol = false
    var maat: CGFloat = 34

    var body: some View {
        Image(systemName: symbool)
            .font(.system(size: maat * 0.4, weight: .semibold))
            .foregroundStyle(vol ? Color.inkt : Color.raatrand)
            .frame(width: maat, height: maat * 1.15)
            .background { Zeshoek().fill(vol ? Color.honing : Color.raatvul) }
            .overlay { Zeshoek().stroke(vol ? Color.inkt : Color.raatrand, style: StrokeStyle(lineWidth: 1.6, lineJoin: .round)) }
            .accessibilityHidden(true)
    }
}

/// De bij uit het logo. Met `zoemt` wiebelt hij, tenzij het toestel om minder beweging vraagt.
struct BijTekening: View {
    var zoemt = false
    @Environment(\.accessibilityReduceMotion) private var rustig

    var body: some View {
        if zoemt, !rustig {
            tekening.phaseAnimator([-1.0, 1.0]) { bij, f in bij.rotationEffect(.degrees(f * 7)).offset(y: f * 2) } animation: { _ in .easeInOut(duration: 0.35) }
        } else { tekening }
    }

    private var tekening: some View {
        Canvas { vel, maat in
            vel.translateBy(x: maat.width * 0.42, y: maat.height * 0.62)
            vel.scaleBy(x: maat.width / 48, y: maat.width / 48)
            Self.teken(in: vel)
        }
        .aspectRatio(1, contentMode: .fit).accessibilityHidden(true)
    }

    /// Zelfde maten als in public/logo.svg.
    static func teken(in vel: GraphicsContext) {
        func ovaal(_ x: CGFloat, _ y: CGFloat, _ rx: CGFloat, _ ry: CGFloat) -> Path { Path(ellipseIn: CGRect(x: x - rx, y: y - ry, width: 2 * rx, height: 2 * ry)) }
        let inkt = GraphicsContext.Shading.color(.inkt)
        vel.fill(ovaal(0, 0, 17, 12), with: .color(.honing))
        vel.stroke(ovaal(0, 0, 17, 12), with: inkt, lineWidth: 2.5)
        for x in [-5.0, 4.0] {
            let streep = Path { p in p.move(to: CGPoint(x: x, y: -10.5)); p.addQuadCurve(to: CGPoint(x: x, y: 10.5), control: CGPoint(x: x - 2, y: 0)) }
            vel.stroke(streep, with: inkt, style: StrokeStyle(lineWidth: 4.5, lineCap: .round))
        }
        vel.fill(ovaal(17, -2, 7.5, 7.5), with: inkt)
        vel.fill(ovaal(19.5, -4, 2, 2), with: .color(.white))
        for (x, rx, ry, hoek) in [(-4.0, 8.0, 11.0, -25.0), (5.0, 7.0, 10.0, 20.0)] {
            var vleugel = vel
            vleugel.translateBy(x: x, y: -16)
            vleugel.rotate(by: .degrees(hoek))
            vleugel.fill(ovaal(0, 0, rx, ry), with: .color(Color(red: 0.86, green: 0.92, blue: 0.98).opacity(0.9)))
            vleugel.stroke(ovaal(0, 0, rx, ry), with: inkt, lineWidth: 2.5)
        }
    }
}

/// De kop van het beginscherm: de raatketting uit het logo.
struct Kop: View {
    var body: some View {
        VStack(spacing: 2) {
            Canvas { vel, maat in
                let schaal = min(maat.width / 300, maat.height / 172)
                vel.translateBy(x: (maat.width - 300 * schaal) / 2, y: 0)
                vel.scaleBy(x: schaal, y: schaal)
                vel.translateBy(x: -40, y: -8)
                let rand = GraphicsContext.Shading.color(.raatrand)
                let spoor = Path { p in
                    p.move(to: CGPoint(x: 90, y: 78))
                    p.addCurve(to: CGPoint(x: 180, y: 62), control1: CGPoint(x: 110, y: 25), control2: CGPoint(x: 160, y: 25))
                    p.addCurve(to: CGPoint(x: 268, y: 58), control1: CGPoint(x: 200, y: 25), control2: CGPoint(x: 250, y: 22))
                    p.addCurve(to: CGPoint(x: 300, y: 40), control1: CGPoint(x: 280, y: 40), control2: CGPoint(x: 292, y: 36))
                }
                vel.stroke(spoor, with: rand, style: StrokeStyle(lineWidth: 3, lineCap: .round, dash: [2, 9]))
                for (x, kleur) in [(90.0, Color.honing), (180.0, Color.raatvul), (270.0, Color.honing)] {
                    let cel = Zeshoek().path(in: CGRect(x: x - 33, y: 82, width: 66, height: 76))
                    vel.fill(cel, with: .color(kleur))
                    vel.stroke(cel, with: rand, style: StrokeStyle(lineWidth: 4, lineJoin: .round))
                    vel.fill(Path(ellipseIn: CGRect(x: x - 7, y: 113, width: 14, height: 14)), with: kleur == .raatvul ? rand : .color(.inkt))
                }
                vel.translateBy(x: 318, y: 46)
                vel.scaleBy(x: 1.15, y: 1.15)
                BijTekening.teken(in: vel)
            }
            .frame(height: 112)
            Text("Hummingbees").font(.system(.largeTitle, design: .rounded, weight: .bold)).foregroundStyle(Color.primary)
            Text("Kleine bijen die op je eigen toestel werken").font(.subheadline).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity).multilineTextAlignment(.center)
        .accessibilityElement(children: .combine)
    }
}

/// De raat achter de lijsten, met hier en daar een gevulde cel. Als vorm en niet als Canvas, zodat hij op een groot scherm scherp blijft.
private struct Raat: View {
    private struct Cellen: Shape {
        let gevuld: Bool
        func path(in r: CGRect) -> Path {
            let b: CGFloat = 56, h = b * 1.15
            var raat = Path()
            for (rij, y) in stride(from: r.minY - h / 2, to: r.maxY + h, by: h * 0.75).enumerated() {
                let begin: CGFloat = rij % 2 == 0 ? r.minX - b : r.minX - b / 2
                for (kolom, x) in stride(from: begin, to: r.maxX + b, by: b).enumerated()
                where !gevuld || (rij * 5 + kolom * 3) % 11 == 0 {
                    raat.addPath(Zeshoek().path(in: CGRect(x: x, y: y, width: b, height: h)))
                }
            }
            return raat
        }
    }

    var body: some View {
        ZStack {
            Color.vlak
            Cellen(gevuld: true).fill(Color.honing.opacity(0.14))
            Cellen(gevuld: false).stroke(Color.honing.opacity(0.42), lineWidth: 1.5)
        }
        .ignoresSafeArea().accessibilityHidden(true)
    }
}

extension View {
    /// Lijst of formulier op de raat.
    func opRaat() -> some View { scrollContentBackground(.hidden).background { Raat() } }
}
