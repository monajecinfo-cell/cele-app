// Célè Volontariat — application de coordination des volontaires (MoNaJeC)
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc, collection, query, where, orderBy, limit,
  onSnapshot, serverTimestamp, writeBatch
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

/* ---------- Configuration ---------- */
const firebaseConfig = {
  apiKey: "AIzaSyAbacKlj-YoRd2MPv04ecCfiQOEqWLzBVs",
  authDomain: "cele-volontariat.firebaseapp.com",
  projectId: "cele-volontariat",
  storageBucket: "cele-volontariat.firebasestorage.app",
  messagingSenderId: "735126404367",
  appId: "1:735126404367:web:86f7bb8195c10ed576127a"
};
const DOMAINE = "cele-volontariat.app"; // sert seulement à fabriquer l'identifiant : téléphone@domaine

const POLES = {
  "1": { nom: "Accueil et Orientation", court: "Accueil", couleur: "#1e66d0", chasuble: "Bleu", cible: 55 },
  "2": { nom: "Assistance aux Personnes Vulnérables", court: "Vulnérables", couleur: "#1f9d55", chasuble: "Vert", cible: 75 },
  "3": { nom: "Logistique et Appui", court: "Logistique", couleur: "#ef7d14", chasuble: "Orange", cible: 36 },
  "4": { nom: "Assistance Sociale et Solidarité", court: "Social", couleur: "#7b3fbf", chasuble: "Violet", cible: 18 },
  "5": { nom: "Prévention, Veille et Liaison Sanitaire", court: "Prévention", couleur: "#d62b2b", chasuble: "Rouge", cible: 18 },
  "6": { nom: "Communication et Coordination", court: "Coordination", couleur: "#c99a06", chasuble: "Jaune or", cible: 18 }
};
const EFFECTIF = 220;
const QUARTS = ["06 h – 12 h", "12 h – 18 h", "18 h – 00 h", "00 h – 06 h"];
const ROLES = { coord: "Coordination nationale", resp: "Responsable de pôle", chef: "Chef d'équipe", vol: "Volontaire" };
const TYPES = [
  { id: "malaise", label: "Malaise / épuisement", ic: "⚠️" },
  { id: "vulnerable", label: "Personne à accompagner", ic: "♿" },
  { id: "perdu", label: "Enfant ou personne perdue", ic: "🧒" },
  { id: "detresse", label: "Pèlerin en détresse", ic: "✋" },
  { id: "danger", label: "Obstacle / danger", ic: "⛔" },
  { id: "logistique", label: "Besoin logistique", ic: "📦" },
  { id: "parade", label: "Parade du Chef Mondial", ic: "⭐" },
  { id: "dignitaire", label: "Présence d'un dignitaire", ic: "🎖️" },
  { id: "contreordre", label: "Contre-ordre sur le terrain", ic: "🔄" },
  { id: "autre", label: "Autre", ic: "💬" }
];
const LIEUX = ["Point Célè 1", "Point Célè 2", "Point Célè 3", "Point Célè 4", "Poste central", "Autre lieu"];
const SUITES = ["Résolu sur place", "Orienté vers les secours", "Orienté vers un service", "Sans suite"];

/* ---------- Firebase ---------- */
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
let db;
try {
  db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
} catch (e) {
  db = initializeFirestore(app, {});
}
let auth2 = null; // instance secondaire pour créer les comptes sans déconnecter la coordination
function authSecondaire() {
  if (!auth2) auth2 = getAuth(initializeApp(firebaseConfig, "secondaire"));
  return auth2;
}

/* ---------- État ---------- */
const S = {
  user: null, moi: null, membres: {}, annonces: [], signalements: [], infos: {},
  vue: "accueil", init: null, abos: [], demarre: false, enLigne: navigator.onLine,
  connusSig: null, connusAnn: null, filtrePoste: "nouveau", filtreMembres: "", installer: null
};
const $ = (s, r = document) => r.querySelector(s);
const main = $("#app");

