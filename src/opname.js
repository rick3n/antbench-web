// Een opname die pas wordt uitgepakt als een model de losse samples nodig heeft. Voz leest een bestand zelf in
// stukjes; het vooraf helemaal uitpakken kost bij een uur audio honderden MB's, en dat is op een iPhone te veel.

/** Speelduur uit de kop van het bestand, zonder uitpakken; null als de browser die niet weet. */
export function duurUitKop(blob) {
  return new Promise((ok) => {
    const url = URL.createObjectURL(blob), el = document.createElement("video");
    const klaar = (v) => { clearTimeout(t); el.onloadedmetadata = el.onerror = null; el.removeAttribute("src"); URL.revokeObjectURL(url); ok(v); };
    const t = setTimeout(() => klaar(null), 5000);
    el.preload = "metadata";
    el.onloadedmetadata = () => klaar(Number.isFinite(el.duration) && el.duration > 0 ? el.duration : null);
    el.onerror = () => klaar(null);
    el.src = url;
  });
}

/**
 * { blob, duration, samples: null, sampleRate: null, pakUit }. Is de duur niet uit de kop te lezen, dan wordt het
 * bestand meteen uitgepakt; een onleesbaar bestand geeft zo direct een fout, net als voorheen.
 */
export async function maakOpname(blob, decodeer, leesDuur = duurUitKop) {
  const audio = { blob, duration: await leesDuur(blob), samples: null, sampleRate: null, pakUit: () => decodeer(blob) };
  if (audio.duration == null) await uitgepakt(audio);
  return audio;
}

/** Dezelfde opname, met samples. Pakt hooguit één keer uit. */
export async function uitgepakt(audio) {
  if (!audio.samples) Object.assign(audio, await audio.pakUit());
  return audio;
}

const geheugenfout = (e) => /memory|geheugen/i.test(String(e?.message ?? e));

/**
 * Transcribeer het bestand zelf zolang het niet is uitgepakt. Kan de browser het niet in stukjes lezen, dan alsnog
 * uitpakken; niet na een geheugenfout, want uitpakken vraagt juist meer.
 */
export async function transcribeer(audio, voz, opties, meld = () => {}) {
  if (!audio.samples) {
    try { return await voz(audio.blob, opties); }
    catch (e) {
      if (geheugenfout(e)) throw e;
      meld(`in stukjes lezen lukte niet (${e?.message ?? e}); opname wordt uitgepakt`);
      await uitgepakt(audio);
    }
  }
  return voz(audio, opties);
}
