"use strict";

const SIEGE_BIS_CHAMPION = 6; // Best of Ten: wer zuerst 6 Siege hat
const SPEICHER = "tippkick";
const $ = (id) => document.getElementById(id);

// ---------- Daten ----------
// teams:   [{ id, name }]
// spiele:  [{ id, datum, a, b, ta, tb, halbzeit, verlaengerung }]
// laufend: das aktuelle Spiel oder null
let daten = { teams: [], spiele: [], laufend: null };
try {
  daten = JSON.parse(localStorage.getItem(SPEICHER)) || daten;
} catch { /* unlesbarer Speicher: leer beginnen */ }

function speichern() {
  localStorage.setItem(SPEICHER, JSON.stringify(daten));
}
const neueId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const teamName = (id) => daten.teams.find((t) => t.id === id)?.name ?? "?";

// ---------- Hilfen ----------
function element(tag, text, klasse) {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (klasse) e.className = klasse;
  return e;
}

function zeige(id) {
  document.querySelectorAll(".seite").forEach((s) => { s.hidden = s.id !== id; });
  scrollTo(0, 0);
  displayAnlassen();
}

function frage(text, ja = "Ja", nurHinweis = false) {
  $("frageText").textContent = text;
  $("frageJa").textContent = ja;
  $("frageNein").hidden = nurHinweis;
  $("frage").returnValue = "";
  $("frage").showModal();
  return new Promise((fertig) => {
    $("frage").addEventListener("close", () => fertig($("frage").returnValue === "ja"), { once: true });
  });
}

function fuelleAuswahl(select, eintraege, wert) {
  select.replaceChildren(...eintraege.map(([id, text]) => {
    const o = element("option", text);
    o.value = id;
    return o;
  }));
  if (eintraege.some(([id]) => id === wert)) select.value = wert;
}

// Das Display bleibt an, solange die Anzeigentafel sichtbar ist.
let sperre = null;
async function displayAnlassen() {
  if (!("wakeLock" in navigator)) return;
  try {
    if (!$("spiel").hidden && document.visibilityState === "visible") {
      if (!sperre || sperre.released) sperre = await navigator.wakeLock.request("screen");
    } else if (sperre) {
      await sperre.release();
      sperre = null;
    }
  } catch { /* z. B. im Energiesparmodus nicht erlaubt */ }
}

// ---------- Start ----------
function zeigeStart() {
  const liste = daten.teams.map((t) => [t.id, t.name]);
  const letztes = daten.spiele.at(-1);
  fuelleAuswahl($("wahlA"), liste, $("wahlA").value || letztes?.a);
  fuelleAuswahl($("wahlB"), liste, $("wahlB").value || letztes?.b);
  if (liste.length > 1 && $("wahlA").value === $("wahlB").value) {
    $("wahlB").value = liste.find(([id]) => id !== $("wahlA").value)[0];
  }
  $("teamListe").replaceChildren(...daten.teams.map((t) => {
    const li = element("li", t.name);
    // Mannschaften mit Spielen bleiben erhalten, sonst wäre die Historie kaputt.
    if (!daten.spiele.some((s) => s.a === t.id || s.b === t.id)) {
      const b = element("button", "Löschen", "klein");
      b.onclick = async () => {
        if (!await frage(`Mannschaft „${t.name}“ löschen?`, "Löschen")) return;
        daten.teams = daten.teams.filter((x) => x !== t);
        speichern();
        zeigeStart();
      };
      li.append(b);
    }
    return li;
  }));
  pruefeStart();
  zeige("start");
}

function pruefeStart() {
  const zuWenig = daten.teams.length < 2;
  const gleich = $("wahlA").value === $("wahlB").value;
  $("anpfiff").disabled = zuWenig || gleich;
  $("startHinweis").textContent = zuWenig ? "Lege zuerst zwei Mannschaften an."
    : gleich ? "Wähle zwei verschiedene Mannschaften." : "";
}
$("wahlA").onchange = $("wahlB").onchange = pruefeStart;

$("teamForm").onsubmit = (e) => {
  e.preventDefault();
  const name = $("teamName").value.trim();
  if (!name) return;
  if (daten.teams.some((t) => t.name.toLowerCase() === name.toLowerCase())) {
    $("startHinweis").textContent = `„${name}“ gibt es schon.`;
    return;
  }
  daten.teams.push({ id: neueId(), name });
  speichern();
  $("teamName").value = "";
  zeigeStart();
};

$("hymne").onclick = async () => {
  if (hymneLaeuft()) return hymneStoppen();
  $("hymne").textContent = "Hymne stoppen";
  const ok = await hymneStarten(() => { $("hymne").textContent = "Hymne abspielen"; });
  if (!ok) $("startHinweis").textContent = "Die Hymne konnte nicht geladen werden.";
};