/* ---------- Outils ---------- */
const h = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function telNorm(t) {
  let d = String(t || "").replace(/\D/g, "");
  if (d.startsWith("00229")) d = d.slice(5);
  else if (d.startsWith("229") && d.length === 13) d = d.slice(3);
  return d;
}
const emailDe = (tel) => `${telNorm(tel)}@${DOMAINE}`;
const telAffiche = (t) => { const d = telNorm(t); return d.replace(/(\d{2})(?=\d)/g, "$1 ").trim(); };
const waLien = (t, txt = "") => `https://wa.me/229${telNorm(t)}${txt ? "?text=" + encodeURIComponent(txt) : ""}`;
function depuis(ms) {
  if (!ms) return "";
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return "à l'instant";
  if (m < 60) return `il y a ${m} min`;
  if (m < 24 * 60) return `il y a ${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
  return dateHeure(ms);
}
function dateHeure(ms) {
  const d = new Date(ms);
  return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" }) + " " + d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}
function pinAleatoire() {
  const a = new Uint32Array(1); crypto.getRandomValues(a);
  return String(100000 + (a[0] % 900000));
}
let toastT;
function toast(msg, ms = 3200) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("on");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), ms);
}
function alerter() {
  try { navigator.vibrate && navigator.vibrate([300, 120, 300]); } catch (e) {}
  try {
    const c = new (window.AudioContext || window.webkitAudioContext)();
    const o = c.createOscillator(); const g = c.createGain();
    o.frequency.value = 880; o.connect(g); g.connect(c.destination); g.gain.value = 0.15;
    o.start(); setTimeout(() => { o.frequency.value = 660; }, 180); setTimeout(() => { o.stop(); c.close(); }, 420);
  } catch (e) {}
}
const estStaff = () => S.moi && (S.moi.role === "coord" || S.moi.role === "resp");
const estCoord = () => S.moi && S.moi.role === "coord";
const nomDe = (id) => (id && S.membres[id] ? S.membres[id].nom : "");
function pastillePole(p) {
  const P = POLES[p]; if (!P) return "";
  return `<span class="pastille" style="background:${P.couleur}">${h(P.court)}</span>`;
}
function erreurTexte(e) {
  const c = e && e.code || "";
  if (c.includes("invalid-credential") || c.includes("wrong-password") || c.includes("user-not-found") || c.includes("invalid-email"))
    return "Numéro de téléphone ou code PIN incorrect.";
  if (c.includes("network")) return "Pas de connexion Internet. La première connexion a besoin du réseau.";
  if (c.includes("too-many-requests")) return "Trop d'essais. Patientez quelques minutes.";
  if (c.includes("permission-denied")) return "Action non autorisée pour votre compte.";
  if (c.includes("email-already-in-use")) return "Ce numéro a déjà un compte.";
  return (e && e.message) || "Une erreur est survenue.";
}

/* ---------- Zones rafraîchissables ---------- */
const zones = {};
function zone(id, fn) { zones[id] = fn; return `<div id="${id}">${fn()}</div>`; }
function rafraichir() {
  for (const id of Object.keys(zones)) {
    const el = document.getElementById(id);
    if (el) el.innerHTML = zones[id](); else delete zones[id];
  }
  dessinerOnglets();
}
function afficher(vue) {
  S.vue = vue;
  for (const k of Object.keys(zones)) delete zones[k];
  main.innerHTML = (VUES[vue] || VUES.accueil)();
  dessinerOnglets();
  window.scrollTo(0, 0);
}

/* ---------- Réseau ---------- */
function majReseau() {
  S.enLigne = navigator.onLine;
  const r = $("#reseau");
  r.textContent = S.enLigne ? "● En ligne" : "● Hors ligne";
  r.classList.toggle("hors", !S.enLigne);
  $("#bandeau").classList.toggle("on", !S.enLigne && !!S.user);
}
addEventListener("online", majReseau);
addEventListener("offline", majReseau);

/* ---------- Installation ---------- */
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); S.installer = e; if (S.vue === "accueil") rafraichir(); });
const estIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
const estInstallee = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

/* ---------- Authentification ---------- */
function arreterAbonnements() { S.abos.forEach((u) => { try { u(); } catch (e) {} }); S.abos = []; }

onAuthStateChanged(auth, (u) => {
  arreterAbonnements();
  S.user = u; S.moi = null; S.membres = {}; S.annonces = []; S.signalements = []; S.demarre = false;
  S.connusSig = null; S.connusAnn = null; $("#toast").classList.remove("on"); fermerModal();
  if (!u) { ecranConnexion(); return; }
  main.innerHTML = `<p class="vide">Chargement de votre fiche…</p>`;
  S.abos.push(onSnapshot(doc(db, "membres", u.uid), (snap) => {
    if (!snap.exists()) {
      S.moi = null;
      if (S.installEnCours) { main.innerHTML = `<p class="vide">Création du compte de coordination…</p>`; return; }
      main.innerHTML = `<div class="connexion"><div class="carte"><h3>Compte non reconnu</h3>
        <p>Votre compte n'est pas (ou plus) inscrit dans la liste des volontaires. Contactez la coordination.</p>
        <button class="btn large" data-a="deconnexion">Se déconnecter</button></div></div>`;
      return;
    }
    S.moi = { id: snap.id, ...snap.data() };
    S.membres[snap.id] = S.moi;
    if (!S.demarre) { S.demarre = true; demarrer(); } else rafraichir();
  }, (e) => { main.innerHTML = `<p class="erreur">${h(erreurTexte(e))}</p>`; }));
});

async function ecranConnexion() {
  $("#topbar").hidden = true; $("#tabs").hidden = true; $("#bandeau").classList.remove("on");
  if (S.init === null) {
    try { const s = await getDoc(doc(db, "config", "init")); S.init = s.exists(); } catch (e) { S.init = true; }
  }
  main.innerHTML = `
  <div class="connexion">
    <img src="icons/logo-hd.png" alt="Logo MoNaJeC">
    <h2 style="margin-top:14px">Célè Volontariat</h2>
    <p class="petit">Servir avec amour, accompagner avec dignité, témoigner par l'action.</p>
    <form class="carte" id="f-connexion">
      <label for="c-tel">Numéro de téléphone</label>
      <input id="c-tel" type="tel" inputmode="tel" autocomplete="username" placeholder="01 XX XX XX XX" required>
      <label for="c-pin">Code PIN (6 chiffres)</label>
      <input id="c-pin" type="password" inputmode="numeric" autocomplete="current-password" maxlength="6" placeholder="••••••" required>
      <button class="btn large" style="margin-top:16px" type="submit">Se connecter</button>
      <div class="erreur" id="c-err"></div>
      <p class="petit" style="margin-top:12px">Code PIN oublié ? Demandez-le à la coordination.</p>
    </form>
    ${S.init === false ? `<button class="btn sec large" data-a="installation">Première installation (coordination)</button>` : ""}
  </div>`;
}

function ecranInstallation() {
  main.innerHTML = `
  <div class="connexion">
    <img src="icons/logo-hd.png" alt="">
    <form class="carte" id="f-install">
      <h3>Première installation</h3>
      <p class="petit">Ce formulaire crée le premier compte de la <b>coordination nationale</b>. Il ne s'affiche qu'une seule fois.</p>
      <label>Nom et prénoms</label><input id="i-nom" type="text" required>
      <label>Numéro de téléphone</label><input id="i-tel" type="tel" inputmode="tel" required>
      <label>Choisissez un code PIN (6 chiffres)</label><input id="i-pin" type="password" inputmode="numeric" maxlength="6" required>
      <label>Répétez le code PIN</label><input id="i-pin2" type="password" inputmode="numeric" maxlength="6" required>
      <button class="btn large" style="margin-top:16px" type="submit">Créer le compte de coordination</button>
      <div class="erreur" id="i-err"></div>
    </form>
    <button class="btn sec" data-a="retour-connexion">Retour</button>
  </div>`;
}

/* ---------- Démarrage des écoutes ---------- */
function demarrer() {
  $("#topbar").hidden = false; $("#tabs").hidden = false; majReseau();
  const uid = S.user.uid;

  // Membres : tout pour la coordination, sinon seulement binôme, chef et équipe
  if (estStaff()) {
    S.abos.push(onSnapshot(collection(db, "membres"), (qs) => {
      const m = {}; qs.forEach((d) => (m[d.id] = { id: d.id, ...d.data() }));
      S.membres = m; if (m[uid]) S.moi = m[uid]; rafraichir();
    }));
  } else {
    const suivis = new Set();
    const suivre = (id) => {
      if (!id || suivis.has(id) || id === uid) return; suivis.add(id);
      S.abos.push(onSnapshot(doc(db, "membres", id), (s) => {
        if (s.exists()) S.membres[id] = { id, ...s.data() }; else delete S.membres[id];
        rafraichir();
      }, () => {}));
    };
    suivre(S.moi.binomeId); suivre(S.moi.chefId);
    if (S.moi.role === "chef") {
      S.abos.push(onSnapshot(query(collection(db, "membres"), where("chefId", "==", uid)), (qs) => {
        qs.forEach((d) => (S.membres[d.id] = { id: d.id, ...d.data() })); rafraichir();
      }));
    }
    // si le binôme ou le chef change plus tard
    const verif = setInterval(() => { if (!S.moi) return clearInterval(verif); suivre(S.moi.binomeId); suivre(S.moi.chefId); }, 5000);
    S.abos.push(() => clearInterval(verif));
  }

  // Annonces
  S.abos.push(onSnapshot(query(collection(db, "annonces"), orderBy("date", "desc"), limit(40)), (qs) => {
    const liste = qs.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }));
    if (S.connusAnn) {
      const nouv = liste.filter((a) => !S.connusAnn.has(a.id) && a.auteurId !== uid && pourMoi(a));
      if (nouv.length) { if (nouv.some((a) => a.urgent)) alerter(); toast("📢 Nouvelle annonce : " + nouv[0].titre); }
    }
    S.connusAnn = new Set(liste.map((a) => a.id));
    S.annonces = liste; rafraichir();
  }));

  // Signalements
  const qSig = estStaff()
    ? query(collection(db, "signalements"), orderBy("creeLe", "desc"), limit(400))
    : query(collection(db, "signalements"), where("auteurId", "==", uid));
  S.abos.push(onSnapshot(qSig, { includeMetadataChanges: true }, (qs) => {
    const liste = qs.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }), attente: d.metadata.hasPendingWrites }));
    liste.sort((a, b) => (b.creeLeMs || 0) - (a.creeLeMs || 0));
    if (estStaff() && S.connusSig) {
      const nouv = liste.filter((s) => !S.connusSig.has(s.id) && s.auteurId !== uid);
      if (nouv.length) { alerter(); toast(`🚨 Nouveau signalement : ${typeLabel(nouv[0].type)} — ${nouv[0].lieu}`, 5000); }
    }
    S.connusSig = new Set(liste.map((s) => s.id));
    S.signalements = liste; rafraichir();
  }));

  // Infos utiles
  S.abos.push(onSnapshot(doc(db, "config", "infos"), (s) => { S.infos = s.exists() ? s.data() : {}; rafraichir(); }, () => {}));

  afficher("accueil");
}
setInterval(() => { if (S.user && (S.vue === "poste" || S.vue === "signaler")) rafraichir(); }, 30000);

const pourMoi = (a) => estStaff() || a.cible === "tous" || String(a.cible) === String(S.moi && S.moi.pole);
const typeLabel = (t) => (TYPES.find((x) => x.id === t) || { label: t }).label;
const typeIc = (t) => (TYPES.find((x) => x.id === t) || { ic: "•" }).ic;

/* ---------- Onglets ---------- */
function dessinerOnglets() {
  const tabs = $("#tabs"); if (!S.moi) return;
  $("#qui").textContent = `${S.moi.nom || ""} · ${ROLES[S.moi.role] || ""}`;
  const enAttente = S.signalements.filter((s) => s.statut === "nouveau").length;
  const items = [["accueil", "🏠", "Accueil"], ["annonces", "📢", "Annonces"], ["signaler", "!", "Signaler"]];
  if (estStaff()) items.push(["poste", "🎧", "Poste central"]);
  if (estCoord()) items.push(["membres", "👥", "Membres"]);
  tabs.innerHTML = items.map(([v, ic, l]) => `<button data-vue="${v}" class="${S.vue === v ? "on" : ""} ${v === "signaler" ? "sig" : ""}">
    <span class="ic">${ic}</span><span>${l}${v === "poste" && enAttente ? `<span class="nb">${enAttente}</span>` : ""}</span></button>`).join("");
}

/* ---------- Vues ---------- */
const VUES = {};

VUES.accueil = () => {
  return zone("z-installer", installerHTML) + zone("z-fiche", ficheHTML) + zone("z-equipe", equipeHTML) +
    `<h2>Dernières annonces</h2>` + zone("z-ann", () => listeAnnonces(3)) +
    `<button class="btn sec large" data-vue="annonces" style="margin-bottom:14px">Toutes les annonces</button>` +
    gestesHTML() + zone("z-num", numerosHTML) +
    `<button class="btn sec large" data-a="deconnexion" style="margin-bottom:10px">Se déconnecter</button>`;
};

function installerHTML() {
  if (estInstallee) return "";
  if (S.installer) return `<div class="carte"><div class="ligne"><span>📲 Installez l'application sur votre téléphone.</span>
    <span class="esp"></span><button class="btn or mini" data-a="installer">Installer</button></div></div>`;
  if (estIOS) return `<div class="carte petit">📲 Sur iPhone : touchez le bouton <b>Partager</b> de Safari, puis <b>« Sur l'écran d'accueil »</b>.</div>`;
  return "";
}

function ficheHTML() {
  const m = S.moi; const P = POLES[m.pole] || {};
  const b = S.membres[m.binomeId]; const c = S.membres[m.chefId];
  const contact = (p) => p ? `${h(p.nom)}<br><span class="ligne" style="margin-top:4px">
      <a class="btn mini sec" href="tel:${h(telNorm(p.tel))}">📞 Appeler</a>
      <a class="btn mini sec" href="${waLien(p.tel)}" target="_blank" rel="noopener">WhatsApp</a></span>` : `<span class="petit">non désigné</span>`;
  return `<div class="carte" style="border-top:6px solid ${P.couleur || "#999"}">
    <div class="ligne"><h3 style="margin:0">Ma mission</h3><span class="esp"></span>${pastillePole(m.pole)}</div>
    <dl class="info" style="margin-top:12px">
      <dt>Rôle</dt><dd>${h(ROLES[m.role] || "")}</dd>
      <dt>Pôle</dt><dd>${h(P.nom || "—")}</dd>
      <dt>Chasuble</dt><dd>${h(P.chasuble || "—")}</dd>
      <dt>Quart(s)</dt><dd>${(m.quarts || []).length ? h(m.quarts.join(" et ")) : "—"}</dd>
      <dt>Lieu</dt><dd>${h(m.zone || "—")}</dd>
      <dt>Binôme</dt><dd>${contact(b)}</dd>
      ${m.role === "vol" ? `<dt>Chef d'équipe</dt><dd>${contact(c)}</dd>` : ""}
    </dl></div>`;
}

function equipeHTML() {
  if (!S.moi || S.moi.role !== "chef") return "";
  const eq = Object.values(S.membres).filter((x) => x.chefId === S.moi.id).sort((a, b) => a.nom.localeCompare(b.nom));
  const sans = eq.filter((x) => !x.compte);
  return `<div class="carte"><h3>Mon équipe (${eq.length})</h3>
    ${sans.length ? `<p class="petit">⚠️ ${sans.length} membre(s) sans l'application : transmettez-leur les consignes de vive voix.</p>` : ""}
    ${eq.map((x) => `<div class="membre" style="cursor:default"><span class="rond" style="background:${(POLES[x.pole] || {}).couleur}"></span>
      <div class="esp"><b>${h(x.nom)}</b><br><span class="petit">${h((x.quarts || []).join(", "))} · ${h(x.zone || "")}</span></div>
      ${x.compte ? "" : `<span class="badge orange">Sans appli</span>`}
      <a class="btn mini sec" href="tel:${h(telNorm(x.tel))}">📞</a></div>`).join("") || `<p class="vide">Aucun membre rattaché.</p>`}
  </div>`;
}

function gestesHTML() {
  return `<div class="carte"><h3>Le protocole en 4 gestes</h3><div class="gestes">
    <div class="geste"><b>1. Observer</b>Repérer la personne qui semble en difficulté</div>
    <div class="geste"><b>2. Proposer</b>Se présenter : « Puis-je vous aider ? »</div>
    <div class="geste"><b>3. Accompagner</b>Aider avec son accord, sans imposer</div>
    <div class="geste"><b>4. Signaler</b>Passer le relais au poste central ou aux secours</div>
  </div><p class="petit" style="margin-top:10px">Le Célè Volontariat n'est ni un service médical, ni un service de sécurité. Je ne reste jamais seul avec un mineur.</p></div>`;
}

