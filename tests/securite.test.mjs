// Contrôles automatiques du site de l'Omni-système (sans navigateur, sans rien installer).
// Lancement (depuis le dossier du site) :   node --test
//
// - la règle de sécurité (CSP) est présente et stricte ;
// - rien n'est écrit en ligne dans la page (ni <style>, ni <script> avec du code, ni style=, ni onclick=…) ;
// - aucun fichier n'est chargé depuis un autre site (pas de Google Fonts, pas de CDN) et script.js reste sûr ;
// - chaque fichier appelé par la page, le style ou sitemap.xml existe (vérification sensible à la casse) ;
// - les polices embarquées sont toutes déclarées, présentes et accompagnées de leur licence ;
// - la structure sémantique (skip-link, landmarks, hiérarchie des titres, IDs, ancres) est valide ;
// - l'ergonomie CSS (cibles tactiles >= 44 px, scroll-margin-top DEF-01, contraste Horreur >= 4,5:1, zéro classe morte) est préservée ;
// - les médias Open Graph (apercu.png 1200x630), le portfolio (30 apps, 3–6 pilules, SVG local) et les mentions licence/contact sont conformes.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lire = (f) => fs.readFileSync(path.join(racine, f), 'utf8');

function existe(f) {
  if (!f || typeof f !== 'string') return false;
  const propre = decodeURI(f).split(/[?#]/)[0].replace(/\\/g, '/').replace(/^\.\//, '');
  if (!propre || propre.startsWith('/')) return false;
  const segments = propre.split('/').filter(Boolean);
  if (segments.length === 0 || segments.some((s) => s === '.' || s === '..')) return false;

  let courant = racine;
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    let entries;
    try {
      entries = fs.readdirSync(courant, { withFileTypes: true });
    } catch {
      return false;
    }
    const correspondance = entries.find((e) => e.name === seg);
    if (!correspondance) return false;
    if (i === segments.length - 1) return correspondance.isFile();
    if (!correspondance.isDirectory()) return false;
    courant = path.join(courant, seg);
  }
  return false;
}

const html = lire('index.html');
const css = lire('style.css');
const js = lire('script.js');
const htmlSansCommentaires = html.replace(/<!--[\s\S]*?-->/g, '');
const cssSansCommentaires = css.replace(/\/\*[\s\S]*?\*\//g, '');

function extraireBalises(source, nomTag) {
  const re = new RegExp(`<${nomTag}\\b((?:[^>"']|"[^"]*"|'[^']*')*)>`, 'gi');
  return [...source.matchAll(re)].map((m) => ({
    brut: m[0],
    attrs: m[1],
    index: m.index,
  }));
}

function extraireAttr(attrs, nom) {
  const re = new RegExp(`(?:^|\\s)${nom}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>` + '`' + `]+))`, 'i');
  const m = attrs.match(re);
  return m ? (m[1] ?? m[2] ?? m[3] ?? '') : '';
}

function trouverMeta(cle, valeur) {
  return extraireBalises(htmlSansCommentaires, 'meta').find(
    (m) => extraireAttr(m.attrs, cle).toLowerCase() === valeur.toLowerCase()
  );
}

function csp() {
  const metaCsp = trouverMeta('http-equiv', 'Content-Security-Policy');
  if (!metaCsp) return null;
  const contenu = extraireAttr(metaCsp.attrs, 'content');
  if (!contenu) return null;
  return Object.fromEntries(
    contenu
      .split(';')
      .map((d) => d.trim().split(/\s+/))
      .filter((d) => d[0])
      .map(([n, ...v]) => [n.toLowerCase(), v])
  );
}

function supprimerCommentairesJs(source) {
  let out = '';
  let i = 0;
  let quote = null;
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (quote) {
      out += ch;
      if (ch === '\\' && i + 1 < source.length) {
        out += next;
        i += 2;
        continue;
      }
      if (ch === quote) quote = null;
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < source.length && source[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) i += 1;
      i += 2;
      out += ' ';
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function extraireBlocsGroupe(sourceHtml) {
  const groupes = [];
  const debutRe = /<div\b[^>]*\bclass=["'](?:[^"']*\s)?groupe(?:\s[^"']*)?["'][^>]*>/gi;
  const divTagRe = /<\/?div\b[^>]*>/gi;
  let match;
  while ((match = debutRe.exec(sourceHtml)) !== null) {
    let profondeur = 1;
    divTagRe.lastIndex = match.index + match[0].length;
    let tag;
    while ((tag = divTagRe.exec(sourceHtml)) !== null) {
      if (tag[0].startsWith('</')) profondeur -= 1;
      else profondeur += 1;
      if (profondeur === 0) {
        groupes.push(sourceHtml.slice(match.index, tag.index + tag[0].length));
        break;
      }
    }
    assert.equal(profondeur, 0, 'balise <div class="groupe"> non fermée dans index.html');
  }
  return groupes;
}

function lireBlocCss(zone, debut) {
  let prof = 1;
  let j = debut;
  let quote = null;
  while (j < zone.length && prof > 0) {
    const ch = zone[j];
    if (quote) {
      if (ch === '\\') {
        j += 2;
        continue;
      }
      if (ch === quote) quote = null;
    } else {
      if (ch === '"' || ch === "'") quote = ch;
      else if (ch === '{') prof += 1;
      else if (ch === '}') prof -= 1;
    }
    j += 1;
  }
  return { contenu: zone.slice(debut, j - 1), fin: j };
}

function parserDeclarationsCss(corps) {
  const decls = new Map();
  for (const part of corps.split(';')) {
    const idx = part.indexOf(':');
    if (idx === -1) continue;
    const prop = part.slice(0, idx).trim().toLowerCase();
    const val = part.slice(idx + 1).trim();
    if (prop) decls.set(prop, val);
  }
  return decls;
}

function decouperSelecteursCss(entete) {
  const res = [];
  let courant = '';
  let prof = 0;
  for (const ch of entete) {
    if (ch === '(') prof += 1;
    else if (ch === ')') prof = Math.max(0, prof - 1);
    if (ch === ',' && prof === 0) {
      if (courant.trim()) res.push(courant.trim());
      courant = '';
    } else {
      courant += ch;
    }
  }
  if (courant.trim()) res.push(courant.trim());
  return res;
}

function normaliserSelecteurCss(s) {
  return s
    .replace(/\s+/g, ' ')
    .replace(/\s*([(),>+~])\s*/g, '$1')
    .replace(/:is\(/g, ':is(')
    .trim();
}

function parserCss(source) {
  const reglesBase = [];
  const medias = [];

  function parcourir(zone, cible) {
    let k = 0;
    while (k < zone.length) {
      const accolade = zone.indexOf('{', k);
      if (accolade === -1) break;
      const entete = zone.slice(k, accolade).trim();
      const { contenu, fin } = lireBlocCss(zone, accolade + 1);
      if (/^@media\b/i.test(entete)) {
        const sousRegles = [];
        parcourir(contenu, sousRegles);
        medias.push({ condition: entete, regles: sousRegles });
      } else {
        cible.push({
          selecteur: entete,
          selecteurs: decouperSelecteursCss(entete),
          declarations: parserDeclarationsCss(contenu),
          brut: contenu,
        });
      }
      k = fin;
    }
  }

  parcourir(source, reglesBase);
  return { reglesBase, medias };
}

function hexVersRgb(hex) {
  const propre = hex.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(propre)) {
    return [...propre].map((c) => Number.parseInt(c + c, 16) / 255);
  }
  if (/^[0-9a-f]{6}$/i.test(propre)) {
    return [0, 2, 4].map((i) => Number.parseInt(propre.slice(i, i + 2), 16) / 255);
  }
  throw new Error(`Couleur hexadécimale invalide : ${hex}`);
}

function luminanceRelative(hex) {
  const [r, g, b] = hexVersRgb(hex).map((c) =>
    c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratioContraste(hex1, hex2) {
  const l1 = luminanceRelative(hex1);
  const l2 = luminanceRelative(hex2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function normaliserPilule(texte) {
  return texte
    .replace(/&nbsp;/gi, ' ')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function decoderEntitesTexte(texte) {
  return texte
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

test('la page a une règle de sécurité (CSP) stricte', () => {
  const c = csp();
  assert.ok(c, 'index.html : pas de CSP');
  assert.deepEqual(c['default-src'], ["'none'"]);
  assert.deepEqual(c['script-src'], ["'self'"]);
  assert.deepEqual(c['style-src'], ["'self'"]);
  assert.deepEqual(c['font-src'], ["'self'"]);
  assert.deepEqual(c['img-src'], ["'self'"]);
  assert.deepEqual(c['object-src'], ["'none'"]);
  assert.deepEqual(c['base-uri'], ["'none'"]);
  assert.deepEqual(c['form-action'], ["'none'"]);
  assert.equal(c['connect-src'], undefined, 'connect-src ne doit pas être présent dans la CSP');

  const metaReferrer = trouverMeta('name', 'referrer');
  assert.ok(metaReferrer, '<meta name="referrer"> introuvable dans index.html');
  assert.equal(
    extraireAttr(metaReferrer.attrs, 'content').toLowerCase(),
    'no-referrer',
    'referrer doit valoir no-referrer'
  );

  for (const [nom, valeurs] of Object.entries(c)) {
    assert.ok(!valeurs.includes("'unsafe-inline'"), `${nom} autorise 'unsafe-inline'`);
    assert.ok(!valeurs.includes("'unsafe-eval'"), `${nom} autorise 'unsafe-eval'`);
    assert.ok(!valeurs.some((v) => /^https?:|^\*$|^\w+\.\w+/.test(v)), `${nom} autorise un autre site`);
  }
});

test('rien n\'est écrit en ligne dans la page (bloqué par la CSP)', () => {
  assert.ok(!/<style[\s>]/i.test(htmlSansCommentaires), 'un bloc <style> est écrit dans index.html : le mettre dans style.css');
  assert.ok(
    !/<script(?![^>]*\bsrc=)[^>]*>\s*\S/i.test(htmlSansCommentaires),
    'du code <script> est écrit dans index.html : le mettre dans script.js'
  );

  const toutesBalises = [...htmlSansCommentaires.matchAll(/<[a-zA-Z][a-zA-Z0-9-]*\b((?:[^>"']|"[^"]*"|'[^']*')*)>/g)];
  for (const m of toutesBalises) {
    const attrs = m[1];
    assert.ok(
      !/(?:^|\s)style\s*=/i.test(attrs),
      `un attribut style= est dans index.html : ${m[0].slice(0, 120)}`
    );
    assert.ok(
      !/(?:^|\s)on[a-z]+\s*=/i.test(attrs),
      `un attribut on…= est dans index.html : ${m[0].slice(0, 120)}`
    );
  }
});

test('aucun fichier n\'est chargé depuis un autre site (pas de Google Fonts, pas de CDN)', () => {
  for (const tag of ['link', 'script', 'img', 'iframe', 'source', 'video', 'audio']) {
    for (const b of extraireBalises(htmlSansCommentaires, tag)) {
      if (tag === 'link' && extraireAttr(b.attrs, 'rel').toLowerCase() === 'canonical') continue;
      const src = extraireAttr(b.attrs, 'src');
      const href = extraireAttr(b.attrs, 'href');
      for (const cible of [src, href]) {
        if (!cible) continue;
        assert.ok(!/^(https?:)?\/\//i.test(cible), `chargement externe interdit : ${b.brut.slice(0, 120)}`);
      }
    }
  }
  assert.ok(!/fonts\.(googleapis|gstatic)\.com/i.test(html + css), 'Google Fonts est encore appelé');
  assert.ok(!/@import/i.test(cssSansCommentaires), 'style.css importe une autre feuille');
  assert.ok(!/url\(\s*["']?(https?:)?\/\//i.test(cssSansCommentaires), 'style.css utilise une ressource externe');
  assert.ok(!/(fetch|import|importScripts)\s*\(\s*["'`](https?:)?\/\//.test(js), 'script.js contacte un autre site');
});

test('chaque fichier appelé par la page ou le style existe (sensible à la casse)', () => {
  assert.ok(!/data:image\//i.test(html), 'index.html ne doit contenir aucune image data:image/ en Base64');

  const locaux = [];
  for (const tag of ['link', 'script', 'img']) {
    for (const b of extraireBalises(htmlSansCommentaires, tag)) {
      const ref = extraireAttr(b.attrs, 'src') || extraireAttr(b.attrs, 'href');
      if (ref && !ref.startsWith('#') && !/^[a-z][a-z0-9+.-]*:/i.test(ref)) {
        locaux.push(ref);
      }
    }
  }
  for (const b of extraireBalises(htmlSansCommentaires, 'a')) {
    const href = extraireAttr(b.attrs, 'href');
    if (href && /^[^#:?]+\.(?:pdf|txt|png)$/i.test(href) && !/^[a-z][a-z0-9+.-]*:/i.test(href)) {
      locaux.push(href);
    }
  }
  for (const m of cssSansCommentaires.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) {
    if (!m[1].startsWith('data:')) locaux.push(m[1]);
  }

  assert.ok(locaux.includes('style.css') && locaux.includes('script.js'));
  for (const img of ['images/favicon.png', 'images/apple-touch-icon.png', 'images/logo.webp']) {
    assert.ok(locaux.includes(img), `${img} doit être référencé dans index.html`);
  }
  for (const img of ['images/favicon.png', 'images/apple-touch-icon.png', 'images/logo.webp', 'apercu.png']) {
    assert.ok(existe(img), `${img} est manquant (ou casse incorrecte)`);
    assert.ok(fs.statSync(path.join(racine, img)).size > 0, `${img} est vide`);
  }
  for (const f of locaux) {
    assert.ok(existe(f), `${f} est appelé mais n'existe pas sur disque (vérification sensible à la casse)`);
  }

  const pdfsDisque = fs.readdirSync(path.join(racine, 'regles'))
    .filter((f) => f.toLowerCase().endsWith('.pdf'))
    .map((f) => `regles/${f}`);
  const pdfsHtml = [
    ...new Set(
      extraireBalises(htmlSansCommentaires, 'a')
        .map((b) => extraireAttr(b.attrs, 'href'))
        .filter((href) => /^regles\/[^#?]+\.pdf$/i.test(href))
        .map((href) => decodeURI(href))
    ),
  ];
  assert.ok(pdfsDisque.length > 0, 'aucun PDF trouvé dans regles/');
  assert.deepEqual(pdfsHtml.sort(), pdfsDisque.sort(), 'les PDF de regles/ et ceux référencés dans index.html doivent correspondre exactement');
});

test('polices embarquées : déclarées, présentes et accompagnées de leur licence', () => {
  const declarees = [...cssSansCommentaires.matchAll(/@font-face\s*\{[^}]*url\(\s*["']([^"']+)["']\s*\)/g)].map((m) => m[1]);
  const fichiers = fs.readdirSync(path.join(racine, 'polices')).filter((f) => f.endsWith('.woff2')).map((f) => `polices/${f}`);
  assert.deepEqual([...declarees].sort(), [...fichiers].sort(), 'chaque police de polices/ doit être déclarée une fois dans style.css, et inversement');
  const familles = new Set([...cssSansCommentaires.matchAll(/@font-face\s*\{[^}]*font-family:\s*["']([^"']+)["']/g)].map((m) => m[1]));
  assert.deepEqual([...familles].sort(), ['JetBrains Mono', 'Literata', 'Oxanium']);
  const tiers = lire('licences-tierces.txt');
  for (const [famille, licence] of [['Oxanium', 'polices/OFL-oxanium.txt'], ['Literata', 'polices/OFL-literata.txt'], ['JetBrains Mono', 'polices/OFL-jetbrains-mono.txt']]) {
    assert.ok(existe(licence), `${licence} introuvable`);
    assert.ok(tiers.includes(famille), `${famille} n'est pas créditée dans licences-tierces.txt`);
    assert.ok(tiers.includes(licence), `licences-tierces.txt ne renvoie pas vers ${licence}`);
    assert.match(lire(licence), /SIL Open Font License/, `${licence} n'est pas la licence OFL`);
  }
});

test('les liens target="_blank" ont rel="noopener noreferrer" et les liens externes utilisent https://', () => {
  const liens = extraireBalises(htmlSansCommentaires, 'a');
  let nbExternesHttps = 0;
  let nbTargetBlank = 0;
  for (const lien of liens) {
    const href = extraireAttr(lien.attrs, 'href');
    const target = extraireAttr(lien.attrs, 'target');
    const rel = extraireAttr(lien.attrs, 'rel');
    assert.ok(href.length > 0, `lien <a> sans href : ${lien.brut}`);
    assert.ok(!/^(?:http:\/\/|\/\/|javascript:|data:)/i.test(href), `protocole interdit dans href : ${href}`);
    if (href.startsWith('https://')) nbExternesHttps += 1;
    else if (!href.startsWith('#') && !href.startsWith('mailto:')) {
      assert.ok(!/^[a-z][a-z0-9+.-]*:/i.test(href), `schéma inattendu dans href : ${href}`);
      assert.ok(existe(href.split('#')[0]), `lien local cassé : ${href}`);
    }
    if (target.toLowerCase() === '_blank') {
      nbTargetBlank += 1;
      const tokens = rel.toLowerCase().split(/\s+/).filter(Boolean);
      assert.ok(tokens.includes('noopener') && tokens.includes('noreferrer'), `target="_blank" sans rel="noopener noreferrer" : ${href}`);
      const estHttps = href.startsWith('https://');
      const estLocal = !/^[a-z][a-z0-9+.-]*:/i.test(href) && existe(href.split('#')[0]);
      assert.ok(estHttps || estLocal, `lien target="_blank" non HTTPS ni fichier local : ${href}`);
    }
  }
  assert.ok(nbExternesHttps > 0, 'aucun lien externe https:// détecté');
  assert.ok(nbTargetBlank > 0, 'aucun lien target="_blank" détecté');
});

test('aucune mention obsolète à Google Fonts dans les mentions légales et la page', () => {
  const mentions = htmlSansCommentaires.match(/<details\b[^>]*\bid=["']mentions["'][^>]*>([\s\S]*?)<\/details>/i);
  assert.ok(mentions, 'section #mentions introuvable dans index.html');
  assert.ok(!/google\s*fonts/i.test(mentions[1]), 'Google Fonts ne doit plus être mentionné dans #mentions');
  assert.ok(!/google\s*fonts/i.test(html), 'Google Fonts ne doit plus être mentionné dans index.html');
});

test('landmarks sémantiques et lien d\'évitement (skip-link)', () => {
  const skipLink = extraireBalises(htmlSansCommentaires, 'a').find((a) => {
    const classes = extraireAttr(a.attrs, 'class').split(/\s+/);
    return classes.includes('skip-link') && extraireAttr(a.attrs, 'href') === '#contenu';
  });
  assert.ok(skipLink, '<a class="skip-link" href="#contenu"> introuvable');

  const header = extraireBalises(htmlSansCommentaires, 'header')[0];
  assert.ok(header, '<header> introuvable');
  assert.ok(skipLink.index < header.index, 'le skip-link doit précéder <header>');

  const mainOuvrant = extraireBalises(htmlSansCommentaires, 'main').find(
    (m) => extraireAttr(m.attrs, 'id') === 'contenu'
  );
  assert.ok(mainOuvrant, '<main id="contenu"> introuvable');
  assert.ok(header.index < mainOuvrant.index, '<header> doit précéder <main>');

  const finMain = htmlSansCommentaires.search(/<\/main\s*>/i);
  assert.ok(finMain > mainOuvrant.index, '</main> introuvable');

  const footer = extraireBalises(htmlSansCommentaires, 'footer')[0];
  assert.ok(footer, '<footer> introuvable');
  assert.ok(footer.index > finMain, '<footer> doit être placé après </main>');
  assert.ok(
    extraireAttr(footer.attrs, 'class').split(/\s+/).includes('page'),
    '<footer> doit conserver la classe .page'
  );
});

test('hiérarchie des titres continue, zéro ID dupliqué et zéro ancre interne cassée', () => {
  const titres = [...htmlSansCommentaires.matchAll(/<h([1-6])\b([^>]*)>([\s\S]*?)<\/h\1>/gi)];
  assert.ok(titres.length > 0, 'aucun titre détecté');
  assert.equal(Number.parseInt(titres[0][1], 10), 1, 'le premier titre de la page doit être un <h1>');

  let niveauPrecedent = 1;
  for (const t of titres) {
    const niveau = Number.parseInt(t[1], 10);
    assert.ok(
      niveau <= niveauPrecedent + 1,
      `saut de niveau de titre h${niveauPrecedent} -> h${niveau} sur "${decoderEntitesTexte(t[3])}"`
    );
    niveauPrecedent = niveau;
  }

  const sectionAuteur = htmlSansCommentaires.match(/<section\b[^>]*\bid=["']auteur["'][^>]*>([\s\S]*?)<\/section>/i);
  assert.ok(sectionAuteur, 'section #auteur introuvable');
  assert.ok(
    extraireBalises(sectionAuteur[1], 'h2').some((h) => extraireAttr(h.attrs, 'class').split(/\s+/).includes('nom')),
    '#auteur doit contenir <h2 class="nom">'
  );

  const sectionApps = htmlSansCommentaires.match(/<section\b[^>]*\bid=["']applications["'][^>]*>([\s\S]*?)<\/section>/i);
  assert.ok(sectionApps, 'section #applications introuvable');
  const cartesApp = [...sectionApps[1].matchAll(/<article\b[^>]*\bclass=["'][^"']*\bapp\b[^"']*["'][^>]*>([\s\S]*?)<\/article>/gi)];
  assert.equal(cartesApp.length, 31, '31 cartes .app attendues dans #applications');
  for (const carte of cartesApp) {
    assert.match(carte[1], /<h4\b/i, 'chaque carte .app de #applications doit utiliser <h4>');
  }

  const footerBloc = htmlSansCommentaires.match(/<footer\b[^>]*>([\s\S]*?)<\/footer>/i);
  assert.ok(footerBloc, '<footer> introuvable');
  assert.match(footerBloc[1], /<h2\b/i, '<footer> doit contenir un <h2>');

  const mentionsBloc = htmlSansCommentaires.match(/<details\b[^>]*\bid=["']mentions["'][^>]*>([\s\S]*?)<\/details>/i);
  assert.ok(mentionsBloc, '#mentions introuvable');
  assert.match(mentionsBloc[1], /<h3\b/i, '#mentions doit contenir des <h3>');
  assert.ok(!/<h4\b/i.test(mentionsBloc[1]), '#mentions ne doit pas sauter vers <h4>');

  const ids = new Set();
  const balises = [...htmlSansCommentaires.matchAll(/<[a-zA-Z][a-zA-Z0-9-]*\b((?:[^>"']|"[^"]*"|'[^']*')*)>/g)];
  for (const b of balises) {
    const id = extraireAttr(b[1], 'id');
    if (!id) continue;
    assert.ok(!ids.has(id), `attribut id dupliqué dans index.html : #${id}`);
    ids.add(id);
  }

  for (const a of extraireBalises(htmlSansCommentaires, 'a')) {
    const href = extraireAttr(a.attrs, 'href');
    if (href.startsWith('#')) {
      const cible = href.slice(1);
      assert.ok(cible.length > 0 && ids.has(cible), `lien interne cassé : href="${href}"`);
    }
  }
});

test('ergonomie CSS, contraste WCAG AA et protection DEF-01 / code mort', () => {
  const { reglesBase, medias } = parserCss(cssSansCommentaires);

  const aScrollMargin = (regles) =>
    regles.some((r) => {
      const val = r.declarations.get('scroll-margin-top');
      if (!val || /^0(?:px)?$/i.test(val)) return false;
      const sels = r.selecteurs.map(normaliserSelecteurCss);
      const aSection = sels.includes('section');
      const aMainInteractif = sels.some((s) => s === 'main :is(a,button,summary,input)');
      const aFooterInteractif = sels.some((s) => s === 'footer :is(a,button,summary,input)');
      return aSection && aMainInteractif && aFooterInteractif;
    });

  assert.ok(
    aScrollMargin(reglesBase),
    'scroll-margin-top requis en base sur section, main :is(a,button,summary,input) et footer :is(a,button,summary,input)'
  );

  const mediaMobile = medias.find((m) => /\(\s*max-width\s*:\s*760px\s*\)/i.test(m.condition));
  assert.ok(mediaMobile, '@media (max-width:760px) introuvable dans style.css');
  assert.ok(
    aScrollMargin(mediaMobile.regles),
    'scroll-margin-top requis dans @media (max-width:760px) sur section et les contrôles interactifs (DEF-01)'
  );

  const trouverRegle = (selecteurCible) =>
    reglesBase.find((r) =>
      r.selecteurs.map(normaliserSelecteurCss).includes(normaliserSelecteurCss(selecteurCible))
    );

  const verifMinHeight44 = (selecteur) => {
    const regle = trouverRegle(selecteur);
    assert.ok(regle, `règle ${selecteur} introuvable dans style.css`);
    const mh = regle.declarations.get('min-height') || '';
    const m = mh.match(/^(\d+(?:\.\d+)?)px$/i);
    assert.ok(m && Number.parseFloat(m[1]) >= 44, `${selecteur} doit définir min-height >= 44px (trouvé "${mh}")`);
    return regle;
  };

  const regleBouton = verifMinHeight44('.bouton');
  assert.equal(regleBouton.declarations.get('display'), 'inline-flex', '.bouton doit avoir display:inline-flex');
  assert.equal(regleBouton.declarations.get('text-decoration'), 'none', '.bouton doit avoir text-decoration:none');

  verifMinHeight44('.modes button');
  verifMinHeight44('.filtre-bouton');
  verifMinHeight44('.petit-bouton');

  const regleRoot = trouverRegle(':root');
  assert.ok(regleRoot, 'bloc :root introuvable dans style.css');
  const couleurHorreur = regleRoot.declarations.get('--horreur');
  const couleurTable = regleRoot.declarations.get('--table');
  assert.ok(couleurHorreur && couleurTable, 'variables --horreur et --table requises dans :root');
  const contraste = ratioContraste(couleurHorreur, couleurTable);
  assert.ok(
    contraste >= 4.5,
    `contraste --horreur (${couleurHorreur}) sur --table (${couleurTable}) insuffisant : ${contraste.toFixed(2)}:1 (< 4.5:1)`
  );

  const classesMortes = ['app-tag', 'a-completer', 'telechargement', 'note-petite'];
  for (const cls of classesMortes) {
    assert.ok(!new RegExp(`\\.${cls}\\b`).test(cssSansCommentaires), `classe CSS morte .${cls} trouvée dans style.css`);
  }
  for (const b of [...htmlSansCommentaires.matchAll(/<[a-zA-Z][a-zA-Z0-9-]*\b((?:[^>"']|"[^"]*"|'[^']*')*)>/g)]) {
    const tokens = extraireAttr(b[1], 'class').split(/\s+/).filter(Boolean);
    for (const cls of classesMortes) {
      assert.ok(!tokens.includes(cls), `classe morte "${cls}" trouvée dans index.html`);
    }
  }
});

test('sûreté JavaScript (CSPRNG, zéro primitive dangereuse) et contrat DOM', () => {
  const jsSansCommentaires = supprimerCommentairesJs(js);

  assert.match(jsSansCommentaires, /\bcrypto\.getRandomValues\s*\(/, 'script.js doit utiliser crypto.getRandomValues');
  assert.ok(!/\bMath\.random\b/.test(jsSansCommentaires), 'script.js ne doit pas utiliser Math.random');
  assert.ok(!/\bvar\b/.test(jsSansCommentaires), 'script.js ne doit pas utiliser var');
  assert.ok(
    !/\b(?:innerHTML|outerHTML|insertAdjacentHTML)\b/.test(jsSansCommentaires),
    'script.js ne doit pas utiliser innerHTML/outerHTML/insertAdjacentHTML'
  );
  assert.ok(!/\bdocument\.write\b/.test(jsSansCommentaires), 'script.js ne doit pas utiliser document.write');
  assert.ok(!/\beval\s*\(/.test(jsSansCommentaires), 'script.js ne doit pas utiliser eval()');
  assert.ok(!/\bnew\s+Function\b/.test(jsSansCommentaires), 'script.js ne doit pas utiliser new Function');

  const idsHtml = new Set(
    [...htmlSansCommentaires.matchAll(/<[a-zA-Z][a-zA-Z0-9-]*\b((?:[^>"']|"[^"]*"|'[^']*')*)>/g)]
      .map((b) => extraireAttr(b[1], 'id'))
      .filter(Boolean)
  );

  const idsRequis = [
    'de',
    'valeur',
    'resultat',
    'lancer',
    'historique-des',
    'copier',
    'email',
    'copie-statut',
    'applications',
    'apps-outils',
    'recherche-apps',
    'effacer-recherche',
    'apps-statut',
    'apps-vide',
    'reinitialiser-apps',
  ];

  const idsJs = new Set(
    [...jsSansCommentaires.matchAll(/document\.getElementById\(\s*["']([^"']+)["']\s*\)/g)].map((m) => m[1])
  );

  for (const id of idsRequis) {
    assert.ok(idsJs.has(id), `script.js doit référencer l'ID #${id}`);
    assert.ok(idsHtml.has(id), `index.html doit contenir l'ID #${id} attendu par script.js`);
  }
  for (const id of idsJs) {
    assert.ok(idsHtml.has(id), `script.js référence un ID absent de index.html : #${id}`);
  }
});

test('médias Open Graph (apercu.png 1200x630), sitemap.xml et robots.txt valides', () => {
  const pngBuf = fs.readFileSync(path.join(racine, 'apercu.png'));
  assert.ok(pngBuf.length >= 24, 'apercu.png trop court');
  const signaturePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.ok(pngBuf.subarray(0, 8).equals(signaturePng), 'apercu.png n\'a pas une signature PNG valide');
  assert.equal(pngBuf.subarray(12, 16).toString('ascii'), 'IHDR', 'apercu.png : chunk IHDR manquant');
  const largeur = pngBuf.readUInt32BE(16);
  const hauteur = pngBuf.readUInt32BE(20);
  assert.equal(largeur, 1200, `apercu.png doit faire 1200 px de large (trouvé ${largeur})`);
  assert.equal(hauteur, 630, `apercu.png doit faire 630 px de haut (trouvé ${hauteur})`);

  const metaOgImage = trouverMeta('property', 'og:image');
  const metaOgWidth = trouverMeta('property', 'og:image:width');
  const metaOgHeight = trouverMeta('property', 'og:image:height');
  const metaTwitterCard = trouverMeta('name', 'twitter:card');
  assert.ok(metaOgImage && extraireAttr(metaOgImage.attrs, 'content').endsWith('/apercu.png'), 'og:image doit pointer vers apercu.png');
  assert.ok(metaOgWidth && extraireAttr(metaOgWidth.attrs, 'content') === String(largeur), 'og:image:width ne correspond pas à apercu.png');
  assert.ok(metaOgHeight && extraireAttr(metaOgHeight.attrs, 'content') === String(hauteur), 'og:image:height ne correspond pas à apercu.png');
  assert.ok(
    metaTwitterCard && extraireAttr(metaTwitterCard.attrs, 'content') === 'summary_large_image',
    'twitter:card doit valoir summary_large_image'
  );

  assert.ok(existe('sitemap.xml'), 'sitemap.xml manquant');
  const baseUrl = 'https://ferrusdantioch.github.io/omni-systeme/';
  const sitemap = lire('sitemap.xml');
  const locs = [...sitemap.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1]);
  assert.ok(locs.length >= 5, `au moins 5 URLs attendues dans sitemap.xml (trouvé ${locs.length})`);
  for (const loc of locs) {
    assert.ok(loc.startsWith(baseUrl), `URL inattendue dans sitemap.xml : ${loc}`);
    const relatif = loc.slice(baseUrl.length);
    const fichier = relatif === '' ? 'index.html' : relatif;
    assert.ok(existe(fichier), `URL sitemap.xml introuvable sur disque (sensible à la casse) : ${fichier}`);
  }

  assert.ok(existe('robots.txt'), 'robots.txt manquant');
  const robots = lire('robots.txt');
  assert.match(robots, /^User-agent:\s*\*/im, 'robots.txt : User-agent: * manquant');
  assert.match(robots, /^Allow:\s*\//im, 'robots.txt : Allow: / manquant');
  assert.match(robots, new RegExp(`^Sitemap:\\s*${baseUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}sitemap\\.xml\\s*$`, 'im'));
});

test('portfolio #applications, compteurs et conformité SKILL.md (licence & contact)', () => {
  const sectionApps = htmlSansCommentaires.match(/<section\b[^>]*\bid=["']applications["'][^>]*>([\s\S]*?)<\/section>/i);
  assert.ok(sectionApps, 'section #applications introuvable');
  const blocApps = sectionApps[1];

  assert.match(blocApps, /<ul\b[^>]*\bclass=["'][^"']*\bpromesses\b[^"']*["'][^>]*>[\s\S]*?100&nbsp;%\s*gratuit[\s\S]*?Sans compte[\s\S]*?Local\s*(?:&amp;|&)\s*hors ligne[\s\S]*?<\/ul>/i);
  assert.match(blocApps, /<details\b[^>]*\bclass=["'][^"']*\bnote-android\b[^"']*["'][^>]*>/i, '<details class="note-android"> manquant');

  const vedettes = [...blocApps.matchAll(/<article\b([^>]*\bclass=["'][^"']*\bvedette\b[^"']*["'][^>]*)>([\s\S]*?)<\/article>/gi)];
  const cartes = [...blocApps.matchAll(/<article\b([^>]*\bclass=["'][^"']*\bapp\b[^"']*["'][^>]*)>([\s\S]*?)<\/article>/gi)];
  assert.equal(vedettes.length, 2, '2 cartes .vedette attendues');
  assert.equal(cartes.length, 31, '31 cartes .app attendues');
  assert.equal(vedettes.length + cartes.length, 33, '33 applications au total attendues');

  const groupes = extraireBlocsGroupe(blocApps);
  assert.equal(groupes.length, 5, `5 groupes attendus, trouvé ${groupes.length}`);
  const comptesParCategorie = new Map([
    ['toutes', vedettes.length + cartes.length],
    ['jdr', vedettes.filter((v) => extraireAttr(v[1], 'data-categorie') === 'jdr').length],
  ]);

  for (const bloc of groupes) {
    const catMatch = bloc.match(/^<div\b([^>]*)>/i);
    const cat = catMatch ? extraireAttr(catMatch[1], 'data-categorie') : '';
    const titre = bloc.match(/<div\b[^>]*\bclass=["'](?:[^"']*\s)?groupe-titre(?:\s[^"']*)?["'][^>]*>[\s\S]*?<span\b[^>]*>\s*(\d+)\s+applications?\s*<\/span>/i);
    assert.ok(titre, 'compteur <span>N applications</span> introuvable dans un .groupe');
    const declare = Number.parseInt(titre[1], 10);
    const nbCartes = [...bloc.matchAll(/<article\b[^>]*\bclass=["'](?:[^"']*\s)?app(?:\s[^"']*)?["'][^>]*>/gi)].length;
    assert.equal(nbCartes, declare, `compteur groupe (${declare}) != nombre réel de cartes (${nbCartes})`);
    if (cat) comptesParCategorie.set(cat, nbCartes);
  }

  const boutonsFiltre = [...blocApps.matchAll(/<button\b([^>]*\bclass=["'][^"']*\bfiltre-bouton\b[^"']*["'][^>]*)>([\s\S]*?)<\/button>/gi)];
  const attendusFiltres = [
    ['toutes', 33],
    ['jdr', 2],
    ['bureautique', 8],
    ['quotidien', 13],
    ['creation', 4],
    ['jeux', 3],
    ['personnel', 3],
  ];
  assert.equal(boutonsFiltre.length, attendusFiltres.length, '7 boutons .filtre-bouton attendus');

  const capturesAttendues = [
    'assets/captures/omni-brain-assistant.png',
    'assets/captures/omni-brain-createur.png',
    'assets/captures/omni-brain-confidentialite.png',
    'assets/captures/omni-brain-link.jpg',
    'assets/captures/omni-sentinelle.png',
  ];
  const imgsSection = extraireBalises(blocApps, 'img');
  for (const cap of capturesAttendues) {
    const img = imgsSection.find((b) => extraireAttr(b.attrs, 'src') === cap);
    assert.ok(img, `Capture attendue absente du portfolio : ${cap}`);
    assert.equal(extraireAttr(img.attrs, 'loading').toLowerCase(), 'lazy', `${cap} doit avoir loading="lazy"`);
    assert.ok(extraireAttr(img.attrs, 'alt').trim().length >= 20, `${cap} doit avoir un alt descriptif`);
  }
  assert.match(blocApps, /Outils personnels \(non distribués\)/i);
  assert.match(blocApps, /non téléchargeable · non publié sur GitHub/i);

  const boutonsCapture = [...blocApps.matchAll(/<button\b([^>]*\bclass=["'][^"']*\bcapture-btn\b[^"']*["'][^>]*)>([\s\S]*?)<\/button>/gi)];
  assert.equal(boutonsCapture.length, capturesAttendues.length, 'chaque capture doit être enveloppée dans un <button class="capture-btn">');
  for (const btn of boutonsCapture) {
    assert.equal(extraireAttr(btn[1], 'type'), 'button');
    assert.ok(extraireAttr(btn[1], 'aria-label').trim().length >= 10, 'capture-btn doit avoir un aria-label explicite');
    assert.match(btn[2], /<img\b/i, 'capture-btn doit contenir l’image de capture');
  }

  assert.match(htmlSansCommentaires, /<div\b[^>]*\bid=["']lightbox["'][^>]*\brole=["']dialog["'][^>]*\bhidden\b/i, 'modale #lightbox requise');
  assert.match(htmlSansCommentaires, /id=["']lightbox-fermer["']/i, '#lightbox-fermer requis');
  assert.match(htmlSansCommentaires, /id=["']lightbox-img["']/i, '#lightbox-img requis');
  assert.match(htmlSansCommentaires, /id=["']lightbox-legende["']/i, '#lightbox-legende requis');
  assert.match(cssSansCommentaires, /\.capture-btn\{[^}]*cursor:zoom-in/i, '.capture-btn doit utiliser cursor:zoom-in');
  assert.match(cssSansCommentaires, /\.lightbox-img\{[^}]*object-fit:contain/i, '.lightbox-img doit conserver les proportions via object-fit:contain');
  assert.match(cssSansCommentaires, /\.lightbox-cadre\{[^}]*max-width:96vw/i, '.lightbox-cadre doit autoriser jusqu’à 96vw sur grand écran');
  assert.match(cssSansCommentaires, /\.lightbox-img\{[^}]*width:auto[^}]*max-height:85vh[^}]*object-fit:contain/i, '.lightbox-img doit préserver la netteté native (width:auto, max-height:85vh, object-fit:contain)');
  assert.doesNotMatch(cssSansCommentaires, /\.lightbox-img\{[^}]*(?:width:100%|filter:|transform:)/i, '.lightbox-img ne doit pas étirer en width:100% ni appliquer de filtre/transformation floutante');
  assert.doesNotMatch(cssSansCommentaires, /\.lightbox\{[^}]*(?:backdrop-filter:|filter:)/i, '.lightbox ne doit pas appliquer de filtre de flou');
  assert.match(js, /lightboxImg\.setAttribute\(\s*["']src["']\s*,\s*src\s*\)/, 'script.js doit charger le fichier d’origine dans #lightbox-img');
  assert.match(js, /\.capture-btn/, 'script.js doit gérer les clics sur .capture-btn');
  assert.match(js, /Escape/, 'script.js doit fermer la lightbox sur Escape');
  for (const [cat, attendu] of attendusFiltres) {
    assert.equal(comptesParCategorie.get(cat), attendu, `nombre réel de cartes pour "${cat}" != ${attendu}`);
    const bouton = boutonsFiltre.find((b) => extraireAttr(b[1], 'data-categorie') === cat);
    assert.ok(bouton, `bouton .filtre-bouton manquant pour la catégorie "${cat}"`);
    const label = decoderEntitesTexte(bouton[2]);
    const nbLabel = label.match(/\((\d+)\)\s*$/);
    assert.ok(nbLabel, `compteur "(N)" manquant sur le bouton filtre "${label}"`);
    assert.equal(Number.parseInt(nbLabel[1], 10), attendu, `compteur du bouton "${label}" != ${attendu}`);
  }

  const pilulesRedondantes = new Set(['hors ligne', 'gratuit', '100 % gratuit', '100% gratuit', 'sans compte']);
  for (const carte of [...vedettes, ...cartes]) {
    const corps = carte[2];
    assert.match(
      corps,
      /<svg\b[^>]*\bclass=["'][^"']*\bapp-ico\b[^"']*["'][^>]*>[\s\S]*?<\/svg>/i,
      'chaque carte application doit contenir une icône SVG locale .app-ico'
    );
    const liste = corps.match(/<ul\b[^>]*\bclass=["'][^"']*\bfonctions\b[^"']*["'][^>]*>([\s\S]*?)<\/ul>/i);
    assert.ok(liste, 'liste <ul class="fonctions"> manquante sur une carte');
    const pilules = [...liste[1].matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map((m) => normaliserPilule(decoderEntitesTexte(m[1])));
    assert.ok(
      pilules.length >= 3 && pilules.length <= 6,
      `nombre de pilules hors norme SKILL.md (3..6) : trouvé ${pilules.length} (${pilules.join(', ')})`
    );
    for (const p of pilules) {
      assert.ok(
        !pilulesRedondantes.has(p),
        `pilule redondante avec .promesses détectée sur une carte : "${p}"`
      );
    }
  }

  const readme = lire('README.md');
  const license = lire('LICENSE');
  const mentions = htmlSansCommentaires.match(/<details\b[^>]*\bid=["']mentions["'][^>]*>([\s\S]*?)<\/details>/i)[1];
  const emailOfficiel = 'omni-systeme.choking513@passmail.net';

  assert.ok(readme.includes('CC BY-NC-ND 4.0'), 'README.md doit mentionner CC BY-NC-ND 4.0');
  assert.match(readme, /usage commercial est\s+interdit/i, 'README.md doit inclure l\'explication en français de la licence');
  assert.ok(readme.includes(emailOfficiel), 'README.md doit contenir l\'e-mail officiel');

  assert.ok(license.includes('CC BY-NC-ND 4.0'), 'LICENSE doit mentionner CC BY-NC-ND 4.0');
  assert.match(license, /Traduction française officielle/i, 'LICENSE doit contenir la traduction française officielle');

  assert.match(mentions, /(?:CC|Creative\s+Commons)\s+BY-NC-ND\s+4\.0/i, '#mentions doit mentionner CC BY-NC-ND 4.0');
  assert.match(mentions, /usage commercial est\s+interdit/i, '#mentions doit inclure l\'explication en français de la licence');
  assert.ok(mentions.includes(emailOfficiel), '#mentions doit contenir l\'e-mail officiel');
});

test('statut Google Play Store : 14 publiées, 2 en examen, Omni-Romancier en préparation v1 gratuite, 8 en conversion (dont 4 avec lien PWA public) et aucun lien 404', () => {
  const sectionApps = htmlSansCommentaires.match(/<section\b[^>]*\bid=["']applications["'][^>]*>([\s\S]*?)<\/section>/i);
  assert.ok(sectionApps, 'section #applications introuvable');
  const blocApps = sectionApps[1];

  const cartesToutes = [
    ...blocApps.matchAll(/<article\b([^>]*\bclass=["'][^"']*\b(?:vedette|app)\b[^"']*["'][^>]*)>([\s\S]*?)<\/article>/gi),
  ];

  const badgesConversion = [
    ...htmlSansCommentaires.matchAll(/<span\b[^>]*\bclass=["'][^"']*\bbadge-conversion\b[^"']*["'][^>]*>\s*En cours de conversion\s*<\/span>/gi),
  ];
  assert.equal(badgesConversion.length, 8, 'exactement 8 badges .badge-conversion "En cours de conversion" attendus dans index.html');

  const badgesExamen = [
    ...htmlSansCommentaires.matchAll(/<span\b[^>]*\bclass=["'][^"']*\bbadge-conversion\b[^"']*["'][^>]*>\s*En cours d'examen\s*<\/span>/gi),
  ];
  assert.equal(badgesExamen.length, 2, 'exactement 2 badges .badge-conversion "En cours d\'examen" attendus dans index.html');

  const badgesPlayBientot = [
    ...htmlSansCommentaires.matchAll(/<span\b[^>]*\bclass=["'][^"']*\bbadge-play\b[^"']*["'][^>]*>\s*Bientôt disponible sur Google Play\s*<\/span>/gi),
  ];
  assert.equal(badgesPlayBientot.length, 8, 'exactement 8 badges .badge-play "Bientôt disponible sur Google Play" attendus dans index.html');

  const badgesPlayPrep = [
    ...htmlSansCommentaires.matchAll(/<span\b[^>]*\bclass=["'][^"']*\bbadge-play\b[^"']*["'][^>]*>\s*v1 gratuite · Préparation Play Store\s*<\/span>/gi),
  ];
  assert.equal(badgesPlayPrep.length, 2, 'exactement 2 badges .badge-play "v1 gratuite · Préparation Play Store" attendus dans index.html (Omni-Romancier + #romans)');

  const appsAttenduesEnConversion = [
    'Omni-Oracle',
    'Omni-Calories',
    'Omni-PDF',
    'Omni-Musique',
  ];

  const appsEnExamenPlay = [
    'Omni-Time',
    'Omni-Transcripteur',
  ];

  const appsEnPreparationPlay = new Map([
    ['Omni-Romancier', 'v1 gratuite · Préparation Play Store'],
  ]);

  const appsEnConversionAvecPwa = new Map([
    ['Omni-Liseuse', 'https://ferrusdantioch.github.io/omni-liseuse/'],
    ['Omni-Schéma', 'https://ferrusdantioch.github.io/omni-schema/'],
    ['Refuge', 'https://ferrusdantioch.github.io/Refuge/'],
    ['Soutien-IMC', 'https://ferrusdantioch.github.io/Soutien-IMC/'],
  ]);

  const appsEnConversionAvecPwaEtBientotPlay = new Set([
    'Refuge',
    'Soutien-IMC',
  ]);

  const appsPublieesPlayAvecPwa = new Map([
    ['Cap', 'https://ferrusdantioch.github.io/Cap/'],
  ]);

  const appsPublieesPlay = new Map([
    ['Cap', 'https://play.google.com/store/apps/details?id=com.omnisysteme.cap'],
    ['Omni-Agenda', 'https://play.google.com/store/apps/details?id=com.omnisysteme.agenda'],
    ['Omni-Animalia', 'https://play.google.com/store/apps/details?id=com.omnisysteme.animalia'],
    ['Omni-Budget', 'https://play.google.com/store/apps/details?id=com.omnisysteme.budget'],
    ['Omni-Calculateur', 'https://play.google.com/store/apps/details?id=com.omnisysteme.calculateur'],
    ['Omni-Cooking', 'https://play.google.com/store/apps/details?id=com.omnisysteme.cooking'],
    ['Omni-Courses', 'https://play.google.com/store/apps/details?id=com.omnisysteme.courses'],
    ['Omni-Grimoire', 'https://play.google.com/store/apps/details?id=com.omnisysteme.grimoire'],
    ['Omni-MediKit', 'https://play.google.com/store/apps/details?id=com.omnisysteme.medikit'],
    ['Omni-Notes', 'https://play.google.com/store/apps/details?id=com.omnisysteme.notes'],
    ['Omni-Photo', 'https://play.google.com/store/apps/details?id=com.omnisysteme.photo'],
    ['Omni-Prompteur', 'https://play.google.com/store/apps/details?id=com.omnisysteme.prompteur'],
    ['Omni-Tableur', 'https://play.google.com/store/apps/details?id=com.omnisysteme.tableur'],
    ['Omni-Vidéo', 'https://play.google.com/store/apps/details?id=com.omnisysteme.video'],
  ]);

  let nbCartesPubliquesAvecLien = 0;
  let nbCartesEnConversionAvecPwa = 0;
  let nbCartesEnExamenPlay = 0;
  let nbCartesEnPreparationPlay = 0;
  let nbCartesPubliquesPlay = 0;
  let nbCartesPersoSansLien = 0;

  for (const carte of cartesToutes) {
    const attrs = carte[1];
    const corps = carte[2];
    const titreMatch = corps.match(/<h[34]\b[^>]*>([\s\S]*?)<\/h[34]>/i);
    const nomApp = titreMatch ? decoderEntitesTexte(titreMatch[1]) : '';
    const badgesCarte = [
      ...corps.matchAll(/<span\b[^>]*\bclass=["'][^"']*\bbadge-conversion\b[^"']*["'][^>]*>\s*En cours de conversion\s*<\/span>/gi),
    ];
    const badgesExamenCarte = [
      ...corps.matchAll(/<span\b[^>]*\bclass=["'][^"']*\bbadge-conversion\b[^"']*["'][^>]*>\s*En cours d'examen\s*<\/span>/gi),
    ];
    const badgesPlayCarte = [
      ...corps.matchAll(/<span\b[^>]*\bclass=["'][^"']*\bbadge-play\b[^"']*["'][^>]*>\s*Bientôt disponible sur Google Play\s*<\/span>/gi),
    ];
    const badgesPlayPrepCarte = [
      ...corps.matchAll(/<span\b[^>]*\bclass=["'][^"']*\bbadge-play\b[^"']*["'][^>]*>\s*v1 gratuite · Préparation Play Store\s*<\/span>/gi),
    ];
    const liensCarte = [...corps.matchAll(/<a\b[^>]*>/gi)];

    if (appsAttenduesEnConversion.includes(nomApp)) {
      assert.equal(badgesCarte.length, 1, `${nomApp} doit afficher exactement un badge "En cours de conversion"`);
      assert.equal(badgesExamenCarte.length, 0, `${nomApp} ne doit pas afficher de badge "En cours d'examen"`);
      assert.equal(badgesPlayCarte.length, 1, `${nomApp} doit afficher exactement un badge "Bientôt disponible sur Google Play"`);
      assert.equal(liensCarte.length, 0, `${nomApp} ne doit plus contenir de lien direct`);
      if (nomApp === 'Omni-PDF') {
        const texteCarte = decoderEntitesTexte(corps);
        assert.doesNotMatch(
          texteCarte,
          /\b(?:Ajoutez|vous|vos|votre)\b/i,
          `${nomApp} ne doit plus contenir de vouvoiement`
        );
        for (const attendu of ['Ajoute surlignages', 'Export PDF & JSON']) {
          assert.ok(texteCarte.includes(attendu), `Omni-PDF doit mentionner "${attendu}"`);
        }
      } else if (nomApp === 'Omni-Musique') {
        const texteCarte = decoderEntitesTexte(corps);
        assert.doesNotMatch(
          texteCarte,
          /\b(?:Profitez|vous|vos|votre)\b/i,
          `${nomApp} ne doit plus contenir de vouvoiement`
        );
        for (const attendu of ['Profite des pochettes', 'JSON']) {
          assert.ok(texteCarte.includes(attendu), `Omni-Musique doit mentionner "${attendu}"`);
        }
      }
    } else if (appsEnExamenPlay.includes(nomApp)) {
      assert.equal(badgesCarte.length, 0, `${nomApp} ne doit plus afficher de badge "En cours de conversion"`);
      assert.equal(badgesExamenCarte.length, 1, `${nomApp} doit afficher exactement un badge "En cours d'examen"`);
      assert.equal(badgesPlayCarte.length, 1, `${nomApp} doit afficher exactement un badge "Bientôt disponible sur Google Play"`);
      assert.equal(liensCarte.length, 0, `${nomApp} ne doit pas encore contenir de lien Play Store actif`);
      if (nomApp === 'Omni-Time') {
        const texteCarte = decoderEntitesTexte(corps);
        assert.doesNotMatch(
          texteCarte,
          /\b(?:vous|vos|votre|Réglez)\b/i,
          `${nomApp} ne doit plus contenir de vouvoiement`
        );
        for (const attendu of ['Règle tes rounds', 'Chronomètre', 'minuteur', 'intervalles', 'JSON']) {
          assert.ok(texteCarte.includes(attendu), `Omni-Time doit mentionner "${attendu}"`);
        }
      } else if (nomApp === 'Omni-Transcripteur') {
        const texteCarte = decoderEntitesTexte(corps);
        assert.doesNotMatch(
          texteCarte,
          /\b(?:vous|vos|votre|Transformez|enregistrez|importez|choisissez|retrouvez)\b/i,
          `${nomApp} ne doit plus contenir de vouvoiement`
        );
        for (const attendu of ['Transforme la voix', 'enregistre au micro', 'importe un fichier audio', 'historique', 'JSON']) {
          assert.ok(texteCarte.includes(attendu), `Omni-Transcripteur doit mentionner "${attendu}"`);
        }
      }
      nbCartesEnExamenPlay += 1;
    } else if (appsEnPreparationPlay.has(nomApp)) {
      assert.equal(badgesCarte.length, 0, `${nomApp} ne doit plus afficher de badge "En cours de conversion"`);
      assert.equal(badgesExamenCarte.length, 0, `${nomApp} ne doit pas afficher de badge "En cours d'examen"`);
      assert.equal(badgesPlayCarte.length, 0, `${nomApp} ne doit plus afficher "Bientôt disponible sur Google Play"`);
      assert.equal(badgesPlayPrepCarte.length, 1, `${nomApp} doit afficher exactement un badge "${appsEnPreparationPlay.get(nomApp)}"`);
      assert.equal(liensCarte.length, 0, `${nomApp} ne doit pas contenir de lien direct vers le dépôt privé`);
      if (nomApp === 'Omni-Romancier') {
        const texteCarte = decoderEntitesTexte(corps);
        assert.ok(texteCarte.includes('Écris et structure tes romans'), 'Omni-Romancier doit utiliser le tutoiement attendu');
        assert.doesNotMatch(texteCarte, /\b(?:Écrivez|vos romans|Organisez|exportez)\b/i, 'Omni-Romancier ne doit plus contenir de vouvoiement');
        assert.doesNotMatch(texteCarte, /2[,.]99|achat unique|payant/i, 'Omni-Romancier ne doit contenir aucune mention tarifaire');
        for (const tagAttendu of ['v1 gratuite', '100 % hors ligne', 'Export PDF livre & JSON']) {
          assert.ok(texteCarte.includes(tagAttendu), `Omni-Romancier doit afficher le badge "${tagAttendu}"`);
        }
      }
      nbCartesEnPreparationPlay += 1;
    } else if (appsEnConversionAvecPwa.has(nomApp)) {
      const attendBientotPlay = appsEnConversionAvecPwaEtBientotPlay.has(nomApp);
      assert.equal(badgesCarte.length, 1, `${nomApp} doit afficher exactement un badge "En cours de conversion"`);
      assert.equal(badgesExamenCarte.length, 0, `${nomApp} ne doit pas afficher de badge "En cours d'examen"`);
      assert.equal(
        badgesPlayCarte.length,
        attendBientotPlay ? 1 : 0,
        attendBientotPlay
          ? `${nomApp} doit afficher exactement un badge "Bientôt disponible sur Google Play"`
          : `${nomApp} ne doit pas afficher la mention "Bientôt disponible sur Google Play"`
      );
      assert.equal(liensCarte.length, 1, `${nomApp} doit conserver son lien PWA public`);
      const lien = extraireBalises(corps, 'a')[0];
      assert.equal(
        extraireAttr(lien.attrs, 'href'),
        appsEnConversionAvecPwa.get(nomApp),
        `${nomApp} doit pointer vers son lien PWA public`
      );
      assert.equal(
        extraireAttr(lien.attrs, 'target').toLowerCase(),
        '_blank',
        `${nomApp} doit ouvrir son lien PWA dans un nouvel onglet`
      );
      const tokensRel = extraireAttr(lien.attrs, 'rel').toLowerCase().split(/\s+/).filter(Boolean);
      assert.ok(
        tokensRel.includes('noopener') && tokensRel.includes('noreferrer'),
        `${nomApp} doit avoir rel="noopener noreferrer"`
      );
      const tokensClass = extraireAttr(lien.attrs, 'class').split(/\s+/).filter(Boolean);
      assert.ok(
        tokensClass.includes('petit-bouton'),
        `${nomApp} doit utiliser la classe .petit-bouton`
      );
      const libellePwa = attendBientotPlay ? 'Ouvrir la version web (PWA)' : `Ouvrir ${nomApp}`;
      assert.ok(
        corps.includes(`>${libellePwa}<`),
        `${nomApp} doit afficher le libellé "${libellePwa}"`
      );
      if (nomApp === 'Omni-Liseuse') {
        const texteCarte = decoderEntitesTexte(corps);
        assert.doesNotMatch(
          texteCarte,
          /\b(?:Tournez|reprenez|activez|vous|vos|votre)\b/i,
          `${nomApp} ne doit plus contenir de vouvoiement`
        );
        for (const attendu of ['Tourne les pages', 'reprends', 'JSON']) {
          assert.ok(texteCarte.includes(attendu), `Omni-Liseuse doit mentionner "${attendu}"`);
        }
      } else if (nomApp === 'Omni-Schéma') {
        const texteCarte = decoderEntitesTexte(corps);
        assert.doesNotMatch(
          texteCarte,
          /\b(?:Construisez|Dévoilez|exportez|vous|vos|votre)\b/i,
          `${nomApp} ne doit plus contenir de vouvoiement`
        );
        for (const attendu of ['Construis des schémas', 'Dévoile-les', 'JSON']) {
          assert.ok(texteCarte.includes(attendu), `Omni-Schéma doit mentionner "${attendu}"`);
        }
      } else if (nomApp === 'Refuge') {
        const texteCarte = decoderEntitesTexte(corps);
        assert.doesNotMatch(
          texteCarte,
          /\b(?:vous|vos|votre)\b/i,
          `${nomApp} ne doit plus contenir de vouvoiement`
        );
        for (const attendu of ['Refuge sensoriel', 'SMS pré-rédigé', 'JSON']) {
          assert.ok(texteCarte.includes(attendu), `Refuge doit mentionner "${attendu}"`);
        }
      } else if (nomApp === 'Soutien-IMC') {
        const texteCarte = decoderEntitesTexte(corps);
        assert.doesNotMatch(
          texteCarte,
          /\b(?:vous|vos|votre)\b/i,
          `${nomApp} ne doit plus contenir de vouvoiement`
        );
        for (const attendu of ['100 % local sur ton appareil', 'Ne remplace pas un appel aux secours']) {
          assert.ok(texteCarte.includes(attendu), `Soutien-IMC doit mentionner "${attendu}"`);
        }
      }
      nbCartesEnConversionAvecPwa += 1;
    } else if (appsPublieesPlay.has(nomApp)) {
      const aPwaPublique = appsPublieesPlayAvecPwa.has(nomApp);
      assert.equal(badgesCarte.length, 0, `${nomApp} ne doit plus afficher de badge "En cours de conversion"`);
      assert.equal(badgesExamenCarte.length, 0, `${nomApp} ne doit pas afficher de badge "En cours d'examen"`);
      assert.equal(badgesPlayCarte.length, 0, `${nomApp} ne doit plus afficher la mention "Bientôt disponible sur Google Play"`);
      assert.equal(
        liensCarte.length,
        aPwaPublique ? 2 : 1,
        aPwaPublique
          ? `${nomApp} doit afficher exactement un lien Google Play Store et un lien PWA public`
          : `${nomApp} doit afficher exactement un lien Google Play Store`
      );
      const liensParsed = extraireBalises(corps, 'a');
      const lien = liensParsed.find((l) => extraireAttr(l.attrs, 'href') === appsPublieesPlay.get(nomApp));
      assert.ok(lien, `${nomApp} doit pointer vers sa fiche Google Play Store officielle`);
      assert.equal(
        extraireAttr(lien.attrs, 'target').toLowerCase(),
        '_blank',
        `${nomApp} doit ouvrir la fiche Google Play dans un nouvel onglet`
      );
      const tokensRel = extraireAttr(lien.attrs, 'rel').toLowerCase().split(/\s+/).filter(Boolean);
      assert.ok(
        tokensRel.includes('noopener') && tokensRel.includes('noreferrer'),
        `${nomApp} doit avoir rel="noopener noreferrer"`
      );
      const tokensClass = extraireAttr(lien.attrs, 'class').split(/\s+/).filter(Boolean);
      assert.ok(
        tokensClass.includes('petit-bouton') && tokensClass.includes('bouton-play'),
        `${nomApp} doit utiliser les classes .petit-bouton.bouton-play`
      );
      assert.ok(
        corps.includes('Télécharger sur Google Play'),
        `${nomApp} doit afficher le libellé "Télécharger sur Google Play"`
      );
      if (aPwaPublique) {
        const lienPwa = liensParsed.find((l) => extraireAttr(l.attrs, 'href') === appsPublieesPlayAvecPwa.get(nomApp));
        assert.ok(lienPwa, `${nomApp} doit conserver son lien PWA public (${appsPublieesPlayAvecPwa.get(nomApp)})`);
        assert.equal(extraireAttr(lienPwa.attrs, 'target').toLowerCase(), '_blank', `${nomApp} PWA doit s'ouvrir dans un nouvel onglet`);
        const relPwa = extraireAttr(lienPwa.attrs, 'rel').toLowerCase().split(/\s+/).filter(Boolean);
        assert.ok(relPwa.includes('noopener') && relPwa.includes('noreferrer'), `${nomApp} PWA doit avoir rel="noopener noreferrer"`);
        const classPwa = extraireAttr(lienPwa.attrs, 'class').split(/\s+/).filter(Boolean);
        assert.ok(classPwa.includes('petit-bouton'), `${nomApp} PWA doit utiliser la classe .petit-bouton`);
        assert.ok(corps.includes('>Ouvrir la version web (PWA)<'), `${nomApp} doit afficher le libellé "Ouvrir la version web (PWA)"`);
      }
      if (nomApp === 'Omni-Vidéo' || nomApp === 'Omni-Photo' || nomApp === 'Omni-Prompteur') {
        const texteCarte = decoderEntitesTexte(corps);
        assert.doesNotMatch(
          texteCarte,
          /\b(?:vous|vos|votre|Importez|découpez|assemblez|ajoutez|exportez|Créez|recadrez|appliquez|retouchez|masquez|Retirez|floutez)\b/i,
          `${nomApp} ne doit plus contenir de vouvoiement`
        );
        if (nomApp === 'Omni-Vidéo') {
          for (const attendu of ['découpe et assemble tes clips', 'timeline', 'MP4 720p/1080p', 'JSON']) {
            assert.ok(texteCarte.includes(attendu), `Omni-Vidéo doit mentionner "${attendu}"`);
          }
        } else if (nomApp === 'Omni-Photo') {
          for (const attendu of ['Crée tes montages', 'collages', 'masque', 'IA locale', 'PNG, JPG, PDF', 'JSON']) {
            assert.ok(texteCarte.includes(attendu), `Omni-Photo doit mentionner "${attendu}"`);
          }
        } else if (nomApp === 'Omni-Prompteur') {
          for (const attendu of ['fais défiler ton texte', 'Importe tes scripts', 'Vidéaste', 'Podcast', '.md', 'JSON']) {
            assert.ok(texteCarte.includes(attendu), `Omni-Prompteur doit mentionner "${attendu}"`);
          }
        }
      } else if (nomApp === 'Omni-Tableur') {
        const texteCarte = decoderEntitesTexte(corps);
        assert.doesNotMatch(
          texteCarte,
          /\b(?:Créez|vous|vos|votre)\b/i,
          `${nomApp} ne doit plus contenir de vouvoiement`
        );
        for (const attendu of ['Crée tes classeurs', 'multi-feuilles', 'formules en français', 'PDF ou CSV', 'JSON']) {
          assert.ok(texteCarte.includes(attendu), `Omni-Tableur doit mentionner "${attendu}"`);
        }
      } else if (nomApp === 'Cap') {
        const texteCarte = decoderEntitesTexte(corps);
        assert.doesNotMatch(
          texteCarte,
          /\b(?:vous|vos|votre)\b/i,
          `${nomApp} ne doit plus contenir de vouvoiement`
        );
        for (const attendu of ["t'organiser", 'routines pas à pas', 'JSON']) {
          assert.ok(texteCarte.includes(attendu), `Cap doit mentionner "${attendu}"`);
        }
      } else if (nomApp === 'Omni-Budget') {
        const texteCarte = decoderEntitesTexte(corps);
        assert.doesNotMatch(
          texteCarte,
          /\b(?:suivez|vous|vos|votre)\b/i,
          `${nomApp} ne doit plus contenir de vouvoiement`
        );
        for (const attendu of ['suis tes dépenses', 'AES-256', 'JSON']) {
          assert.ok(texteCarte.includes(attendu), `Omni-Budget doit mentionner "${attendu}"`);
        }
      } else if (nomApp === 'Omni-Courses') {
        const texteCarte = decoderEntitesTexte(corps);
        assert.doesNotMatch(
          texteCarte,
          /\b(?:vous|vos|votre)\b/i,
          `${nomApp} ne doit plus contenir de vouvoiement`
        );
        for (const attendu of ['remplir ta liste', 'budget maximum', 'JSON']) {
          assert.ok(texteCarte.includes(attendu), `Omni-Courses doit mentionner "${attendu}"`);
        }
      } else if (nomApp === 'Omni-Cooking') {
        const texteCarte = decoderEntitesTexte(corps);
        assert.doesNotMatch(
          texteCarte,
          /\b(?:Envoyez|exportez|passez|vous|vos|votre)\b/i,
          `${nomApp} ne doit plus contenir de vouvoiement`
        );
        for (const attendu of ['Envoie les ingrédients', 'ta liste de courses', 'exporte en PDF', 'JSON']) {
          assert.ok(texteCarte.includes(attendu), `Omni-Cooking doit mentionner "${attendu}"`);
        }
      }
      nbCartesPubliquesPlay += 1;
    } else {
      assert.equal(badgesCarte.length, 0, `${nomApp} ne doit pas afficher de badge de conversion`);
      assert.equal(badgesExamenCarte.length, 0, `${nomApp} ne doit pas afficher de badge "En cours d'examen"`);
      assert.equal(badgesPlayCarte.length, 0, `${nomApp} ne doit pas afficher de badge Google Play`);
      const estPerso = /\bapp-perso\b/i.test(attrs);
      if (estPerso) {
        assert.equal(liensCarte.length, 0, `${nomApp} (outil personnel) ne doit contenir aucun lien`);
        nbCartesPersoSansLien += 1;
      } else {
        assert.ok(
          /href=["']https:\/\/ferrusdantioch\.github\.io\/[^"']+["']/i.test(corps),
          `${nomApp} doit conserver son lien GitHub Pages public`
        );
        nbCartesPubliquesAvecLien += 1;
      }
    }
  }

  assert.equal(nbCartesPubliquesPlay, 14, '14 cartes publiées sur Google Play attendues');
  assert.equal(nbCartesEnExamenPlay, 2, '2 cartes en cours d\'examen Google Play attendues');
  assert.equal(nbCartesEnPreparationPlay, 1, '1 carte en préparation Play Store (v1 gratuite) attendue');
  assert.equal(nbCartesEnConversionAvecPwa, 4, '4 cartes en conversion avec lien PWA public maintenu attendues');
  assert.equal(nbCartesPubliquesAvecLien, 5, '5 autres cartes publiques doivent conserver leur lien GitHub Pages');
  assert.equal(nbCartesPersoSansLien, 3, '3 cartes d\'outils personnels sans lien attendues');

  for (const urlPrivee of [
    'https://ferrusdantioch.github.io/omni-calculateur/',
    'https://ferrusdantioch.github.io/omni-oracle/',
    'https://ferrusdantioch.github.io/omni-romancier/',
    'https://ferrusdantioch.github.io/omni-agenda/',
    'https://ferrusdantioch.github.io/omni-animalia/',
    'https://ferrusdantioch.github.io/omni-grimoire/',
    'https://ferrusdantioch.github.io/omni-medikit/',
    'https://ferrusdantioch.github.io/omni-calories/',
    'https://ferrusdantioch.github.io/omni-notes/',
    'https://ferrusdantioch.github.io/omni-video/',
    'https://ferrusdantioch.github.io/omni-photo/',
    'https://ferrusdantioch.github.io/omni-prompteur/',
    'https://ferrusdantioch.github.io/omni-time/',
    'https://ferrusdantioch.github.io/omni-transcripteur/',
    'https://ferrusdantioch.github.io/omni-pdf/',
    'https://ferrusdantioch.github.io/omni-musique/',
    'https://ferrusdantioch.github.io/omni-tableur/',
    'https://ferrusdantioch.github.io/omni-budget/',
    'https://ferrusdantioch.github.io/omni-courses/',
    'https://ferrusdantioch.github.io/omni-cooking/',
  ]) {
    assert.ok(
      !htmlSansCommentaires.toLowerCase().includes(urlPrivee),
      `aucun lien direct vers le dépôt privé ne doit subsister : ${urlPrivee}`
    );
  }

  for (const ancienLibelle of [
    'Ouvrir Omni-Calculateur',
    'Ouvrir Omni-Oracle',
    'Guide d\'utilisation',
    'Livret à imprimer',
    'Ouvrir Omni-Romancier',
    'Découvrir Omni-Romancier',
    'Ouvrir Omni-Agenda',
    'Ouvrir Omni-Animalia',
    'Ouvrir Omni-Grimoire',
    'Ouvrir Omni-MediKit',
    'Ouvrir Omni-Calories',
    'Ouvrir Omni-Notes',
    'Ouvrir Omni-Vidéo',
    'Ouvrir Omni-Photo',
    'Ouvrir Omni-Prompteur',
    'Ouvrir Omni-Time',
    'Ouvrir Omni-Transcripteur',
    'Ouvrir Omni-PDF',
    'Ouvrir Omni-Musique',
    'Ouvrir Omni-Tableur',
    'Ouvrir Cap',
    'Ouvrir Omni-Budget',
    'Ouvrir Omni-Courses',
    'Ouvrir Omni-Cooking',
    'Ouvrir Ma fiche',
    'Ma fiche',
    'Ma Fiche',
    'Ouvrir Refuge',
    'Ouvrir Soutien-IMC',
  ]) {
    assert.ok(
      !htmlSansCommentaires.includes(`>${ancienLibelle}<`) && !htmlSansCommentaires.includes(ancienLibelle),
      `l'ancien libellé de bouton "${ancienLibelle}" ne doit plus subsister`
    );
  }

  const sectionRomans = htmlSansCommentaires.match(/<section\b[^>]*\bid=["']romans["'][^>]*>([\s\S]*?)<\/section>/i);
  assert.ok(sectionRomans, 'section #romans introuvable');
  const badgesPlayRomans = [
    ...sectionRomans[1].matchAll(/<span\b[^>]*\bclass=["'][^"']*\bbadge-play\b[^"']*["'][^>]*>\s*v1 gratuite · Préparation Play Store\s*<\/span>/gi),
  ];
  assert.equal(badgesPlayRomans.length, 1, 'la section #romans doit afficher exactement un badge "v1 gratuite · Préparation Play Store"');
  assert.ok(sectionRomans[1].includes('Rejoindre le Discord'), 'le bouton Discord de #romans doit être conservé');

  assert.ok(htmlSansCommentaires.includes('Voir les 30 applications'));
  assert.ok(htmlSansCommentaires.includes('<b>30</b><small>applications gratuites</small>'));
  assert.match(cssSansCommentaires, /\.badge-conversion\{[^}]*\}/, 'style .badge-conversion requis dans style.css');
  assert.match(cssSansCommentaires, /\.badge-play\{[^}]*\}/, 'style .badge-play requis dans style.css');
  assert.match(cssSansCommentaires, /\.petit-bouton\.bouton-play\{[^}]*\}/, 'style .petit-bouton.bouton-play requis dans style.css');
  assert.match(cssSansCommentaires, /\.play-ico\{[^}]*\}/, 'style .play-ico requis dans style.css');
});