$("anpfiff").onclick = () => {
  hymneStoppen();
  daten.laufend = {
    a: $("wahlA").value, b: $("wahlB").value,
    tore: [],            // [{ team: "a" | "b", zeit }]
    vorher: 0,           // bereits gespielte Millisekunden
    seit: Date.now(),    // Zeitpunkt des letzten Starts, null = Uhr steht
    phase: "1. Halbzeit",
    halbzeit: null,      // Halbzeitstand, z. B. "2:1"
    pause: null,         // null | "stop" | "halbzeit" | "unentschieden"
    ende: null,          // Id des gespeicherten Spiels nach dem Abpfiff
  };
  speichern();
  zeigeSpiel();
};

// ---------- Spiel ----------
const spielzeit = (s) => s.vorher + (s.seit ? Date.now() - s.seit : 0);
const anzahl = (s, team) => s.tore.filter((t) => t.team === team).length;

function zeitText(ms) {
  const sek = Math.floor(ms / 1000);
  return String(Math.floor(sek / 60)).padStart(2, "0") + ":" + String(sek % 60).padStart(2, "0");
}

function uhrAnhalten(grund) {
  const s = daten.laufend;
  s.vorher = spielzeit(s);
  s.seit = null;
  s.pause = grund;
}
function uhrStarten() {
  daten.laufend.seit = Date.now();
  daten.laufend.pause = null;
}

function zeigeSpiel() {
  const s = daten.laufend;
  const ta = anzahl(s, "a"), tb = anzahl(s, "b");
  // Torkorrektur nach unentschiedenem Abpfiff: normal weiterspielen oder neu abpfeifen.
  if (s.pause === "unentschieden" && ta !== tb) s.pause = "stop";
  $("nameA").textContent = teamName(s.a);
  $("nameB").textContent = teamName(s.b);
  $("toreA").textContent = ta;
  $("toreB").textContent = tb;
  $("minusA").disabled = ta === 0;
  $("minusB").disabled = tb === 0;
  $("uhr").textContent = zeitText(spielzeit(s));
  $("phase").textContent = {
    stop: s.phase + " – unterbrochen",
    halbzeit: "Halbzeitpause",
    unentschieden: "Unentschieden",
  }[s.pause] ?? s.phase;

  $("stop").textContent = !s.pause ? "Stop" : s.pause === "halbzeit" ? "2. Halbzeit" : "Weiter";
  $("stop").classList.toggle("wichtig", s.pause === "stop" || s.pause === "halbzeit");
  $("stop").hidden = s.pause === "unentschieden";
  $("halbzeit").disabled = s.phase !== "1. Halbzeit" || s.pause === "halbzeit";
  $("halbzeit").hidden = s.pause === "unentschieden";
  $("verlaengerung").hidden = s.pause !== "unentschieden";

  let a = 0, b = 0;
  const folge = s.tore.map((t) => {
    if (t.team === "a") a++; else b++;
    return `${zeitText(t.zeit)} ${teamName(s[t.team])} ${a}:${b}`;
  });
  $("torfolge").replaceChildren(...folge.slice(-10).map((t) => element("li", t)));
  zeige("spiel");
}

function tor(team) {
  const s = daten.laufend;
  s.tore.push({ team, zeit: spielzeit(s) });
  speichern();
  zeigeSpiel();
  jubel();
}
function torZurueck(team) {
  const s = daten.laufend;
  const i = s.tore.findLastIndex((t) => t.team === team);
  if (i < 0) return;
  s.tore.splice(i, 1);
  speichern();
  zeigeSpiel();
}
$("plusA").onclick = () => tor("a");
$("plusB").onclick = () => tor("b");
$("minusA").onclick = () => torZurueck("a");
$("minusB").onclick = () => torZurueck("b");

$("stop").onclick = () => {
  const s = daten.laufend;
  if (!s.pause) uhrAnhalten("stop");
  else {
    if (s.pause === "halbzeit") s.phase = "2. Halbzeit";
    uhrStarten();
  }
  speichern();
  zeigeSpiel();
};

$("halbzeit").onclick = () => {
  const s = daten.laufend;
  uhrAnhalten("halbzeit");
  s.halbzeit = `${anzahl(s, "a")}:${anzahl(s, "b")}`;
  speichern();
  zeigeSpiel();
  halbzeitPfiff();
};

$("verlaengerung").onclick = () => {
  daten.laufend.phase = "Verlängerung";
  uhrStarten();
  speichern();
  zeigeSpiel();
};