function numerosHTML() {
  const t = S.infos.numeros || "";
  return `<div class="carte"><div class="ligne"><h3 style="margin:0">Numéros utiles</h3><span class="esp"></span>
    ${estCoord() ? `<button class="btn mini sec" data-a="editer-numeros">Modifier</button>` : ""}</div>
    ${t ? `<p style="white-space:pre-wrap;margin:10px 0 0">${h(t).replace(/(\+?\d[\d ]{6,}\d)/g, (n) => `<a href="tel:${n.replace(/\s/g, "")}">${n}</a>`)}</p>`
        : `<p class="vide">Pas encore renseignés par la coordination.</p>`}</div>`;
}

function listeAnnonces(max) {
  const l = S.annonces.filter(pourMoi).slice(0, max || 999);
  if (!l.length) return `<p class="vide">Aucune annonce pour le moment.</p>`;
  return l.map((a) => `<div class="carte annonce ${a.urgent ? "urgent" : ""}">
    <div class="ligne">${a.urgent ? `<span class="badge rouge">URGENT</span>` : ""}
      ${a.cible === "tous" ? `<span class="badge">Tous</span>` : pastillePole(a.cible)}
      <span class="esp"></span><span class="petit">${h(depuis(a.dateMs))}</span></div>
    <h3 style="margin:8px 0 0">${h(a.titre)}</h3>
    <p>${h(a.texte)}</p>
    <div class="ligne" style="margin-top:8px"><span class="petit">— ${h(a.auteurNom || "")}</span><span class="esp"></span>
      ${estStaff() ? `<button class="btn mini sec" data-a="suppr-annonce" data-id="${a.id}">Supprimer</button>` : ""}</div>
  </div>`).join("");
}

