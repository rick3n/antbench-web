// Stroomlaag achter de korf: dunne draden tussen buurvakjes, met pulsjes die erlangs lopen.
// Eén canvas dat de kaart volgt (schuiven en zoomen) door elke beeldje de stand van `zicht` te lezen.
// Puur versiering: geen invloed op de korf zelf, en stil als de gebruiker minder beweging wil.

const rustig = matchMedia("(prefers-reduced-motion: reduce)");

/** De zes buren van een vakje in een rooster waarvan de oneven rijen een half vakje opschuiven. */
const buren = (r, c) => {
  const o = r & 1 ? 0 : -1;
  return [[r, c - 1], [r, c + 1], [r - 1, c + o], [r - 1, c + o + 1], [r + 1, c + o], [r + 1, c + o + 1]];
};

/**
 * @param {{ zicht: () => {x:number,y:number,z:number}, maat: () => {pw:number,ph:number}, rem: () => number }} bron
 * @returns {HTMLCanvasElement} zet hem als eerste kind in het venster van de korf
 */
export function stroomlaag({ zicht, maat, rem }) {
  const doek = document.createElement("canvas");
  doek.className = "stroom"; doek.setAttribute("aria-hidden", "true");
  const g = doek.getContext("2d");
  let pulsen = [], vorige = 0, lijn = "#8884", puls = "#F6B73C", kleurTeller = 0;

  /** Midden van de zeshoek van vakje (r, c), in schermpixels binnen het venster. */
  const midden = (r, c, z, o, m, e) => [o.x + (c * m.pw + (r & 1 ? m.pw / 2 : 0) + 4.2 * e) * z, o.y + (r * m.ph + 2.3 * e) * z];

  function nieuwePuls(r0, r1, c0, c1) {
    const r = r0 + Math.floor(Math.random() * (r1 - r0 + 1)), c = c0 + Math.floor(Math.random() * (c1 - c0 + 1));
    const [nr, nc] = buren(r, c)[Math.floor(Math.random() * 6)];
    return { r, c, nr, nc, t: 0, duur: 900 + Math.random() * 900, wacht: Math.random() * 2500 };
  }

  function teken(nu) {
    requestAnimationFrame(teken);
    const venster = doek.parentElement;
    if (!venster || document.hidden || !doek.offsetParent) return;
    const stil = rustig.matches;
    if (nu - vorige < (stil ? 800 : 33)) return;           // ± 30 beeldjes per seconde; stil: af en toe bijwerken
    const dt = Math.min(100, nu - vorige); vorige = nu;

    const b = venster.clientWidth, h = venster.clientHeight, dpr = Math.min(2, devicePixelRatio || 1);
    if (doek.width !== Math.round(b * dpr) || doek.height !== Math.round(h * dpr)) { doek.width = Math.round(b * dpr); doek.height = Math.round(h * dpr); }
    if (kleurTeller-- <= 0) {                               // kleuren volgen het thema
      const s = getComputedStyle(doek); kleurTeller = 20;
      lijn = s.getPropertyValue("--stroom-lijn").trim() || lijn; puls = s.getPropertyValue("--stroom-puls").trim() || puls;
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, b, h);

    const o = zicht(), z = o.z, m = maat(), e = rem();
    const r0 = Math.floor(-o.y / (m.ph * z)) - 1, r1 = Math.ceil((h - o.y) / (m.ph * z)) + 1;
    const c0 = Math.floor(-o.x / (m.pw * z)) - 2, c1 = Math.ceil((b - o.x) / (m.pw * z)) + 1;
    if ((r1 - r0) * (c1 - c0) > 4000) return;
    const rand = 2.25 * e * z;                              // draden stoppen bij de rand van de zeshoek

    /** Het stuk draad tussen twee middens, ingekort tot buiten de zeshoeken. */
    const draad = (r, c, nr, nc) => {
      const [x1, y1] = midden(r, c, z, o, m, e), [x2, y2] = midden(nr, nc, z, o, m, e);
      const d = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / d, uy = (y2 - y1) / d;
      return [x1 + ux * rand, y1 + uy * rand, x2 - ux * rand, y2 - uy * rand];
    };

    g.lineCap = "round"; g.lineWidth = Math.max(1, 1.4 * z); g.strokeStyle = lijn; g.beginPath();
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const k = r & 1 ? 0 : -1;
      for (const [nr, nc] of [[r, c + 1], [r + 1, c + k], [r + 1, c + k + 1]]) { const [x1, y1, x2, y2] = draad(r, c, nr, nc); g.moveTo(x1, y1); g.lineTo(x2, y2); }
    }
    g.stroke();
    if (stil) return;

    const aantal = Math.max(3, Math.min(16, Math.round((r1 - r0) * (c1 - c0) / 5)));
    while (pulsen.length < aantal) pulsen.push(nieuwePuls(r0, r1, c0, c1));
    pulsen.length = aantal;
    g.strokeStyle = puls; g.fillStyle = puls; g.shadowColor = puls;
    for (let i = 0; i < pulsen.length; i++) {
      let p = pulsen[i];
      if (p.wacht > 0) { p.wacht -= dt; continue; }
      p.t += dt / p.duur;
      if (p.t >= 1) {                                       // aangekomen: door naar een volgende buur, niet terug
        const opties = buren(p.nr, p.nc).filter(([r, c]) => r !== p.r || c !== p.c);
        const [nr, nc] = opties[Math.floor(Math.random() * opties.length)];
        p = pulsen[i] = Math.random() < 0.3 || p.nr < r0 || p.nr > r1 || p.nc < c0 || p.nc > c1
          ? nieuwePuls(r0, r1, c0, c1)
          : { r: p.nr, c: p.nc, nr, nc, t: 0, duur: p.duur, wacht: 0 };
        if (p.wacht > 0) continue;
      }
      const [x1, y1, x2, y2] = draad(p.r, p.c, p.nr, p.nc);
      const kop = p.t, staart = Math.max(0, p.t - 0.35), zacht = Math.sin(Math.PI * p.t);
      g.globalAlpha = 0.25 + 0.75 * zacht; g.shadowBlur = 8 * z; g.lineWidth = Math.max(1.5, 2.6 * z);
      g.beginPath(); g.moveTo(x1 + (x2 - x1) * staart, y1 + (y2 - y1) * staart); g.lineTo(x1 + (x2 - x1) * kop, y1 + (y2 - y1) * kop); g.stroke();
      g.beginPath(); g.arc(x1 + (x2 - x1) * kop, y1 + (y2 - y1) * kop, Math.max(1.5, 2.4 * z), 0, 7); g.fill();
    }
    g.globalAlpha = 1; g.shadowBlur = 0;
  }
  requestAnimationFrame(teken);
  return doek;
}
