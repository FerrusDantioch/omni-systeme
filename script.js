// Script du site de l'Omni-système (chargé par index.html) : dé de démonstration, copie de l'adresse et suivi de section.
(() => {
  "use strict";

  let mode = "normal";
  const de = document.getElementById("de");
  const valeur = document.getElementById("valeur");
  const resultat = document.getElementById("resultat");
  const lancer = document.getElementById("lancer");
  const historiqueEl = document.getElementById("historique-des");
  const boutonsMode = document.querySelectorAll(".modes button");
  const derniersJets = [];

  if (boutonsMode.length > 0) {
    boutonsMode.forEach((bouton) => {
      bouton.addEventListener("click", () => {
        if (bouton.dataset.mode) {
          mode = bouton.dataset.mode;
        }
        boutonsMode.forEach((autre) => {
          autre.setAttribute("aria-pressed", autre === bouton ? "true" : "false");
        });
      });
    });
  }

  function d20() {
    const tirage = new Uint32Array(1);
    const LIMITE = 4294967280; // 2^32 - (2^32 % 20) pour une distribution uniforme sans biais modulo
    let n = 0;
    do {
      crypto.getRandomValues(tirage);
      n = tirage[0];
    } while (n >= LIMITE);
    return (n % 20) + 1;
  }

  function lancerDe() {
    if (!de || !valeur || !resultat) return;

    const a = d20();
    const b = d20();
    let garde = a;
    let detail = "";

    if (mode === "avantage") {
      garde = Math.max(a, b);
      detail = "Deux dés : " + a + " et " + b + ". On garde le meilleur. ";
    } else if (mode === "desavantage") {
      garde = Math.min(a, b);
      detail = "Deux dés : " + a + " et " + b + ". On garde le pire. ";
    }

    de.classList.remove("roule", "crit-reussite", "crit-echec");
    void de.offsetWidth;
    de.classList.add("roule");
    valeur.textContent = String(garde);

    const noeuds = [];
    if (detail) {
      noeuds.push(document.createTextNode(detail));
    }

    const strong = document.createElement("strong");
    if (garde === 20) {
      de.classList.add("crit-reussite");
      strong.textContent = "20 naturel : succès critique !";
      noeuds.push(strong);
    } else if (garde === 1) {
      de.classList.add("crit-echec");
      strong.textContent = "1 naturel : échec critique.";
      noeuds.push(strong);
    } else {
      strong.textContent = String(garde);
      noeuds.push(
        document.createTextNode("Résultat : "),
        strong,
        document.createTextNode(", à ajuster avec vos bonus et malus.")
      );
    }

    resultat.replaceChildren(...noeuds);

    derniersJets.unshift(garde);
    if (derniersJets.length > 5) {
      derniersJets.pop();
    }
    if (historiqueEl && derniersJets.length >= 2) {
      historiqueEl.hidden = false;
      historiqueEl.textContent = "Derniers lancers : " + derniersJets.join(" · ");
    }
  }

  if (de && valeur && resultat) {
    de.addEventListener("click", lancerDe);
    if (lancer) {
      lancer.addEventListener("click", lancerDe);
    }
  }

  const copier = document.getElementById("copier");
  const emailEl = document.getElementById("email");
  const statut = document.getElementById("copie-statut");
  let copieTimer = null;

  function afficherStatut(message) {
    if (!statut) return;
    statut.textContent = message;
    if (copieTimer !== null) {
      clearTimeout(copieTimer);
    }
    copieTimer = setTimeout(() => {
      statut.textContent = "";
      copieTimer = null;
    }, 4000);
  }

  if (copier && emailEl && statut) {
    copier.addEventListener("click", () => {
      const texte = (emailEl.textContent || "").trim();

      function selectionner() {
        try {
          const selection = window.getSelection();
          if (!selection) {
            afficherStatut("Impossible de sélectionner l'adresse automatiquement.");
            return;
          }
          const range = document.createRange();
          range.selectNodeContents(emailEl);
          selection.removeAllRanges();
          selection.addRange(range);
          afficherStatut("Adresse sélectionnée, copiez-la avec votre appareil.");
        } catch {
          afficherStatut("Copiez l'adresse manuellement : " + texte);
        }
      }

      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        try {
          navigator.clipboard.writeText(texte).then(
            () => afficherStatut("Adresse copiée."),
            selectionner
          );
        } catch {
          selectionner();
        }
      } else {
        selectionner();
      }
    });
  }

  const liensNav = document.querySelectorAll('.nav a[href^="#"]');
  const sectionsNav = Array.from(liensNav)
    .map((lien) => {
      const selecteur = lien.getAttribute("href");
      const cible = selecteur ? document.querySelector(selecteur) : null;
      return cible ? { lien, cible } : null;
    })
    .filter(Boolean);
  let rafraichirSectionActive = null;

  if ("IntersectionObserver" in window && sectionsNav.length > 0) {
    const visibles = new Set();

    function setActif(cible) {
      for (const item of sectionsNav) {
        if (item.cible === cible) {
          item.lien.setAttribute("aria-current", "location");
        } else {
          item.lien.removeAttribute("aria-current");
        }
      }
    }

    function majSectionActive() {
      if (
        window.scrollY < 100 ||
        (visibles.size === 0 &&
          sectionsNav[0].cible.getBoundingClientRect().top > window.innerHeight * 0.35)
      ) {
        setActif(null);
        return;
      }
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
        setActif(sectionsNav[sectionsNav.length - 1].cible);
        return;
      }
      const active = sectionsNav.find((item) => visibles.has(item.cible));
      if (active) {
        setActif(active.cible);
      }
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            visibles.add(entry.target);
          } else {
            visibles.delete(entry.target);
          }
        }
        majSectionActive();
      },
      { rootMargin: "-25% 0px -65% 0px", threshold: 0 }
    );

    for (const item of sectionsNav) {
      observer.observe(item.cible);
    }

    rafraichirSectionActive = majSectionActive;
    majSectionActive();
    window.addEventListener("scroll", majSectionActive, { passive: true });
  }

  function normaliserTexte(chaine) {
    return (chaine || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/œ/g, "oe")
      .replace(/æ/g, "ae")
      .replace(/[-'’]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  const sectionApps = document.getElementById("applications");
  const outilsApps = document.getElementById("apps-outils");
  const champRecherche = document.getElementById("recherche-apps");
  const boutonEffacer = document.getElementById("effacer-recherche");
  const boutonsFiltre = document.querySelectorAll(".filtre-bouton");
  const statutApps = document.getElementById("apps-statut");
  const videApps = document.getElementById("apps-vide");
  const boutonReinit = document.getElementById("reinitialiser-apps");

  if (sectionApps && outilsApps) {
    const cartesApps = Array.from(
      sectionApps.querySelectorAll("article.vedette, article.app")
    ).map((el) => {
      const groupe = el.closest(".groupe");
      const categorie = el.dataset.categorie || (groupe && groupe.dataset.categorie) || "";
      const titreEl = el.querySelector("h3, h4");
      const etiquetteEl = el.querySelector(".etiquette");
      const groupeTitreEl = groupe ? groupe.querySelector(".groupe-titre h3") : null;
      const pilules = Array.from(el.querySelectorAll(".fonctions li")).map(
        (li) => li.textContent || ""
      );
      const paragraphes = Array.from(el.querySelectorAll("p:not(.etiquette)")).map(
        (p) => p.textContent || ""
      );
      const texteBrut = [
        titreEl ? titreEl.textContent : "",
        etiquetteEl ? etiquetteEl.textContent : "",
        groupeTitreEl ? groupeTitreEl.textContent : "",
        ...pilules,
        ...paragraphes
      ].join(" ");
      return {
        el,
        categorie,
        index: normaliserTexte(texteBrut)
      };
    });

    const groupesApps = Array.from(sectionApps.querySelectorAll(".groupe")).map((el) => ({
      el,
      cartes: Array.from(el.querySelectorAll("article.app"))
    }));

    if (cartesApps.length > 0) {
      outilsApps.hidden = false;
      let categorieActive = "toutes";

      function majBoutonsCategorie() {
        boutonsFiltre.forEach((bouton) => {
          const actif = (bouton.dataset.categorie || "toutes") === categorieActive;
          bouton.setAttribute("aria-pressed", actif ? "true" : "false");
        });
      }

      function appliquerFiltres() {
        const requete = normaliserTexte(champRecherche ? champRecherche.value : "");
        const termes = requete ? requete.split(" ") : [];
        let nbVisibles = 0;

        for (const carte of cartesApps) {
          const okCategorie = categorieActive === "toutes" || carte.categorie === categorieActive;
          const okTexte = termes.length === 0 || termes.every((t) => carte.index.includes(t));
          const visible = okCategorie && okTexte;
          carte.el.hidden = !visible;
          if (visible) {
            nbVisibles += 1;
          }
        }

        for (const groupe of groupesApps) {
          const aUneVisible = groupe.cartes.some((carteEl) => !carteEl.hidden);
          groupe.el.hidden = !aUneVisible;
        }

        if (boutonEffacer && champRecherche) {
          boutonEffacer.hidden = champRecherche.value.length === 0;
        }

        if (videApps) {
          videApps.hidden = nbVisibles > 0;
        }

        if (statutApps) {
          if (nbVisibles === 0) {
            statutApps.textContent = "0 application trouvée";
          } else if (nbVisibles === 1) {
            statutApps.textContent = "1 application affichée";
          } else {
            statutApps.textContent = nbVisibles + " applications affichées";
          }
        }

        if (rafraichirSectionActive) {
          rafraichirSectionActive();
        }
      }

      if (champRecherche) {
        champRecherche.addEventListener("input", appliquerFiltres);
        champRecherche.addEventListener("keydown", (event) => {
          if (event.key === "Escape" && champRecherche.value.length > 0) {
            event.preventDefault();
            champRecherche.value = "";
            appliquerFiltres();
          }
        });
      }

      if (boutonsFiltre.length > 0) {
        boutonsFiltre.forEach((bouton) => {
          bouton.addEventListener("click", () => {
            categorieActive = bouton.dataset.categorie || "toutes";
            majBoutonsCategorie();
            appliquerFiltres();
          });
        });
      }

      if (boutonEffacer && champRecherche) {
        boutonEffacer.addEventListener("click", () => {
          champRecherche.value = "";
          appliquerFiltres();
          champRecherche.focus();
        });
      }

      if (boutonReinit) {
        boutonReinit.addEventListener("click", () => {
          if (champRecherche) {
            champRecherche.value = "";
          }
          categorieActive = "toutes";
          majBoutonsCategorie();
          appliquerFiltres();
          if (champRecherche) {
            champRecherche.focus();
          }
        });
      }

      majBoutonsCategorie();
      appliquerFiltres();
    }
  }

  const lightbox = document.getElementById("lightbox");
  const lightboxCadre = lightbox ? lightbox.querySelector(".lightbox-cadre") : null;
  const lightboxImg = document.getElementById("lightbox-img");
  const lightboxLegende = document.getElementById("lightbox-legende");
  const lightboxFermer = document.getElementById("lightbox-fermer");
  const boutonsCapture = document.querySelectorAll(".capture-btn");
  let dernierDeclencheur = null;

  function majOrientationLightbox(largeur, hauteur) {
    if (!lightboxCadre) return;
    lightboxCadre.classList.toggle("portrait", hauteur > largeur && hauteur > 0);
  }

  function ouvrirLightbox(bouton) {
    if (!lightbox || !lightboxImg || !lightboxLegende || !lightboxFermer) return;
    const img = bouton.querySelector("img");
    if (!img) return;
    const src = img.getAttribute("src");
    if (!src) return;
    const alt = img.getAttribute("alt") || "";
    const figure = bouton.closest(".capture");
    const legende = figure ? figure.querySelector("figcaption") : null;
    const w = img.naturalWidth || Number(img.getAttribute("width")) || 0;
    const h = img.naturalHeight || Number(img.getAttribute("height")) || 0;

    majOrientationLightbox(w, h);
    lightboxImg.setAttribute("src", src);
    lightboxImg.setAttribute("alt", alt);
    lightboxLegende.textContent =
      legende && legende.textContent ? legende.textContent.trim() : alt;

    dernierDeclencheur = bouton;
    document.body.classList.add("lightbox-ouverte");
    lightbox.hidden = false;
    lightboxFermer.focus();
  }

  function fermerLightbox() {
    if (!lightbox || lightbox.hidden) return;
    lightbox.hidden = true;
    document.body.classList.remove("lightbox-ouverte");
    if (lightboxCadre) {
      lightboxCadre.classList.remove("portrait");
    }
    if (lightboxImg) {
      lightboxImg.removeAttribute("src");
      lightboxImg.setAttribute("alt", "");
    }
    if (lightboxLegende) {
      lightboxLegende.textContent = "";
    }
    if (dernierDeclencheur && typeof dernierDeclencheur.focus === "function") {
      dernierDeclencheur.focus();
    }
    dernierDeclencheur = null;
  }

  if (lightbox && lightboxImg && lightboxLegende && lightboxFermer && boutonsCapture.length > 0) {
    lightboxImg.addEventListener("load", () => {
      if (!lightbox.hidden && lightboxImg.naturalWidth && lightboxImg.naturalHeight) {
        majOrientationLightbox(lightboxImg.naturalWidth, lightboxImg.naturalHeight);
      }
    });
    boutonsCapture.forEach((bouton) => {
      bouton.addEventListener("click", () => ouvrirLightbox(bouton));
    });
    lightboxFermer.addEventListener("click", fermerLightbox);
    lightbox.addEventListener("click", (event) => {
      if (event.target === lightbox) {
        fermerLightbox();
      }
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !lightbox.hidden) {
        event.preventDefault();
        fermerLightbox();
      }
    });
  }
})();