VUES.annonces = () => {
  let f = "";
  if (estStaff()) {
    f = `<details class="carte" ${S.annonces.length ? "" : "open"}><summary style="font-weight:700;cursor:pointer">✍️ Publier une annonce</summary>
    <form id="f-annonce">
      <label>Titre</label><input id="a-titre" type="text" maxlength="80" required>
      <label>Message</label><textarea id="a-texte" maxlength="1000" required></textarea>
      <label>Destinataires</label>
      <select id="a-cible"><option value="tous">Tous les volontaires</option>
        ${Object.entries(POLES).map(([k, p]) => `<option value="${k}">Pôle ${h(p.nom)}</option>`).join("")}</select>
      <label class="coche"><input type="checkbox" id="a-urgent"> Urgent (fait vibrer les téléphones)</label>
      <button class="btn large" type="submit">Publier</button>
    </form></details>`;
  }
  return `<h2>Annonces et consignes</h2>` + f + zone("z-annonces", () => listeAnnonces());
};

let brouillon = { type: "", urgent: false };
VUES.signaler = () => {
  brouillon = { type: "", urgent: false };
  const sansAppli = Object.values(S.membres).filter((x) => !x.compte && x.id !== S.moi.id).sort((a, b) => a.nom.localeCompare(b.nom));
  return `<h2>Signaler une situation</h2>
  <form class="carte" id="f-signal">
    <label>1. De quoi s'agit-il ?</label>
    <div class="grille" id="s-types">${TYPES.map((t) => `<div class="choix" data-type="${t.id}"><span class="ic">${t.ic}</span>${h(t.label)}</div>`).join("")}</div>
    <label for="s-lieu">2. Où ?</label>
    <select id="s-lieu">${LIEUX.map((l) => `<option ${l === S.moi.zone ? "selected" : ""}>${h(l)}</option>`).join("")}</select>
    <input id="s-precis" type="text" maxlength="80" placeholder="Précision du lieu (ex. : près de l'entrée nord)" style="margin-top:8px">
    <label>3. Urgence</label>
    <div class="grille"><div class="choix on" data-urg="0">Normal</div><div class="choix rouge" data-urg="1">🚨 Urgent</div></div>
    <label for="s-note">4. Détails (facultatif)</label>
    <textarea id="s-note" maxlength="160" placeholder="Ex. : dame âgée fatiguée, a besoin d'un fauteuil"></textarea>
    <p class="petit">Ne notez ni nom ni information personnelle sur la personne aidée.</p>
    ${(S.moi.role !== "vol" && sansAppli.length) ? `<label for="s-pour">Signalé au nom d'un membre sans appli (facultatif)</label>
      <select id="s-pour"><option value="">— Moi-même —</option>${sansAppli.map((x) => `<option value="${h(x.nom)}">${h(x.nom)}</option>`).join("")}</select>` : ""}
    <button class="btn rouge large" type="submit" style="margin-top:16px">Envoyer au poste central</button>
    <p class="petit">En cas de danger grave, utilisez aussi le talkie-walkie ou appelez les secours.</p>
  </form>
  <h2>Mes signalements</h2>` + zone("z-messig", () => {
    const l = S.signalements.filter((s) => s.auteurId === S.user.uid).slice(0, 30);
    return l.length ? l.map((s) => carteSignal(s)).join("") : `<p class="vide">Aucun signalement envoyé.</p>`;
  });
};

function statutBadge(s) {
  if (s.attente) return `<span class="badge orange">⏳ En attente d'envoi</span>`;
  if (s.statut === "nouveau") return `<span class="badge rouge">Reçu — en attente</span>`;
  if (s.statut === "pris") return `<span class="badge bleu">Pris en charge</span>`;
  return `<span class="badge vert">Clôturé</span>`;
}

