"use strict";

// Ausschnitte für den Torjubel: Datei, Startsekunde und Lautstärke.
// Eigene Aufnahmen: Datei in den Ordner "toene" legen, hier und in sw.js eintragen.
const JUBEL = [
  { datei: "jubel7.ogg", ab: 31, laut: 1 },
  { datei: "jubel7.ogg", ab: 36, laut: 1 },
  { datei: "jubel1.ogg", ab: 0.5, laut: 1.2 },
  { datei: "jubel2.ogg", ab: 1, laut: 3 },
  { datei: "jubel3.ogg", ab: 1, laut: 5 },
  { datei: "jubel4.wav", ab: 0.7, laut: 2 },
  { datei: "jubel5.ogg", ab: 8, laut: 2.2 },
  { datei: "jubel6.ogg", ab: 0, laut: 1.2 },
];
const JUBEL_SEKUNDEN = 5;

const audio = new AudioContext();
const ausgang = audio.createDynamicsCompressor(); // verhindert Übersteuern
ausgang.connect(audio.destination);

// Browser erlauben Töne erst nach der ersten Berührung.
document.addEventListener("pointerdown", () => audio.resume());

const geladen = {};
function lade(datei) {
  geladen[datei] ??= fetch("toene/" + datei)
    .then((r) => { if (!r.ok) throw new Error(datei + " fehlt"); return r.arrayBuffer(); })
    .then((b) => audio.decodeAudioData(b))
    .catch((e) => { delete geladen[datei]; throw e; });
  return geladen[datei];
}
JUBEL.forEach((j) => lade(j.datei).catch(console.warn));

// ---------- Torjubel ----------
let letzterJubel = -1;
let jubelQuelle = null;
let jubelNummer = 0;

function jubelStoppen() {
  jubelNummer++;
  jubelQuelle?.stop();
  jubelQuelle = null;
}

async function jubel() {
  jubelStoppen();
  const nummer = jubelNummer;
  let i;
  do i = Math.floor(Math.random() * JUBEL.length); while (i === letzterJubel);
  letzterJubel = i;
  const { datei, ab, laut } = JUBEL[i];
  try {
    const puffer = await lade(datei);
    if (nummer !== jubelNummer) return; // inzwischen kam ein anderer Ton
    const start = audio.currentTime;
    const lautstaerke = audio.createGain();
    lautstaerke.gain.setValueAtTime(laut, start);
    lautstaerke.gain.setValueAtTime(laut, start + JUBEL_SEKUNDEN - 1.5);
    lautstaerke.gain.linearRampToValueAtTime(0, start + JUBEL_SEKUNDEN);
    jubelQuelle = audio.createBufferSource();
    jubelQuelle.buffer = puffer;
    jubelQuelle.connect(lautstaerke).connect(ausgang);
    jubelQuelle.start(start, ab, JUBEL_SEKUNDEN);
  } catch (e) { console.warn(e); }
}

// ---------- Hymne ----------
let hymne = null;
const hymneLaeuft = () => hymne !== null;

function hymneStoppen() {
  const h = hymne;
  hymne = null;
  h?.quelle?.stop();
  h?.amEnde();
}

async function hymneStarten(amEnde) {
  const h = { quelle: null, amEnde };
  hymne = h;
  try {
    const puffer = await lade("hymne.ogg");
    if (hymne !== h) return true; // beim Laden schon gestoppt
    h.quelle = audio.createBufferSource();
    h.quelle.buffer = puffer;
    h.quelle.connect(ausgang);
    h.quelle.onended = () => { if (hymne === h) hymneStoppen(); };
    h.quelle.start();
    return true;
  } catch (e) {
    console.warn(e);
    if (hymne === h) hymneStoppen();
    return false;
  }
}

// ---------- Pfiffe ----------
// Trillerpfeife: zwei hohe Töne, deren Höhe und Lautstärke schnell schwanken.
function pfiff(start, dauer) {
  const huelle = audio.createGain();
  huelle.gain.setValueAtTime(0, start);
  huelle.gain.linearRampToValueAtTime(0.35, start + 0.02);
  huelle.gain.setValueAtTime(0.35, start + dauer - 0.05);
  huelle.gain.linearRampToValueAtTime(0, start + dauer);
  const triller = audio.createGain();
  triller.gain.value = 0.6;
  triller.connect(huelle).connect(ausgang);

  const kugel = audio.createOscillator();
  kugel.frequency.value = 38;
  const tiefe = audio.createGain();
  tiefe.gain.value = 0.4;
  kugel.connect(tiefe).connect(triller.gain);
  const hoehe = audio.createGain();
  hoehe.gain.value = 90;
  kugel.connect(hoehe);

  for (const f of [2750, 3150]) {
    const ton = audio.createOscillator();
    ton.type = "triangle";
    ton.frequency.value = f;
    hoehe.connect(ton.frequency);
    ton.connect(triller);
    ton.start(start);
    ton.stop(start + dauer);
  }
  kugel.start(start);
  kugel.stop(start + dauer);
}

function pfeifen(dauern) {
  jubelStoppen();
  let t = audio.currentTime + 0.05;
  for (const d of dauern) { pfiff(t, d); t += d + 0.18; }
}
const halbzeitPfiff = () => pfeifen([0.35, 1.0]);
const abpfiffPfiff = () => pfeifen([0.35, 0.35, 1.6]);