$("abpfiff").onclick = async () => {
  if (!await frage("Spiel wirklich abpfeifen?", "Abpfiff")) return;
  const s = daten.laufend;
  const ta = anzahl(s, "a"), tb = anzahl(s, "b");
  uhrAnhalten("unentschieden");
  abpfiffPfiff();
  if (ta === tb) {
    speichern();
    zeigeSpiel();
    return;
  }
  s.ende = neueId();
  daten.spiele.push({
    id: s.ende, datum: new Date().toISOString(), a: s.a, b: s.b, ta, tb,
    halbzeit: s.halbzeit, verlaengerung: s.phase === "Verlängerung",
  });
  speichern();
  zeigeSieger();
};

setInterval(() => {
  if (daten.laufend?.seit) $("uhr").textContent = zeitText(spielzeit(daten.laufend));
}, 200);

// Spielstand laufend sichern, damit ein Schließen höchstens Sekunden kostet.
function zwischenstand() {
  const s = daten.laufend;
  if (!s?.seit) return;
  s.vorher = spielzeit(s);
  s.seit = Date.now();
  speichern();
}
setInterval(zwischenstand, 5000);
document.addEventListener("visibilitychange", () => { zwischenstand(); displayAnlassen(); });

// ---------- Sieger ----------
function zeigeSieger() {
  const spiel = daten.spiele.find((x) => x.id === daten.laufend.ende);
  const sieger = spiel.ta > spiel.tb ? spiel.a : spiel.b;
  const serie = serienVon(spiel.a, spiel.b).find((x) => x.spiele.includes(spiel));
  $("siegerTitel").textContent = serie.champion ? "Champion im Best of Ten" : "Sieger";
  $("siegerName").textContent = teamName(sieger);
  $("siegerErgebnis").textContent =
    `${teamName(spiel.a)} ${spiel.ta}:${spiel.tb} ${teamName(spiel.b)}${zusatz(spiel)}`;
  zeige("sieger");
}
$("siegerFertig").onclick = () => { daten.laufend = null; speichern(); zeigeStart(); };
$("siegerHistorie").onclick = () => {
  const { a, b } = daten.laufend;
  daten.laufend = null;
  speichern();
  zeigeHistorie(paarId(a, b));
};
$("abpfiffZurueck").onclick = () => {
  const s = daten.laufend;
  daten.spiele = daten.spiele.filter((x) => x.id !== s.ende);
  s.ende = null;
  s.pause = "stop";
  speichern();
  zeigeSpiel();
};

// ---------- Historie ----------
const paarId = (a, b) => [a, b].sort().join("|");
function zusatz(s) {
  const teile = [];
  if (s.verlaengerung) teile.push("n. V.");
  if (s.halbzeit) teile.push("Halbzeit " + s.halbzeit);
  return teile.length ? ` (${teile.join(", ")})` : "";
}

// Teilt alle Spiele einer Paarung in Serien auf. Mit dem 6. Sieg endet eine Serie.
function serienVon(a, b) {
  const spiele = daten.spiele.filter((s) => paarId(s.a, s.b) === paarId(a, b))
    .sort((x, y) => x.datum.localeCompare(y.datum));
  const serien = [];
  for (const s of spiele) {
    if (!serien.length || serien.at(-1).champion) {
      serien.push({ spiele: [], siege: { [a]: 0, [b]: 0 }, champion: null });
    }
    const serie = serien.at(-1);
    const sieger = s.ta > s.tb ? s.a : s.b;
    serie.spiele.push(s);
    serie.siege[sieger]++;
    if (serie.siege[sieger] === SIEGE_BIS_CHAMPION) serie.champion = sieger;
  }
  return serien;
}

function zeigeHistorie(paar = $("paarung").value) {
  const paare = [...new Set(daten.spiele.map((s) => paarId(s.a, s.b)))];
  fuelleAuswahl($("paarung"), paare.map((p) => [p, p.split("|").map(teamName).join(" – ")]), paar);
  const liste = daten.teams.map((t) => [t.id, t.name]);
  fuelleAuswahl($("nA"), liste, $("nA").value);
  fuelleAuswahl($("nB"), liste, $("nB").value || liste[1]?.[0]);

  if (!paare.length) {
    $("serien").replaceChildren(element("p", "Noch keine Spiele gespeichert."));
  } else {
    const [a, b] = $("paarung").value.split("|");
    const serien = serienVon(a, b);
    $("serien").replaceChildren(...serien.map((serie, i) => serieAnzeigen(serie, i + 1, a, b)).reverse());
  }
  zeige("historie");
}