function carteSignal(s, actions) {
  const delai = s.prisLeMs && s.creeLeMs ? Math.round((s.prisLeMs - s.creeLeMs) / 60000) : null;
  return `<div class="carte ${s.urgence === "urgent" && s.statut !== "clos" ? "urgent" : ""}">
    <div class="ligne"><span style="font-size:22px">${typeIc(s.type)}</span><b>${h(typeLabel(s.type))}</b><span class="esp"></span>
      ${s.urgence === "urgent" ? `<span class="badge rouge">URGENT</span>` : ""}</div>
    <div style="margin-top:6px">📍 <b>${h(s.lieu)}</b>${s.precision ? " — " + h(s.precision) : ""}</div>
    ${s.note ? `<div style="margin-top:4px">${h(s.note)}</div>` : ""}
    <div class="petit" style="margin-top:6px">Par ${h(s.auteurNom)}${s.pourNom ? ` (pour ${h(s.pourNom)})` : ""} · ${h(depuis(s.creeLeMs))}</div>
    ${s.prisParNom ? `<div class="petit">Pris par ${h(s.prisParNom)}${delai !== null ? ` en ${delai} min` : ""}${s.suite ? ` · ${h(s.suite)}` : ""}</div>` : ""}
    <div class="ligne" style="margin-top:8px">${statutBadge(s)}<span class="esp"></span>${actions ? actions(s) : ""}</div>
  </div>`;
}

VUES.poste = () => {
  return `<h2>Poste central</h2>` + zone("z-stats", statsHTML) +
    `<div class="onglets" id="filtres">${[["nouveau", "En attente"], ["pris", "En cours"], ["clos", "Clôturés"], ["tous", "Tous"]]
      .map(([k, l]) => `<button data-filtre="${k}" class="${S.filtrePoste === k ? "on" : ""}">${l}</button>`).join("")}</div>` +
    zone("z-poste", () => {
      const l = S.signalements.filter((s) => S.filtrePoste === "tous" || s.statut === S.filtrePoste);
      if (S.filtrePoste === "nouveau") l.sort((a, b) => (b.urgence === "urgent") - (a.urgence === "urgent") || a.creeLeMs - b.creeLeMs);
      return l.length ? l.map((s) => carteSignal(s, actionsPoste)).join("") : `<p class="vide">Rien ici.</p>`;
    }) +
    `<button class="btn sec large" data-a="export-csv" style="margin-top:6px">⬇️ Télécharger le registre (Excel / CSV)</button>`;
};

function actionsPoste(s) {
  if (s.statut === "nouveau") return `<button class="btn mini" data-a="prendre" data-id="${s.id}">Je prends</button>`;
  if (s.statut === "pris") return `<button class="btn mini vert" data-a="clore" data-id="${s.id}">Clôturer</button>`;
  return "";
}

function statsHTML() {
  const l = S.signalements;
  const n = l.filter((s) => s.statut === "nouveau").length, p = l.filter((s) => s.statut === "pris").length, c = l.filter((s) => s.statut === "clos").length;
  const pris = l.filter((s) => s.prisLeMs && s.creeLeMs);
  const delais = pris.map((s) => (s.prisLeMs - s.creeLeMs) / 60000);
  const moy = delais.length ? Math.round(delais.reduce((a, b) => a + b, 0) / delais.length) : null;
  const ok = delais.length ? Math.round(100 * delais.filter((d) => d <= 10).length / delais.length) : null;
  return `<div class="stats">
    <div class="stat"><b style="color:var(--rouge)">${n}</b><span class="petit">En attente</span></div>
    <div class="stat"><b style="color:#1a4aa0">${p}</b><span class="petit">En cours</span></div>
    <div class="stat"><b style="color:var(--vert)">${c}</b><span class="petit">Clôturés</span></div></div>
    <div class="carte petit">Délai moyen de prise en charge : <b>${moy === null ? "—" : moy + " min"}</b> (objectif ≤ 10 min)<br>
    Pris en charge en 10 min ou moins : <b>${ok === null ? "—" : ok + " %"}</b> · Total : <b>${l.length}</b></div>`;
}

VUES.membres = () => {
  return `<h2>Membres</h2>` + zone("z-repart", repartitionHTML) +
    `<button class="btn large or" data-a="nouveau-membre" style="margin-bottom:12px">➕ Inscrire un volontaire</button>
    <input type="search" id="m-cherche" placeholder="Rechercher un nom ou un numéro…" value="${h(S.filtreMembres)}" style="margin-bottom:12px">` +
    zone("z-membres", listeMembresHTML);
};

function repartitionHTML() {
  const tous = Object.values(S.membres);
  const sans = tous.filter((m) => !m.compte).length;
  return `<div class="carte"><div class="ligne"><h3 style="margin:0">Effectif : ${tous.length} / ${EFFECTIF}</h3><span class="esp"></span>
    ${sans ? `<span class="badge orange">${sans} sans appli</span>` : ""}</div>
    ${Object.entries(POLES).map(([k, p]) => {
      const nb = tous.filter((m) => String(m.pole) === k).length;
      return `<div style="margin-top:8px"><div class="ligne petit"><span>${h(p.court)}</span><span class="esp"></span><span>${nb} / ${p.cible}</span></div>
        <div class="jauge"><i style="width:${Math.min(100, 100 * nb / p.cible)}%;background:${p.couleur}"></i></div></div>`;
    }).join("")}</div>`;
}

function listeMembresHTML() {
  const f = S.filtreMembres.toLowerCase().trim();
  const fd = telNorm(f);
  const l = Object.values(S.membres)
    .filter((m) => !f || (m.nom || "").toLowerCase().includes(f) || (fd && telNorm(m.tel).includes(fd)))
    .sort((a, b) => String(a.pole).localeCompare(String(b.pole)) || (a.nom || "").localeCompare(b.nom || ""));
  if (!l.length) return `<p class="vide">Aucun membre${f ? " trouvé" : " inscrit pour l'instant"}.</p>`;
  return `<div class="carte">${l.map((m) => `<div class="membre" data-a="editer-membre" data-id="${m.id}">
    <span class="rond" style="background:${(POLES[m.pole] || {}).couleur || "#999"}"></span>
    <div class="esp"><b>${h(m.nom)}</b><br><span class="petit">${h(ROLES[m.role] || "")} · ${h(telAffiche(m.tel))}</span></div>
    ${m.compte ? "" : `<span class="badge orange">Sans appli</span>`}<span class="petit">›</span></div>`).join("")}</div>`;
}

/* ---------- Fenêtre (modal) ---------- */
function ouvrirModal(html) { $("#modal-boite").innerHTML = html; $("#modal").classList.add("on"); }
function fermerModal() { $("#modal").classList.remove("on"); $("#modal-boite").innerHTML = ""; }
$("#modal").addEventListener("click", (e) => { if (e.target.id === "modal") fermerModal(); });

function formMembre(id) {
  const m = id ? S.membres[id] : { role: "vol", pole: "1", quarts: [], zone: "", binomeId: "", chefId: "", compte: true };
  const autres = Object.values(S.membres).filter((x) => x.id !== id).sort((a, b) => (a.nom || "").localeCompare(b.nom || ""));
  const chefs = autres.filter((x) => x.role === "chef" || x.role === "resp");
  ouvrirModal(`<form id="f-membre" data-id="${id || ""}">
    <div class="ligne"><h3 style="margin:0">${id ? "Modifier le membre" : "Inscrire un volontaire"}</h3><span class="esp"></span>
      <button type="button" class="btn mini sec" data-a="fermer">✕</button></div>
    <label>Nom et prénoms</label><input id="m-nom" type="text" value="${h(m.nom || "")}" required>
    <label>Téléphone (WhatsApp)</label><input id="m-tel" type="tel" inputmode="tel" value="${h(m.tel || "")}" ${id && m.compte ? "disabled" : ""} required>
    ${id && m.compte ? `<p class="petit">Le numéro sert d'identifiant et ne peut plus être modifié.</p>` : ""}
    <label>Rôle</label><select id="m-role">${Object.entries(ROLES).map(([k, l]) => `<option value="${k}" ${m.role === k ? "selected" : ""}>${h(l)}</option>`).join("")}</select>
    <label>Pôle</label><select id="m-pole">${Object.entries(POLES).map(([k, p]) => `<option value="${k}" ${String(m.pole) === k ? "selected" : ""}>${h(p.nom)} (${h(p.chasuble)})</option>`).join("")}</select>
    <label>Quarts (2 au plus, non consécutifs)</label>
    ${QUARTS.map((q) => `<label class="coche"><input type="checkbox" class="m-quart" value="${h(q)}" ${(m.quarts || []).includes(q) ? "checked" : ""}> ${h(q)}</label>`).join("")}
    <label>Lieu d'affectation</label><input id="m-zone" type="text" list="lieux" value="${h(m.zone || "")}" placeholder="Ex. : Point Célè 2">
    <datalist id="lieux">${LIEUX.map((l) => `<option value="${h(l)}">`).join("")}</datalist>
    <label>Binôme</label><select id="m-binome"><option value="">— Aucun —</option>${autres.map((x) => `<option value="${x.id}" ${m.binomeId === x.id ? "selected" : ""}>${h(x.nom)} (${h((POLES[x.pole] || {}).court || "")})</option>`).join("")}</select>
    <label>Chef d'équipe</label><select id="m-chef"><option value="">— Aucun —</option>${chefs.map((x) => `<option value="${x.id}" ${m.chefId === x.id ? "selected" : ""}>${h(x.nom)}</option>`).join("")}</select>
    ${!id ? `<label class="coche"><input type="checkbox" id="m-smart" checked> A un smartphone (un code PIN sera créé)</label>` : ""}
    <div class="erreur" id="m-err"></div>
    <button class="btn large" type="submit" style="margin-top:14px">${id ? "Enregistrer" : "Inscrire"}</button>
    ${id && m.compte ? `<button type="button" class="btn sec large" style="margin-top:8px" data-a="voir-pin" data-id="${id}">Voir et envoyer son code PIN</button>` : ""}
    ${id && !m.compte ? `<button type="button" class="btn sec large" style="margin-top:8px" data-a="creer-compte" data-id="${id}">Il a maintenant un smartphone : créer son code PIN</button>` : ""}
    ${id && id !== S.user.uid ? `<button type="button" class="btn rouge large" style="margin-top:8px" data-a="retirer" data-id="${id}">Retirer de la liste</button>` : ""}
  </form>`);
}

function fenetrePin(m, pin) {
  const lien = location.origin + location.pathname;
  const msg = `Bonjour ${m.nom}, bienvenue au Célè Volontariat !\nApplication : ${lien}\nTéléphone : ${telAffiche(m.tel)}\nCode PIN : ${pin}\nGardez ce code pour vous.`;
  ouvrirModal(`<h3>Code PIN de ${h(m.nom)}</h3>
    <div class="pin">${h(pin)}</div>
    <p class="petit" style="text-align:center">Identifiant : ${h(telAffiche(m.tel))}</p>
    <a class="btn vert large" href="${waLien(m.tel, msg)}" target="_blank" rel="noopener">Envoyer par WhatsApp</a>
    <a class="btn sec large" style="margin-top:8px" href="sms:${h(telNorm(m.tel))}?body=${encodeURIComponent(msg)}">Envoyer par SMS</a>
    <button class="btn sec large" style="margin-top:8px" data-a="fermer">Fermer</button>`);
}

/* ---------- Comptes ---------- */
async function creerCompte(tel) {
  const a2 = authSecondaire(); const pin = pinAleatoire();
  try {
    const c = await createUserWithEmailAndPassword(a2, emailDe(tel), pin);
    await signOut(a2);
    return { uid: c.user.uid, pin };
  } catch (e) {
    if (String(e.code).includes("email-already-in-use")) {
      // compte déjà créé auparavant (membre retiré puis réinscrit) : on retrouve son code
      const q = await getDocs(query(collection(db, "pins"), where("tel", "==", telNorm(tel))));
      if (!q.empty) return { uid: q.docs[0].id, pin: q.docs[0].data().pin };
      throw new Error("Ce numéro a déjà un compte, mais son code est introuvable. Contactez l'administrateur.");
    }
    throw e;
  }
}

function lireFormMembre() {
  const quarts = [...document.querySelectorAll(".m-quart:checked")].map((x) => x.value);
  return {
    nom: $("#m-nom").value.trim(), tel: telNorm($("#m-tel").value), role: $("#m-role").value, pole: $("#m-pole").value,
    quarts, zone: $("#m-zone").value.trim(), binomeId: $("#m-binome").value, chefId: $("#m-chef").value
  };
}

// met à jour le binôme dans les deux sens
function lierBinome(b, id, ancien, nouveau) {
  if (ancien && ancien !== nouveau && S.membres[ancien] && S.membres[ancien].binomeId === id) b.update(doc(db, "membres", ancien), { binomeId: "" });
  if (nouveau && S.membres[nouveau]) {
    const exB = S.membres[nouveau].binomeId;
    if (exB && exB !== id && S.membres[exB]) b.update(doc(db, "membres", exB), { binomeId: "" });
    b.update(doc(db, "membres", nouveau), { binomeId: id });
  }
}

async function enregistrerMembre(form) {
  const id = form.dataset.id; const d = lireFormMembre(); const err = $("#m-err"); err.textContent = "";
  if (!d.nom) return (err.textContent = "Le nom est obligatoire.");
  if (d.quarts.length > 2) return (err.textContent = "Deux quarts au plus par volontaire.");
  const btn = form.querySelector("button[type=submit]"); btn.disabled = true;
  try {
    if (id) {
      const ancien = S.membres[id];
      if (ancien.compte) d.tel = ancien.tel;
      if (!ancien.compte && Object.values(S.membres).some((x) => x.id !== id && telNorm(x.tel) === d.tel)) throw new Error("Ce numéro est déjà inscrit.");
      const b = writeBatch(db);
      b.update(doc(db, "membres", id), d);
      lierBinome(b, id, ancien.binomeId, d.binomeId);
      await b.commit();
      fermerModal(); toast("Membre enregistré ✔");
    } else {
      if (d.tel.length < 8) throw new Error("Numéro de téléphone incomplet.");
      if (Object.values(S.membres).some((x) => telNorm(x.tel) === d.tel)) throw new Error("Ce numéro est déjà inscrit.");
      const smart = $("#m-smart").checked;
      if (smart) {
        if (!navigator.onLine) throw new Error("Il faut Internet pour créer un code PIN.");
        const { uid, pin } = await creerCompte(d.tel);
        const b = writeBatch(db);
        b.set(doc(db, "membres", uid), { ...d, compte: true, creeLe: serverTimestamp() });
        b.set(doc(db, "pins", uid), { pin, tel: d.tel });
        lierBinome(b, uid, "", d.binomeId);
        await b.commit();
        fenetrePin({ ...d }, pin);
      } else {
        const ref = doc(collection(db, "membres"));
        const b = writeBatch(db);
        b.set(ref, { ...d, compte: false, creeLe: serverTimestamp() });
        lierBinome(b, ref.id, "", d.binomeId);
        await b.commit();
        fermerModal(); toast("Volontaire inscrit (sans appli) ✔");
      }
    }
  } catch (e) { err.textContent = erreurTexte(e); btn.disabled = false; }
}

async function creerCompteExistant(ancienId) {
  const m = S.membres[ancienId]; if (!m) return;
  if (!navigator.onLine) return toast("Il faut Internet pour créer un code PIN.");
  try {
    const { uid, pin } = await creerCompte(m.tel);
    const b = writeBatch(db);
    const { id, ...data } = m;
    b.set(doc(db, "membres", uid), { ...data, compte: true });
    b.set(doc(db, "pins", uid), { pin, tel: telNorm(m.tel) });
    b.delete(doc(db, "membres", ancienId));
    Object.values(S.membres).forEach((x) => {
      const maj = {};
      if (x.binomeId === ancienId) maj.binomeId = uid;
      if (x.chefId === ancienId) maj.chefId = uid;
      if (Object.keys(maj).length && x.id !== ancienId) b.update(doc(db, "membres", x.id), maj);
    });
    await b.commit();
    fenetrePin(m, pin);
  } catch (e) { toast(erreurTexte(e), 5000); }
}

async function retirerMembre(id) {
  const m = S.membres[id]; if (!m) return;
  if (!confirm(`Retirer ${m.nom} de la liste ? Il ne pourra plus se connecter.`)) return;
  try {
    const b = writeBatch(db);
    b.delete(doc(db, "membres", id));
    Object.values(S.membres).forEach((x) => {
      const maj = {};
      if (x.binomeId === id) maj.binomeId = "";
      if (x.chefId === id) maj.chefId = "";
      if (Object.keys(maj).length && x.id !== id) b.update(doc(db, "membres", x.id), maj);
    });
    await b.commit();
    fermerModal(); toast("Membre retiré.");
  } catch (e) { toast(erreurTexte(e)); }
}

/* ---------- Export CSV ---------- */
function exporterCSV() {
  const l = [...S.signalements].sort((a, b) => (a.creeLeMs || 0) - (b.creeLeMs || 0));
  const lignes = [["N°", "Date", "Heure", "Type", "Lieu", "Précision", "Urgence", "Détails", "Signalé par", "Pour", "Statut", "Pris par", "Délai de prise en charge (min)", "Suite donnée", "Clôturé à"]];
  l.forEach((s, i) => {
    const d = new Date(s.creeLeMs || 0);
    lignes.push([i + 1, d.toLocaleDateString("fr-FR"), d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
      typeLabel(s.type), s.lieu, s.precision || "", s.urgence === "urgent" ? "Urgent" : "Normal", s.note || "", s.auteurNom || "", s.pourNom || "",
      { nouveau: "En attente", pris: "En cours", clos: "Clôturé" }[s.statut] || s.statut, s.prisParNom || "",
      s.prisLeMs ? Math.round((s.prisLeMs - s.creeLeMs) / 60000) : "", s.suite || "", s.closLeMs ? dateHeure(s.closLeMs) : ""]);
  });
  const csv = "﻿" + lignes.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = `registre-signalements-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
}

/* ---------- Événements ---------- */
document.addEventListener("click", async (e) => {
  const v = e.target.closest("[data-vue]");
  if (v) { afficher(v.dataset.vue); return; }
  const f = e.target.closest("[data-filtre]");
  if (f) { S.filtrePoste = f.dataset.filtre; document.querySelectorAll("#filtres button").forEach((b) => b.classList.toggle("on", b === f)); rafraichir(); return; }
  const t = e.target.closest("#s-types .choix");
  if (t) { brouillon.type = t.dataset.type; document.querySelectorAll("#s-types .choix").forEach((x) => x.classList.toggle("on", x === t)); return; }
  const u = e.target.closest("[data-urg]");
  if (u) { brouillon.urgent = u.dataset.urg === "1"; document.querySelectorAll("[data-urg]").forEach((x) => x.classList.toggle("on", x === u)); return; }

  const a = e.target.closest("[data-a]"); if (!a) return;
  const id = a.dataset.id;
  switch (a.dataset.a) {
    case "deconnexion": arreterAbonnements(); await signOut(auth); break;
    case "installation": ecranInstallation(); break;
    case "retour-connexion": ecranConnexion(); break;
    case "installer": if (S.installer) { S.installer.prompt(); S.installer = null; rafraichir(); } break;
    case "fermer": fermerModal(); break;
    case "nouveau-membre": formMembre(null); break;
    case "editer-membre": formMembre(id); break;
    case "retirer": retirerMembre(id); break;
    case "creer-compte": creerCompteExistant(id); break;
    case "voir-pin": {
      try { const s = await getDoc(doc(db, "pins", id)); s.exists() ? fenetrePin(S.membres[id], s.data().pin) : toast("Code introuvable."); }
      catch (err) { toast(erreurTexte(err)); }
      break;
    }
    case "suppr-annonce":
      if (confirm("Supprimer cette annonce ?")) deleteDoc(doc(db, "annonces", id)).catch((err) => toast(erreurTexte(err)));
      break;
    case "prendre":
      updateDoc(doc(db, "signalements", id), { statut: "pris", prisPar: S.user.uid, prisParNom: S.moi.nom, prisLeMs: Date.now() })
        .catch((err) => toast(erreurTexte(err)));
      break;
    case "clore":
      ouvrirModal(`<h3>Clôturer le signalement</h3><p class="petit">Quelle suite a été donnée ?</p>
        ${SUITES.map((s) => `<button class="btn sec large" style="margin-top:8px" data-a="clore-ok" data-id="${id}" data-suite="${h(s)}">${h(s)}</button>`).join("")}
        <button class="btn large" style="margin-top:12px" data-a="fermer">Annuler</button>`);
      break;
    case "clore-ok":
      updateDoc(doc(db, "signalements", id), { statut: "clos", suite: a.dataset.suite, closLeMs: Date.now(), closPar: S.moi.nom })
        .catch((err) => toast(erreurTexte(err)));
      fermerModal();
      break;
    case "export-csv": exporterCSV(); break;
    case "editer-numeros":
      ouvrirModal(`<form id="f-numeros"><h3>Numéros utiles</h3>
        <p class="petit">Un numéro par ligne, par exemple : « Poste de secours : 01 XX XX XX XX ».</p>
        <textarea id="n-texte" style="min-height:180px">${h(S.infos.numeros || "")}</textarea>
        <button class="btn large" type="submit" style="margin-top:12px">Enregistrer</button>
        <button type="button" class="btn sec large" style="margin-top:8px" data-a="fermer">Annuler</button></form>`);
      break;
  }
});

document.addEventListener("input", (e) => {
  if (e.target.id === "m-cherche") { S.filtreMembres = e.target.value; rafraichir(); }
});

document.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  if (f.id === "f-connexion") {
    const err = $("#c-err"); err.textContent = "";
    const tel = telNorm($("#c-tel").value), pin = $("#c-pin").value.trim();
    if (tel.length < 8 || pin.length !== 6) { err.textContent = "Saisissez votre numéro et votre code à 6 chiffres."; return; }
    const b = f.querySelector("button"); b.disabled = true; b.textContent = "Connexion…";
    try { await signInWithEmailAndPassword(auth, emailDe(tel), pin); }
    catch (x) { err.textContent = erreurTexte(x); b.disabled = false; b.textContent = "Se connecter"; }
  }
  else if (f.id === "f-install") {
    const err = $("#i-err"); err.textContent = "";
    const nom = $("#i-nom").value.trim(), tel = telNorm($("#i-tel").value), pin = $("#i-pin").value.trim();
    if (!/^\d{6}$/.test(pin)) return (err.textContent = "Le code PIN doit contenir exactement 6 chiffres.");
    if (pin !== $("#i-pin2").value.trim()) return (err.textContent = "Les deux codes ne sont pas identiques.");
    if (tel.length < 8) return (err.textContent = "Numéro de téléphone incomplet.");
    const b = f.querySelector("button[type=submit]"); b.disabled = true;
    S.installEnCours = true;
    try {
      const c = await createUserWithEmailAndPassword(auth, emailDe(tel), pin);
      const wb = writeBatch(db);
      wb.set(doc(db, "membres", c.user.uid), { nom, tel, role: "coord", pole: "6", quarts: [], zone: "Poste central", binomeId: "", chefId: "", compte: true, creeLe: serverTimestamp() });
      wb.set(doc(db, "pins", c.user.uid), { pin, tel });
      wb.set(doc(db, "config", "init"), { faitLe: serverTimestamp(), par: c.user.uid });
      await wb.commit();
      S.init = true; S.installEnCours = false;
    } catch (x) {
      S.installEnCours = false;
      if (auth.currentUser) { toast(erreurTexte(x), 6000); await signOut(auth); }
      else { err.textContent = erreurTexte(x); b.disabled = false; }
    }
  }
  else if (f.id === "f-annonce") {
    const titre = $("#a-titre").value.trim(), texte = $("#a-texte").value.trim();
    if (!titre || !texte) return;
    addDoc(collection(db, "annonces"), {
      titre, texte, cible: $("#a-cible").value, urgent: $("#a-urgent").checked,
      auteurId: S.user.uid, auteurNom: S.moi.nom, dateMs: Date.now(), date: serverTimestamp()
    }).catch((x) => toast(erreurTexte(x)));
    f.reset(); toast(navigator.onLine ? "Annonce publiée ✔" : "Annonce enregistrée : elle partira au retour du réseau.");
  }
  else if (f.id === "f-signal") {
    if (!brouillon.type) { toast("Choisissez d'abord le type de situation."); return; }
    addDoc(collection(db, "signalements"), {
      type: brouillon.type, lieu: $("#s-lieu").value, precision: $("#s-precis").value.trim(),
      urgence: brouillon.urgent ? "urgent" : "normal", note: $("#s-note").value.trim(),
      pourNom: $("#s-pour") ? $("#s-pour").value : "",
      statut: "nouveau", auteurId: S.user.uid, auteurNom: S.moi.nom, pole: S.moi.pole || "",
      creeLeMs: Date.now(), creeLe: serverTimestamp()
    }).catch((x) => toast(erreurTexte(x)));
    toast(navigator.onLine ? "Signalement envoyé au poste central ✔" : "Pas de réseau : le signalement partira dès son retour. Utilisez aussi le talkie-walkie.", 5000);
    afficher("signaler");
  }
  else if (f.id === "f-membre") { enregistrerMembre(f); }
  else if (f.id === "f-numeros") {
    setDoc(doc(db, "config", "infos"), { numeros: $("#n-texte").value.trim() }, { merge: true }).catch((x) => toast(erreurTexte(x)));
    fermerModal(); toast("Numéros enregistrés ✔");
  }
});

/* ---------- Service worker (fonctionnement hors ligne) ---------- */
if ("serviceWorker" in navigator) {
  addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}
majReseau();