function serieAnzeigen(serie, nummer, a, b) {
  const kasten = element("section", undefined, "serie");
  kasten.append(
    element("h2", `Serie ${nummer} – Best of Ten`),
    element("p", `${teamName(a)} ${serie.siege[a]} : ${serie.siege[b]} ${teamName(b)}`, "stand"),
  );
  if (serie.champion) {
    kasten.append(element("p", `🏆 Champion: ${teamName(serie.champion)}`, "champion"));
  } else {
    kasten.append(element("p", `Siege bis zum Titel: ${teamName(a)} noch ${SIEGE_BIS_CHAMPION - serie.siege[a]}, ${teamName(b)} noch ${SIEGE_BIS_CHAMPION - serie.siege[b]}`));
  }
  const tabelle = element("table");
  const kopf = element("tr");
  kopf.append(...["Datum", "Ergebnis", "Sieger", ""].map((t) => element("th", t)));
  tabelle.append(kopf);
  for (const s of serie.spiele) {
    const zeile = element("tr");
    const datum = new Date(s.datum).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
    const ergebnis = `${teamName(s.a)} ${s.ta}:${s.tb} ${teamName(s.b)}`;
    const loeschen = element("button", "Löschen", "klein");
    loeschen.onclick = async () => {
      if (!await frage(`Spiel vom ${datum} (${ergebnis}) löschen?`, "Löschen")) return;
      daten.spiele = daten.spiele.filter((x) => x !== s);
      speichern();
      zeigeHistorie();
    };
    const aktion = element("td");
    aktion.append(loeschen);
    zeile.append(element("td", datum), element("td", ergebnis + zusatz(s)),
      element("td", teamName(s.ta > s.tb ? s.a : s.b)), aktion);
    tabelle.append(zeile);
  }
  kasten.append(tabelle);
  return kasten;
}

$("paarung").onchange = () => zeigeHistorie();
$("zurHistorie").onclick = () => {
  hymneStoppen();
  zeigeHistorie(paarId($("wahlA").value, $("wahlB").value));
};
$("historieZurueck").onclick = zeigeStart;

$("nachtrag").onsubmit = async (e) => {
  e.preventDefault();
  const a = $("nA").value, b = $("nB").value;
  const ta = Number($("nTa").value), tb = Number($("nTb").value);
  if (!a || !b || a === b) return frage("Bitte zwei verschiedene Mannschaften wählen.", "OK", true);
  if (ta === tb) return frage("Ein Spiel braucht einen Sieger. Bitte das Ergebnis nach Verlängerung eintragen.", "OK", true);
  daten.spiele.push({ id: neueId(), datum: $("nDatum").value, a, b, ta, tb, halbzeit: null, verlaengerung: false });
  speichern();
  $("nachtrag").reset();
  zeigeHistorie(paarId(a, b));
};

// ---------- Datensicherung ----------
$("exportieren").onclick = () => {
  const link = element("a");
  const inhalt = JSON.stringify({ teams: daten.teams, spiele: daten.spiele }, null, 2);
  link.href = URL.createObjectURL(new Blob([inhalt], { type: "application/json" }));
  link.download = `tippkick-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
};
$("importieren").onclick = () => $("importDatei").click();
$("importDatei").onchange = async () => {
  const datei = $("importDatei").files[0];
  $("importDatei").value = "";
  if (!datei) return;
  let neu;
  try { neu = JSON.parse(await datei.text()); } catch { /* wird unten gemeldet */ }
  const ids = Array.isArray(neu?.teams) ? neu.teams.map((t) => t?.id) : [];
  const gueltig = Array.isArray(neu?.teams) && Array.isArray(neu?.spiele)
    && neu.teams.every((t) => typeof t?.id === "string" && typeof t.name === "string")
    && neu.spiele.every((s) => ids.includes(s?.a) && ids.includes(s.b) && s.a !== s.b
      && Number.isInteger(s.ta) && Number.isInteger(s.tb) && s.ta !== s.tb
      && !Number.isNaN(Date.parse(s.datum)));
  if (!gueltig) return frage("Das ist keine gültige Tippkick-Sicherung.", "OK", true);
  if (!await frage(`Sicherung mit ${neu.spiele.length} Spielen laden? Die jetzigen Daten werden ersetzt.`, "Laden")) return;
  daten = { teams: neu.teams, spiele: neu.spiele, laufend: null };
  speichern();
  zeigeHistorie();
};

// ---------- App starten ----------
if (daten.laufend?.ende) {
  zeigeSieger();
} else if (daten.laufend) {
  // Nach dem Schließen geht es angehalten beim letzten Zwischenstand weiter.
  if (daten.laufend.seit) {
    daten.laufend.seit = null;
    daten.laufend.pause = "stop";
    speichern();
  }
  zeigeSpiel();
} else {
  zeigeStart();
}
navigator.storage?.persist?.();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
