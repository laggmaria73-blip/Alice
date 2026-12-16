/* =========================================================
   ALICE WELLNESS — Application Vanilla JS
   Navigation, profil, suivis, recettes, sport et détente.
   Les données restent dans le localStorage du navigateur.
   ========================================================= */

(() => {
  "use strict";
   function updateView(el, text, iconName, suffix) {
    if (!el) return;
    el.replaceChildren();
    if (text) el.append(text);
    if (iconName) {
      const span = document.createElement("span");
      span.style.display = "contents";
      const ns = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(ns, "svg");
      svg.setAttribute("class", "icon");
      svg.setAttribute("aria-hidden", "true");
      const use = document.createElementNS(ns, "use");
      use.setAttribute("href", "#icon-" + iconName);
      svg.append(use);
      span.append(svg);
      el.append(span);
    }
    if (suffix) {
      const small = document.createElement("small");
      small.textContent = suffix;
      el.append(small);
    }
   }
    if (!el) return;
    const doc = new DOMParser().parseFromString(htmlString, "text/html");
    el.replaceChildren(...doc.body.childNodes);
   }
  // ---------------------------------------------------------
  // Utilitaires et stockage local
  // ---------------------------------------------------------
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const STORAGE_PREFIX = "aliceWellness.v1.";
  const WATER_GOAL = 2000;
  const DAILY_SPORT_GOAL = 30;
  const VIEW_HASHES = {
    accueil: "accueil",
    "tableau-de-bord": "dashboard",
    dashboard: "dashboard",
    recettes: "recettes",
    sport: "sport",
    detente: "detente"
  };
  const VALID_VIEWS = ["accueil", "dashboard", "recettes", "sport", "detente"];
  const VIEW_TITLES = {
    accueil: "Votre équilibre, au quotidien",
    dashboard: "Tableau de bord",
    recettes: "Recettes saines",
    sport: "Espace Sport",
    detente: "Détente & Sommeil"
  };
  let storageWarningShown = false;

  function readStorage(key, fallback) {
    try {
      const value = localStorage.getItem(STORAGE_PREFIX + key);
      return value === null ? fallback : JSON.parse(value);
    } catch (error) {
      if (!storageWarningShown) {
        storageWarningShown = true;
        console.warn("Stockage local indisponible : les données ne seront pas conservées.", error);
      }
      return fallback;
    }
  }

  function writeStorage(key, value) {
    try {
      localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
      return true;
    } catch (error) {
      if (!storageWarningShown) {
        storageWarningShown = true;
        showToast("Le stockage local est indisponible. Vos données resteront visibles pendant cette session.", "error");
      }
      return false;
    }
  }

  function localDateKey(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function dateFromKey(key) {
    return new Date(`${key}T12:00:00`);
  }

  function formatDate(key, options = { day: "numeric", month: "short", year: "numeric" }) {
    const date = dateFromKey(key);
    if (Number.isNaN(date.getTime())) return key;
    return new Intl.DateTimeFormat("fr-FR", options).format(date);
  }

  function formatNumber(value, digits = 0) {
    return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: digits }).format(value);
  }

  function uid() {
    return window.crypto && typeof window.crypto.randomUUID === "function"
      ? window.crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function normalizeText(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function iconMarkup(name) {
    return `<svg class="icon" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
  }

  function setButtonContent(button, iconName, text) {
    button.replaceChildren();
    const wrapper = document.createElement("span");
    wrapper.style.display = "contents";
    updateView(wrapper, "", iconName);
    const label = document.createElement("span");
    label.textContent = text;
    button.append(...wrapper.childNodes, label);
  }

  // Données restaurées avec des valeurs de repli sûres.
  const savedProfile = readStorage("profile", null);
  const savedWater = readStorage("water", null);
  const savedSessions = readStorage("sessions", []);
  const savedBmi = readStorage("bmiHistory", []);
  const state = {
    profile: savedProfile && typeof savedProfile.firstName === "string" ? savedProfile : null,
    water: savedWater && Number.isFinite(Number(savedWater.total))
      ? { date: savedWater.date || localDateKey(), total: Math.max(0, Number(savedWater.total)) }
      : { date: localDateKey(), total: 0 },
    sessions: Array.isArray(savedSessions)
      ? savedSessions.filter((session) => session && typeof session.id === "string" && typeof session.activity === "string")
      : [],
    bmiHistory: Array.isArray(savedBmi)
      ? savedBmi.filter((measurement) => measurement && Number.isFinite(Number(measurement.bmi)))
      : [],
    recipeCategory: "toutes",
    recipeQuery: "",
    exerciseCategory: "toutes",
    currentView: "accueil"
  };

  // ---------------------------------------------------------
  // Notifications et fenêtres modales
  // ---------------------------------------------------------
  const toast = $("#toast");
  const toastAction = $("#toastAction");
  let toastTimer = null;
  let toastCallback = null;

  function hideToast() {
    clearTimeout(toastTimer);
    toast.hidden = true;
    toastCallback = null;
  }

  function showToast(message, type = "success", actionLabel = "", callback = null) {
    clearTimeout(toastTimer);
    $("#toastMessage").textContent = message;
    toast.style.background = type === "error" ? "#824F45" : "#344A41";
    toastCallback = callback;
    toastAction.hidden = !actionLabel;
    toastAction.textContent = actionLabel || "Annuler";
    toast.hidden = false;
    toastTimer = setTimeout(hideToast, callback ? 6500 : 4000);
  }

  $("#toastClose").addEventListener("click", hideToast);
  toastAction.addEventListener("click", () => {
    const callback = toastCallback;
    hideToast();
    if (callback) callback();
  });

  function openDialog(dialog) {
    if (!dialog.open) dialog.showModal();
    document.body.classList.add("modal-open");
  }

  function closeDialog(dialog) {
    if (dialog.open) dialog.close();
  }

  function syncModalState() {
    document.body.classList.toggle("modal-open", $$("dialog[open]").length > 0);
  }

  $$("dialog").forEach((dialog) => {
    dialog.addEventListener("close", syncModalState);
    dialog.addEventListener("click", (event) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const outside = event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
      if (outside) dialog.close();
    });
  });

  $$("[data-close-dialog]").forEach((button) => {
    button.addEventListener("click", () => closeDialog(document.getElementById(button.dataset.closeDialog)));
  });

  // ---------------------------------------------------------
  // Navigation fluide entre les espaces
  // ---------------------------------------------------------
  const burgerButton = $("#burgerButton");
  const mobileMenu = $("#mobileMenu");

  function setMobileMenu(open) {
    mobileMenu.hidden = !open;
    burgerButton.setAttribute("aria-expanded", String(open));
    burgerButton.setAttribute("aria-label", open ? "Fermer le menu" : "Ouvrir le menu");
    $("use", burgerButton).setAttribute("href", open ? "#i-close" : "#i-menu");
  }

  function showView(view, options = {}) {
    if (!VALID_VIEWS.includes(view)) view = "accueil";
    state.currentView = view;
    $$("[data-panel]").forEach((panel) => {
      const active = panel.dataset.panel === view;
      panel.hidden = !active;
      panel.classList.toggle("is-active", active);
    });
    $$("[data-view]").forEach((link) => {
      const active = link.dataset.view === view;
      link.classList.toggle("is-active", active);
      if (link.tagName === "A") {
        if (active) link.setAttribute("aria-current", "page");
        else link.removeAttribute("aria-current");
      }
    });
    setMobileMenu(false);
    document.title = `${VIEW_TITLES[view]} — Alice Wellness`;
    if (options.updateHash !== false) {
      const hash = view === "dashboard" ? "tableau-de-bord" : view;
      if (location.hash !== `#${hash}`) history.pushState(null, "", `#${hash}`);
    }
    window.scrollTo({ top: 0, behavior: "instant" });

    if (options.focusId) {
      window.setTimeout(() => {
        const target = document.getElementById(options.focusId);
        if (!target) return;
        target.setAttribute("tabindex", "-1");
        target.scrollIntoView({ behavior: "smooth", block: "center" });
        target.focus({ preventScroll: true });
        if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches && target.animate) {
          target.animate(
            [{ boxShadow: "0 0 0 0 rgba(224,122,95,0)" }, { boxShadow: "0 0 0 5px rgba(224,122,95,.22)" }, { boxShadow: "0 0 0 0 rgba(224,122,95,0)" }],
            { duration: 1500, easing: "ease-out" }
          );
        }
      }, 120);
    }
  }

  document.addEventListener("click", (event) => {
    const viewLink = event.target.closest("[data-view]");
    if (viewLink) {
      event.preventDefault();
      showView(viewLink.dataset.view, { focusId: viewLink.dataset.focus });
      return;
    }
    if (!mobileMenu.hidden && !event.target.closest(".site-header")) setMobileMenu(false);
  });

  burgerButton.addEventListener("click", () => setMobileMenu(mobileMenu.hidden));
  window.addEventListener("popstate", () => showView(VIEW_HASHES[location.hash.slice(1)] || "accueil", { updateHash: false }));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !mobileMenu.hidden) {
      setMobileMenu(false);
      burgerButton.focus();
    }
  });

  // ---------------------------------------------------------
  // Profil utilisateur et compte démo
  // ---------------------------------------------------------
  const profileModal = $("#profileModal");
  const profileForm = $("#profileForm");

  function renderProfile() {
    const profile = state.profile;
    $("#openProfile").hidden = Boolean(profile);
    $("#connectedProfile").hidden = !profile;
    if (profile) {
      $("#headerFirstName").textContent = profile.firstName;
      $("#headerGoal").textContent = profile.goal;
      $("#dashboardFirstName").textContent = profile.firstName;
      $("#dashboardIntro").textContent = `Votre objectif du moment : ${profile.goal}. Avançons avec douceur.`;
      updateView($("#homeProfileButton"), "Modifier mon profil ", "arrow");
      $("#mobileProfileButton").textContent = "Modifier mon profil";
    } else {
      $("#dashboardFirstName").textContent = "bienvenue";
      $("#dashboardIntro").textContent = "Chaque petit geste compte. Voici votre point du jour.";
      updateView($("#homeProfileButton"), "Créer mon profil ", "arrow");
      $("#mobileProfileButton").textContent = "Connexion / Créer mon profil";
    }
    const hour = new Date().getHours();
    $("#dashboardGreeting").textContent = hour < 18 ? "Bonjour" : "Bonsoir";
  }

  function openProfile() {
    const profile = state.profile;
    $("#profileForm").reset();
    $("#profileError").hidden = true;
    $("#profileModalTitle").textContent = profile ? "Votre profil" : "Ravi·e de vous rencontrer";
    updateView($("#profileSubmitButton"), profile ? "Enregistrer les modifications " : "Créer mon profil ", "check");
      ? `Enregistrer les modifications ${iconMarkup("check")}`
      : `Créer mon profil ${iconMarkup("arrow")}`;
    if (profile) {
      $("#profileFirstName").value = profile.firstName;
      $("#profileAge").value = profile.age;
      $("#profileGoal").value = profile.goal;
    }
    openDialog(profileModal);
  }

  function saveProfile(profile, message) {
    state.profile = profile;
    writeStorage("profile", profile);
    renderProfile();
    closeDialog(profileModal);
    showToast(message);
  }

  $("#openProfile").addEventListener("click", openProfile);
  $("#editProfileButton").addEventListener("click", openProfile);
  $("#homeProfileButton").addEventListener("click", openProfile);
  $("#mobileProfileButton").addEventListener("click", () => {
    setMobileMenu(false);
    openProfile();
  });

  $("#demoLoginButton").addEventListener("click", () => {
    saveProfile(
      { firstName: "Alice", age: 30, goal: "Gestion du stress", isDemo: true, updatedAt: new Date().toISOString() },
      "Bienvenue Alice ! Votre espace démo est prêt."
    );
  });

  profileForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const firstName = $("#profileFirstName").value.trim();
    const age = Number($("#profileAge").value);
    const goal = $("#profileGoal").value;
    const error = $("#profileError");
    if (firstName.length < 2 || !Number.isInteger(age) || age < 13 || age > 110 || !goal) {
      error.textContent = "Indiquez un prénom, un âge entre 13 et 110 ans et un objectif bien-être.";
      error.hidden = false;
      return;
    }
    error.hidden = true;
    const editing = Boolean(state.profile);
    saveProfile(
      { firstName, age, goal, isDemo: false, updatedAt: new Date().toISOString() },
      editing ? "Votre profil a été mis à jour." : `Bienvenue ${firstName} ! Votre espace personnel est prêt.`
    );
  });

  $("#logoutButton").addEventListener("click", () => {
    state.profile = null;
    writeStorage("profile", null);
    renderProfile();
    showToast("Vous êtes déconnecté·e. Vos suivis restent enregistrés sur cet appareil.");
  });

  // ---------------------------------------------------------
  // Hydratation et résumé quotidien
  // ---------------------------------------------------------
  function ensureWaterDay() {
    const today = localDateKey();
    if (state.water.date !== today) {
      state.water = { date: today, total: 0 };
      writeStorage("water", state.water);
    }
  }

  function getTodayMinutes() {
    const today = localDateKey();
    return state.sessions
      .filter((session) => session.date === today)
      .reduce((total, session) => total + Number(session.duration || 0), 0);
  }

  function renderDailySummary() {
    const waterAmount = state.water.total;
    const todayMinutes = getTodayMinutes();
    const waterProgress = Math.min(1, waterAmount / WATER_GOAL);
    const sportProgress = Math.min(1, todayMinutes / DAILY_SPORT_GOAL);
    const globalProgress = Math.round(((waterProgress + sportProgress) / 2) * 100);
    $("#globalPercent").textContent = `${globalProgress} %`;
    $("#globalRing").style.setProperty("--ring-value", `${globalProgress * 3.6}deg`);
    updateView($("#summaryWater"), formatNumber(waterAmount) + " ", "", "ml");
    updateView($("#summarySport"), formatNumber(todayMinutes) + " ", "", "min");
    $("#summarySportNote").textContent = todayMinutes >= DAILY_SPORT_GOAL
      ? "Objectif atteint, bravo !"
      : `Encore ${DAILY_SPORT_GOAL - todayMinutes} min pour votre objectif`;

    const latestBmi = state.bmiHistory[0];
    if (latestBmi) {
      $("#summaryBmi").textContent = formatNumber(Number(latestBmi.bmi), 1);
      $("#summaryBmiNote").textContent = getBmiCategory(Number(latestBmi.bmi)).label;
    } else {
      $("#summaryBmi").textContent = "—";
      $("#summaryBmiNote").textContent = "Ajoutez votre première mesure";
    }

    let message = "Une belle journée pour prendre soin de vous.";
    if (globalProgress >= 100) message = "Objectifs du jour atteints : savourez cet élan !";
    else if (globalProgress >= 50) message = "Vous êtes sur une belle lancée, continuez ainsi.";
    else if (globalProgress > 0) message = "Premiers pas faits : chaque geste vous rapproche de votre équilibre.";
    updateView($("#overviewMessage"), "", "sparkles");
$("#overviewMessage").append(" " + message);
  }

  function renderWater() {
    ensureWaterDay();
    const amount = state.water.total;
    const percentage = Math.round((amount / WATER_GOAL) * 100);
    $("#waterAmount").textContent = formatNumber(amount);
    $("#waterPercent").textContent = amount >= WATER_GOAL ? "Objectif atteint !" : `${percentage} %`;
    $("#waterProgressFill").style.width = `${Math.min(100, percentage)}%`;
    $("#waterProgress").classList.toggle("is-complete", amount >= WATER_GOAL);
    $("#waterProgress").setAttribute("aria-valuenow", String(Math.min(amount, WATER_GOAL)));
    $("#waterProgress").setAttribute("aria-valuetext", `${formatNumber(amount)} millilitres sur ${formatNumber(WATER_GOAL)}`);
    renderDailySummary();
  }

  $$("[data-add-water]").forEach((button) => {
    button.addEventListener("click", () => {
      const previous = state.water.total;
      const addition = Number(button.dataset.addWater);
      state.water.total += addition;
      writeStorage("water", state.water);
      renderWater();
      showToast(`+${addition} ml ajoutés. Votre hydratation est à jour.`, "success", "Annuler", () => {
        state.water.total = previous;
        writeStorage("water", state.water);
        renderWater();
      });
    });
  });

  $("#resetWaterButton").addEventListener("click", () => {
    const previous = state.water.total;
    if (!previous) {
      showToast("Votre compteur d’eau est déjà à zéro.");
      return;
    }
    state.water.total = 0;
    writeStorage("water", state.water);
    renderWater();
    showToast("Le compteur d’hydratation a été réinitialisé.", "success", "Annuler", () => {
      state.water.total = previous;
      writeStorage("water", state.water);
      renderWater();
    });
  });

  // ---------------------------------------------------------
  // Historique des séances de sport
  // ---------------------------------------------------------
  const sessionForm = $("#sessionForm");
  const sessionList = $("#sessionList");

  function initializeSessionForm() {
    const today = localDateKey();
    $("#activityDate").value = today;
    $("#activityDate").max = today;
  }

  function renderSessions() {
    $("#totalMinutes").textContent = formatNumber(state.sessions.reduce((total, session) => total + Number(session.duration || 0), 0));
    $("#sessionCount").textContent = `${state.sessions.length} séance${state.sessions.length > 1 ? "s" : ""}`;
    sessionList.replaceChildren();
    if (!state.sessions.length) {
      const empty = document.createElement("p");
      empty.className = "empty-list";
      empty.textContent = "Votre première séance apparaîtra ici. À vous de jouer !";
      sessionList.append(empty);
    } else {
      state.sessions.forEach((session) => {
        const item = document.createElement("article");
        item.className = "session-item";
        const icon = document.createElement("span");
        updateView(icon, "", "dumbbell");
        icon.innerHTML = iconMarkup("dumbbell");
        const copy = document.createElement("div");
        copy.className = "session-item-copy";
        const name = document.createElement("strong");
        name.textContent = session.activity;
        const date = document.createElement("small");
        date.textContent = formatDate(session.date, { weekday: "short", day: "numeric", month: "short" });
        copy.append(name, date);
        const duration = document.createElement("span");
        duration.className = "session-duration";
        duration.textContent = `${formatNumber(Number(session.duration))} min`;
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "delete-button";
        remove.setAttribute("aria-label", `Supprimer la séance ${session.activity}`);
        remove.title = "Supprimer la séance";
        remove.innerHTML = iconMarkup("trash");
        remove.addEventListener("click", () => deleteSession(session.id));
        item.append(icon, copy, duration, remove);
        sessionList.append(item);
      });
    }
    renderDailySummary();
  }

  function deleteSession(sessionId) {
    const index = state.sessions.findIndex((session) => session.id === sessionId);
    if (index < 0) return;
    const [removed] = state.sessions.splice(index, 1);
    writeStorage("sessions", state.sessions);
    renderSessions();
    showToast("La séance a été supprimée.", "success", "Annuler", () => {
      state.sessions.splice(Math.min(index, state.sessions.length), 0, removed);
      writeStorage("sessions", state.sessions);
      renderSessions();
    });
  }

  sessionForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const activity = $("#activityName").value.trim();
    const duration = Number($("#activityDuration").value);
    const date = $("#activityDate").value;
    if (activity.length < 2 || !Number.isInteger(duration) || duration < 1 || duration > 1440 || !date || date > localDateKey()) {
      showToast("Vérifiez le nom, la durée et la date de votre séance.", "error");
      return;
    }
    state.sessions.unshift({ id: uid(), activity, duration, date, createdAt: new Date().toISOString() });
    writeStorage("sessions", state.sessions);
    renderSessions();
    $("#activityName").value = "";
    $("#activityDuration").value = "";
    $("#activityName").focus();
    showToast(`Séance enregistrée : ${duration} minute${duration > 1 ? "s" : ""} de ${activity}.`);
  });

  // ---------------------------------------------------------
  // Calculateur d’IMC et historique des mesures
  // ---------------------------------------------------------
  function getBmiCategory(bmi) {
    if (bmi < 18.5) return { key: "under", label: "Insuffisance pondérale", advice: "Votre IMC se situe sous la plage de référence. Un professionnel de santé peut vous aider à l’interpréter selon votre situation." };
    if (bmi < 25) return { key: "normal", label: "Corpulence normale", advice: "Votre IMC se situe dans la plage de référence pour les adultes. Continuez à cultiver des habitudes équilibrées et durables." };
    if (bmi < 30) return { key: "over", label: "Surpoids", advice: "Votre IMC est au-dessus de la plage de référence. Privilégiez des habitudes progressives et adaptées, sans régime restrictif." };
    return { key: "obese", label: "Obésité", advice: "Votre IMC se situe dans la catégorie obésité. Un accompagnement par un professionnel de santé peut vous aider avec bienveillance." };
  }

  function readBmiInputs() {
    return { weight: Number($("#weightInput").value), height: Number($("#heightInput").value) };
  }

  function validateBmiInputs(weight, height) {
    return Number.isFinite(weight) && Number.isFinite(height) && weight >= 20 && weight <= 400 && height >= 100 && height <= 250;
  }

  function renderBmiResult(bmi = null) {
    const value = $("#bmiValue");
    const badge = $("#bmiBadge");
    const marker = $("#bmiMarker");
    const advice = $("#bmiAdvice");
    const gauge = $(".bmi-gauge");
    if (bmi === null || !Number.isFinite(bmi)) {
      value.textContent = "—";
      badge.className = "status-badge neutral-badge";
      badge.textContent = "En attente de mesure";
      marker.style.left = "50%";
      gauge.classList.remove("has-value");
      advice.textContent = "Renseignez votre poids et votre taille pour découvrir votre IMC.";
      return;
    }
    const category = getBmiCategory(bmi);
    value.textContent = formatNumber(bmi, 1);
    badge.className = `status-badge badge-${category.key}`;
    badge.textContent = category.label;
    marker.style.left = `${Math.max(0, Math.min(100, ((bmi - 12) / 28) * 100))}%`;
    gauge.classList.add("has-value");
    advice.textContent = category.advice;
  }

  function updateBmiPreview() {
    const { weight, height } = readBmiInputs();
    if (!validateBmiInputs(weight, height)) {
      renderBmiResult(null);
      return;
    }
    renderBmiResult(weight / ((height / 100) ** 2));
  }

  function renderBmiHistory() {
    const container = $("#bmiHistory");
    container.replaceChildren();
    $("#clearBmiHistoryButton").hidden = state.bmiHistory.length === 0;
    if (!state.bmiHistory.length) {
      const empty = document.createElement("p");
      empty.className = "empty-list";
      empty.textContent = "Aucune mesure enregistrée pour le moment.";
      container.append(empty);
      return;
    }
    state.bmiHistory.forEach((measurement) => {
      const category = getBmiCategory(Number(measurement.bmi));
      const item = document.createElement("div");
      item.className = "bmi-history-item";
      const icon = document.createElement("span");
      icon.innerHTML = iconMarkup("scale");
      const copy = document.createElement("div");
      const value = document.createElement("strong");
      value.textContent = `IMC ${formatNumber(Number(measurement.bmi), 1)}`;
      const details = document.createElement("small");
      const measuredDate = measurement.date || localDateKey();
      details.textContent = `${formatNumber(Number(measurement.weight), 1)} kg · ${formatNumber(Number(measurement.height), 1)} cm · ${formatDate(measuredDate)}`;
      copy.append(value, details);
      const badge = document.createElement("span");
      badge.className = `status-badge badge-${category.key}`;
      badge.textContent = category.label;
      item.append(icon, copy, badge);
      container.append(item);
    });
  }

  $("#weightInput").addEventListener("input", updateBmiPreview);
  $("#heightInput").addEventListener("input", updateBmiPreview);

  $("#bmiForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const { weight, height } = readBmiInputs();
    const error = $("#bmiError");
    if (!validateBmiInputs(weight, height)) {
      error.textContent = "Saisissez un poids entre 20 et 400 kg et une taille entre 100 et 250 cm.";
      error.hidden = false;
      renderBmiResult(null);
      return;
    }
    error.hidden = true;
    const bmi = Math.round((weight / ((height / 100) ** 2)) * 10) / 10;
    const latest = state.bmiHistory[0];
    if (latest && Number(latest.weight) === weight && Number(latest.height) === height) {
      renderBmiResult(bmi);
      showToast("Cette mesure est déjà présente dans votre historique.");
      return;
    }
    state.bmiHistory.unshift({ id: uid(), weight, height, bmi, date: localDateKey(), createdAt: new Date().toISOString() });
    state.bmiHistory = state.bmiHistory.slice(0, 60);
    writeStorage("bmiHistory", state.bmiHistory);
    renderBmiResult(bmi);
    renderBmiHistory();
    renderDailySummary();
    showToast(`Mesure enregistrée : IMC ${formatNumber(bmi, 1)}.`);
  });

  $("#clearBmiHistoryButton").addEventListener("click", () => {
    const previous = [...state.bmiHistory];
    if (!previous.length) return;
    state.bmiHistory = [];
    writeStorage("bmiHistory", state.bmiHistory);
    renderBmiHistory();
    renderDailySummary();
    showToast("L’historique des mesures a été effacé.", "success", "Annuler", () => {
      state.bmiHistory = previous;
      writeStorage("bmiHistory", state.bmiHistory);
      renderBmiHistory();
      renderDailySummary();
    });
  });

  // ---------------------------------------------------------
  // Base de recettes et filtres combinés
  // ---------------------------------------------------------
  const RECIPE_CATEGORIES = {
    "petit-dejeuner": "Petit-déjeuner",
    "dejeuner-diner": "Déjeuner & Dîner",
    "smoothies-collations": "Smoothies & Collations"
  };

  const RECIPES = [
    {
      id: "bol-yaourt-fruits",
      category: "petit-dejeuner",
      name: "Bol de yaourt, fruits & granola",
      description: "Un bol frais et croquant pour bien commencer la journée, riche en couleurs et en simplicité.",
      time: 10,
      calories: 320,
      emoji: "🥣",
      ingredients: ["200 g de yaourt nature ou végétal", "1 banane", "100 g de fruits rouges", "30 g de granola", "1 c. à café de graines de chia", "Quelques feuilles de menthe"],
      steps: ["Versez le yaourt dans un bol et laissez-le bien crémeux.", "Lavez les fruits, coupez la banane en rondelles et ajoutez les fruits rouges.", "Parsemez de granola et de graines de chia.", "Décorez de menthe et dégustez sans attendre pour conserver le croquant."],
      tip: "Pour plus de fibres, choisissez un granola peu sucré et un yaourt nature."
    },
    {
      id: "oeufs-avoine-epinards",
      category: "petit-dejeuner",
      name: "Œufs brouillés, avoine & épinards",
      description: "Un petit-déjeuner salé, nourrissant et facile à préparer pour une matinée sans faim.",
      time: 15,
      calories: 390,
      emoji: "🍳",
      ingredients: ["2 œufs", "30 g de flocons d’avoine", "50 g d’épinards frais", "1 tranche de pain complet", "1 c. à café d’huile d’olive", "Poivre et herbes fraîches"],
      steps: ["Faites chauffer l’huile dans une poêle et faites revenir les épinards 2 minutes.", "Ajoutez les flocons d’avoine et 3 cuillères d’eau, puis laissez épaissir 2 minutes.", "Versez les œufs battus et remuez doucement à feu doux jusqu’à obtenir une texture crémeuse.", "Poivrez, ajoutez les herbes et servez avec la tranche de pain complet."],
      tip: "Retirez du feu lorsque les œufs sont encore légèrement brillants : ils continueront à cuire."
    },
    {
      id: "porridge-pomme-cannelle",
      category: "petit-dejeuner",
      name: "Porridge pomme & cannelle",
      description: "Une recette réconfortante aux pommes fondantes, parfaite pour les matinnes plus fraîches.",
      time: 12,
      calories: 350,
      emoji: "🍎",
      ingredients: ["50 g de flocons d’avoine", "180 ml de lait ou boisson végétale", "1 petite pomme", "1 pincée de cannelle", "1 c. à café de sirop d’érable (facultatif)", "1 poignée de noix"],
      steps: ["Coupez la pomme en petits dés et faites-la revenir avec la cannelle dans une casserole.", "Versez le lait et portez à frémissement.", "Ajoutez l’avoine et laissez cuire 5 à 7 minutes en remuant régulièrement.", "Servez dans un bol, ajoutez les noix et, si vous le souhaitez, un filet de sirop d’érable."],
      tip: "Préparez les dés de pomme la veille pour gagner du temps le matin."
    },
    {
      id: "buddha-bowl-quinoa",
      category: "dejeuner-diner",
      name: "Bowl quinoa, pois chiches & légumes",
      description: "Un repas complet et végétal qui associe céréales, légumes et protéines dans un même bol.",
      time: 25,
      calories: 450,
      emoji: "🥗",
      ingredients: ["80 g de quinoa", "150 g de pois chiches cuits", "1 petite carotte", "1 petite courgette", "1 poignée d’épinards", "1 c. à soupe de tahini", "Jus d’un demi-citron", "Huile d’olive, cumin et sel"],
      steps: ["Rincez le quinoa et faites-le cuire selon les indications du paquet.", "Coupez la carotte et la courgette en dés, arrosez-les d’un filet d’huile et faites-les rôtir 15 minutes.", "Mélangez le tahini, le jus de citron et un peu d’eau pour obtenir une sauce onctueuse.", "Répartissez le quinoa, les légumes, les pois chiches et les épinards dans un bol, puis nappez de sauce."],
      tip: "Ajoutez les épinards crus après cuisson pour conserver leur fraîcheur."
    },
    {
      id: "saumon-legumes-vapeur",
      category: "dejeuner-diner",
      name: "Saumon, citron & légumes vapeur",
      description: "Un plat délicat et équilibré, avec un poisson gras et des légumes cuits tout en douceur.",
      time: 20,
      calories: 480,
      emoji: "🐟",
      ingredients: ["1 pavé de saumon", "150 g de brocoli", "1 carotte", "100 g de haricots verts", "1 citron", "1 c. à café d’huile d’olive", "Aneth, sel et poivre"],
      steps: ["Lavez et coupez les légumes, puis placez-les dans le panier vapeur.", "Faites cuire les légumes 10 à 12 minutes jusqu’à ce qu’ils soient tendres.", "Assaisonnez le saumon avec l’huile, le sel, le poivre et un peu de zeste de citron.", "Ajoutez le poisson dans le panier pour 6 à 8 minutes de cuisson supplémentaires et servez avec un filet de citron."],
      tip: "Surveillez la cuisson du saumon : il doit rester moelleux à cœur."
    },
    {
      id: "soupe-lentilles-coriandre",
      category: "dejeuner-diner",
      name: "Soupe de lentilles, carottes & coriandre",
      description: "Une soupe végétale généreuse et parfumée, idéale à préparer en quantité pour plusieurs repas.",
      time: 30,
      calories: 330,
      emoji: "🍲",
      ingredients: ["100 g de lentilles corail", "2 carottes", "1 oignon", "1 gousse d’ail", "700 ml de bouillon de légumes", "1 c. à café de cumin", "Coriandre fraîche", "1 c. à soupe d’huile d’olive"],
      steps: ["Émincez l’oignon et l’ail, puis faites-les revenir dans l’huile.", "Ajoutez les carottes coupées en rondelles, le cumin et les lentilles rincées.", "Versez le bouillon et laissez mijoter 20 à 25 minutes.", "Mixez la soupe selon la texture souhaitée, rectifiez l’assaisonnement et parsemez de coriandre."],
      tip: "Une cuillerée de yaourt nature peut apporter une touche crémeuse au moment de servir."
    },
    {
      id: "smoothie-fraise-banane",
      category: "smoothies-collations",
      name: "Smoothie fraise, banane & avoine",
      description: "Un smoothie onctueux aux fruits rouges, facile à réaliser pour une pause énergétique.",
      time: 5,
      calories: 210,
      emoji: "🍓",
      ingredients: ["150 g de fraises", "1 banane", "20 g de flocons d’avoine", "150 ml de lait ou boisson végétale", "2 glaçons", "1 c. à café de graines de chia (facultatif)"],
      steps: ["Lavez et équeutez les fraises, puis pelez la banane.", "Placez tous les ingrédients dans un blender.", "Mixez pendant 30 à 60 secondes jusqu’à obtenir une texture lisse.", "Versez dans un verre et dégustez immédiatement."],
      tip: "Utilisez des fruits surgelés pour une texture plus fraîche, sans ajouter de glaçons."
    },
    {
      id: "energy-bites-dattes",
      category: "smoothies-collations",
      name: "Boulettes dattes, cacahuètes & cacao",
      description: "De petites bouchées énergie à emporter, sans cuisson et naturellement gourmandes.",
      time: 15,
      calories: 180,
      emoji: "🍫",
      ingredients: ["120 g de dattes dénoyautées", "80 g de cacahuètes non salées", "2 c. à soupe de cacao en poudre", "2 c. à soupe de flocons d’avoine", "1 pincée de sel", "1 c. à soupe d’eau si nécessaire"],
      steps: ["Mixez les cacahuètes et les flocons d’avoine jusqu’à obtenir une poudre grossière.", "Ajoutez les dattes, le cacao et le sel, puis mixez encore jusqu’à former une pâte.", "Ajoutez un peu d’eau seulement si le mélange est trop sec.", "Formez des boulettes et conservez-les au réfrigérateur."],
      tip: "Les calories sont données par portion d’environ 3 boulettes."
    },
    {
      id: "houmous-crudites",
      category: "smoothies-collations",
      name: "Houmous maison & crudités",
      description: "Une collation fraîche et conviviale, crémeuse à souhait et parfaite à partager.",
      time: 10,
      calories: 190,
      emoji: "🥕",
      ingredients: ["150 g de pois chiches cuits", "1 c. à soupe de tahini", "Jus d’un demi-citron", "1 gousse d’ail", "2 c. à soupe d’huile d’olive", "1 pincée de cumin", "Carottes, concombre et poivrons"],
      steps: ["Épluchez et dégermez l’ail.", "Mixez les pois chiches, le tahini, le citron, l’ail, l’huile et le cumin.", "Ajoutez une cuillère d’eau froide si nécessaire pour obtenir une texture crémeuse.", "Servez avec les légumes coupés en bâtonnets."],
      tip: "Le houmous se conserve 3 jours au réfrigérateur dans un récipient fermé."
    }
  ];

  function recipeMatches(recipe) {
    const categoryMatches = state.recipeCategory === "toutes" || recipe.category === state.recipeCategory;
    const query = normalizeText(state.recipeQuery);
    const searchable = normalizeText(`${recipe.name} ${recipe.description} ${recipe.ingredients.join(" ")}`);
    return categoryMatches && (!query || searchable.includes(query));
  }

  function renderRecipes() {
    const grid = $("#recipeGrid");
    grid.replaceChildren();
    const recipes = RECIPES.filter(recipeMatches);
    $("#recipeResultsCount").textContent = `${recipes.length} recette${recipes.length > 1 ? "s" : ""} à découvrir`;
    $("#recipeEmpty").hidden = recipes.length > 0;

    recipes.forEach((recipe) => {
      const card = document.createElement("article");
      card.className = "recipe-card";
      const visual = document.createElement("div");
      visual.className = `recipe-visual ${recipe.category === "petit-dejeuner" ? "breakfast" : recipe.category === "dejeuner-diner" ? "main" : "snack"}`;
      const category = document.createElement("span");
      category.className = "recipe-category";
      category.textContent = RECIPE_CATEGORIES[recipe.category];
      const emoji = document.createElement("span");
      emoji.className = "recipe-emoji";
      emoji.setAttribute("aria-hidden", "true");
      emoji.textContent = recipe.emoji;
      visual.append(category, emoji);

      const body = document.createElement("div");
      body.className = "recipe-body";
      const title = document.createElement("h2");
      title.textContent = recipe.name;
      const description = document.createElement("p");
      description.textContent = recipe.description;
      const meta = document.createElement("div");
      meta.className = "recipe-meta";
      meta.innerHTML = `<span>${iconMarkup("clock")} ${recipe.time} min</span><span><svg class="icon flame-icon" aria-hidden="true"><use href="#i-flame"></use></svg> ${recipe.calories} kcal</span>`;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "button button-soft";
      button.innerHTML = `Voir la recette ${iconMarkup("arrow")}`;
      button.setAttribute("aria-label", `Voir la recette ${recipe.name}`);
      button.addEventListener("click", () => openRecipe(recipe.id));
      body.append(title, description, meta, button);
      card.append(visual, body);
      grid.append(card);
    });
  }

  function activateFilterGroup(container, button, attribute) {
    $$(`[${attribute}]`, container).forEach((chip) => {
      const active = chip === button;
      chip.classList.toggle("is-active", active);
      chip.setAttribute("aria-pressed", String(active));
    });
  }

  $("#recipeFilters").addEventListener("click", (event) => {
    const button = event.target.closest("[data-category]");
    if (!button) return;
    state.recipeCategory = button.dataset.category;
    activateFilterGroup($("#recipeFilters"), button, "data-category");
    renderRecipes();
  });

  $("#recipeSearch").addEventListener("input", (event) => {
    state.recipeQuery = event.target.value;
    renderRecipes();
  });

  $("#resetRecipeFilters").addEventListener("click", () => {
    state.recipeCategory = "toutes";
    state.recipeQuery = "";
    $("#recipeSearch").value = "";
    activateFilterGroup($("#recipeFilters"), $('[data-category="toutes"]'), "data-category");
    renderRecipes();
    $("#recipeSearch").focus();
  });

  function buildList(items, className, tag = "li") {
    const list = document.createElement(tag === "ol" ? "ol" : "ul");
    list.className = className;
    items.forEach((text) => {
      const item = document.createElement("li");
      item.textContent = text;
      list.append(item);
    });
    return list;
  }

  function openRecipe(recipeId) {
    const recipe = RECIPES.find((item) => item.id === recipeId);
    if (!recipe) return;
    $("#contentModalEyebrow").textContent = RECIPE_CATEGORIES[recipe.category];
    $("#contentModalTitle").textContent = recipe.name;
    const body = $("#contentModalBody");
    body.innerHTML = `
      <div class="detail-hero">
        <span class="detail-emoji" aria-hidden="true">${recipe.emoji}</span>
        <div><h3>${escapeHtml(recipe.name)}</h3><p>${escapeHtml(recipe.description)}</p>
          <div class="detail-meta"><span>${iconMarkup("clock")} ${recipe.time} min de préparation</span><span>${iconMarkup("flame")} ${recipe.calories} kcal par portion</span></div>
        </div>
      </div>
      <section class="detail-section"><h3>${iconMarkup("book")} Ingrédients</h3><div class="ingredient-list-host"></div></section>
      <section class="detail-section"><h3>${iconMarkup("check")} Préparation</h3><div class="steps-host"></div></section>
      <p class="detail-tip"><strong>Le petit conseil d’Alice :</strong> ${escapeHtml(recipe.tip)}</p>`;
    $(".ingredient-list-host", body).append(buildList(recipe.ingredients, "ingredient-list"));
    $(".steps-host", body).append(buildList(recipe.steps, "steps-list", "ol"));
    openDialog($("#contentModal"));
  }

  // ---------------------------------------------------------
  // Catalogue d’exercices
  // ---------------------------------------------------------
  const EXERCISE_CATEGORIES = {
    cardio: "Cardio HIIT",
    renforcement: "Renforcement musculaire",
    mobilite: "Mobilité & Étirements",
    yoga: "Yoga doux"
  };

  const EXERCISES = [
    {
      id: "jumping-jacks", category: "cardio", name: "Jumping jacks", emoji: "⚡", level: "Tous niveaux", duration: "30 sec × 3 · 30 sec de repos",
      description: "Sautez en écartant simultanément les bras et les jambes, puis revenez en position regroupée.",
      steps: ["Tenez-vous debout, pieds joints et bras le long du corps.", "Sautez légèrement en écartant les pieds et en levant les bras.", "Revenez au centre avec un second saut contrôlé.", "Enchaînez à un rythme régulier, sans forcer sur les articulations."],
      posture: "Gardez les genoux souples et amortissez chaque saut avec la pointe des pieds."
    },
    {
      id: "burpees-adaptes", category: "cardio", name: "Burpees adaptés", emoji: "🔥", level: "Intermédiaire", duration: "20 sec × 3 · 40 sec de repos",
      description: "Un enchaînement complet de squat, appui et extension, à réaliser sans impact pour une version plus douce.",
      steps: ["Baissez-vous en squat et posez les mains au sol.", "Reculez un pied puis l’autre pour vous placer en planche.", "Ramenez les pieds vers vos mains, puis redressez-vous.", "Sautez doucement ou tendez simplement les bras vers le haut."],
      posture: "Alignez les épaules, le bassin et les chevilles en planche, sans creuser le bas du dos."
    },
    {
      id: "squat-poids-corps", category: "renforcement", name: "Squat au poids du corps", emoji: "🏋️", level: "Tous niveaux", duration: "3 séries de 10 à 15 répétitions",
      description: "Un mouvement fonctionnel qui mobilise les cuisses, les fessiers et le tronc.",
      steps: ["Placez les pieds à la largeur des hanches, orteils légèrement tournés vers l’extérieur.", "Pliez les genoux et reculez le bassin comme pour vous asseoir.", "Descendez jusqu’à une position confortable en gardant les pieds au sol.", "Poussez dans vos talons pour revenir debout en serrant doucement les fessiers."],
      posture: "Gardez la poitrine ouverte et les genoux alignés avec la direction des pieds."
    },
    {
      id: "gainage-planche", category: "renforcement", name: "Gainage en planche", emoji: "💪", level: "Débutant à intermédiaire", duration: "3 séries de 20 à 40 sec",
      description: "Un exercice statique pour renforcer les abdominaux profonds, les épaules et le dos.",
      steps: ["Placez les mains sous les épaules et reculez les pieds.", "Formez une ligne droite de la tête aux talons.", "Contractez doucement l’abdomen et les fessiers.", "Maintenez la position en respirant normalement, puis reposez-vous."],
      posture: "Ne bloquez pas votre souffle et évitez de lever le bassin ou de laisser tomber les hanches."
    },
    {
      id: "mobilite-dos-epaules", category: "mobilite", name: "Mobilité dos & épaules", emoji: "🌿", level: "Tous niveaux", duration: "4 à 5 minutes",
      description: "Une série de mouvements lents pour réveiller la colonne vertébrale et libérer les épaules.",
      steps: ["Debout ou assis, faites de petits cercles avec les épaules.", "Levez les bras et ouvrez doucement la poitrine.", "Penchez le buste de côté, puis de l’autre, sans à-coup.", "Terminez par une rotation douce du thorax, pieds ancrés au sol."],
      posture: "Bougez dans une amplitude confortable et accompagnez chaque mouvement d’une respiration calme."
    },
    {
      id: "etirements-jambes", category: "mobilite", name: "Étirements des jambes", emoji: "🦵", level: "Tous niveaux", duration: "5 minutes · 20 sec par côté",
      description: "Des étirements accessibles pour relâcher les ischio-jambiers, les mollets et les hanches.",
      steps: ["Étirez l’arrière d’une jambe en posant le talon au sol.", "Faites un pas en arrière pour étirer le mollet sans bloquer le genou.", "Passez en fente douce pour ouvrir l’avant de la hanche.", "Répétez chaque position des deux côtés, sans rebond."],
      posture: "L’étirement doit être léger et agréable, jamais douloureux."
    },
    {
      id: "chat-vache", category: "yoga", name: "Chat-vache", emoji: "🐈", level: "Tous niveaux", duration: "2 à 3 minutes",
      description: "Une alternance de flexion et d’extension du dos pour retrouver de la souplesse en douceur.",
      steps: ["Placez-vous à quatre pattes, mains sous les épaules et genoux sous les hanches.", "À l’inspiration, arrondissez doucement le dos en relâchant la tête.", "À l’expiration, creusez légèrement le dos et orientez le regard vers l’avant.", "Répétez lentement en suivant votre respiration."],
      posture: "Répartissez le poids entre les mains et les genoux, et gardez les mouvements progressifs."
    },
    {
      id: "posture-enfant", category: "yoga", name: "Posture de l’enfant", emoji: "🧘", level: "Tous niveaux", duration: "1 à 3 minutes",
      description: "Une posture repliée et apaisante qui invite à relâcher le dos, les épaules et le mental.",
      steps: ["Agenouillez-vous avec les gros orteils joints et les genoux écartés si nécessaire.", "Avancez les bras et laissez le front se poser au sol ou sur un coussin.", "Laissez le poids du corps descendre vers le sol.", "Respirez lentement et restez dans une position confortable."],
      posture: "Détendez les épaules et la mâchoire ; utilisez un coussin sous le front pour plus de confort."
    }
  ];

  function renderExercises() {
    const grid = $("#exerciseGrid");
    grid.replaceChildren();
    EXERCISES.filter((exercise) => state.exerciseCategory === "toutes" || exercise.category === state.exerciseCategory).forEach((exercise) => {
      const card = document.createElement("article");
      card.className = "exercise-card";
      card.dataset.kind = exercise.category;
      card.innerHTML = `
        <div class="exercise-card-top"><span class="exercise-icon" aria-hidden="true">${exercise.emoji}</span><span class="exercise-level">${escapeHtml(exercise.level)}</span></div>
        <h3>${escapeHtml(exercise.name)}</h3><span class="exercise-category-label">${EXERCISE_CATEGORIES[exercise.category]}</span>
        <p>${escapeHtml(exercise.description)}</p>
        <div class="exercise-duration">${iconMarkup("clock")} ${escapeHtml(exercise.duration)}</div>
        <div class="exercise-tip">${iconMarkup("info")} <span>${escapeHtml(exercise.posture)}</span></div>
        <button class="button button-soft" type="button">Voir le mouvement ${iconMarkup("arrow")}</button>`;
      $("button", card).addEventListener("click", () => openExercise(exercise.id));
      grid.append(card);
    });
  }

  $("#exerciseFilters").addEventListener("click", (event) => {
    const button = event.target.closest("[data-exercise-category]");
    if (!button) return;
    state.exerciseCategory = button.dataset.exerciseCategory;
    activateFilterGroup($("#exerciseFilters"), button, "data-exercise-category");
    renderExercises();
  });

  function openExercise(exerciseId) {
    const exercise = EXERCISES.find((item) => item.id === exerciseId);
    if (!exercise) return;
    $("#contentModalEyebrow").textContent = EXERCISE_CATEGORIES[exercise.category];
    $("#contentModalTitle").textContent = exercise.name;
    const body = $("#contentModalBody");
    body.innerHTML = `
      <div class="detail-hero"><span class="detail-emoji" aria-hidden="true">${exercise.emoji}</span><div><h3>${escapeHtml(exercise.name)}</h3><p>${escapeHtml(exercise.description)}</p><div class="detail-meta"><span>${iconMarkup("clock")} ${escapeHtml(exercise.duration)}</span><span>${escapeHtml(exercise.level)}</span></div></div></div>
      <section class="detail-section"><h3>${iconMarkup("dumbbell")} Le mouvement, étape par étape</h3><div class="steps-host"></div></section>
      <p class="detail-tip"><strong>Conseil de posture :</strong> ${escapeHtml(exercise.posture)}</p>`;
    $(".steps-host", body).append(buildList(exercise.steps, "steps-list", "ol"));
    openDialog($("#contentModal"));
  }

  // ---------------------------------------------------------
  // Web Audio API : bip et ambiance générée
  // ---------------------------------------------------------
  let audioContext = null;

  async function getAudioContext() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) throw new Error("Web Audio API indisponible");
    if (!audioContext) audioContext = new AudioContextClass();
    if (audioContext.state === "suspended") await audioContext.resume();
    return audioContext;
  }

  async function playChime() {
    try {
      const context = await getAudioContext();
      const start = context.currentTime + 0.03;
      [660, 880, 660].forEach((frequency, index) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        const noteStart = start + index * 0.22;
        oscillator.type = "sine";
        oscillator.frequency.setValueAtTime(frequency, noteStart);
        gain.gain.setValueAtTime(0, noteStart);
        gain.gain.linearRampToValueAtTime(0.085, noteStart + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.001, noteStart + 0.19);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start(noteStart);
        oscillator.stop(noteStart + 0.2);
      });
    } catch (error) {
      console.warn("Impossible de lire le signal sonore.", error);
    }
  }

  const noise = { playing: false, mode: "pink", volume: 0.35, source: null, gain: null, filter: null, modulation: null, lfo: null };

  function configureNoise() {
    if (!audioContext || !noise.filter) return;
    const now = audioContext.currentTime;
    noise.filter.frequency.setTargetAtTime(noise.mode === "rain" ? 4800 : 6500, now, 0.1);
    noise.filter.Q.setTargetAtTime(noise.mode === "rain" ? 0.7 : 0.45, now, 0.1);
    noise.modulation.gain.setTargetAtTime(noise.mode === "rain" ? 950 : 0, now, 0.1);
  }

  function createPinkNoiseBuffer(context) {
    const length = context.sampleRate * 4;
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const output = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      output[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
    return buffer;
  }

  function renderNoiseControls() {
    $("#soundVisual").classList.toggle("is-playing", noise.playing);
    setButtonContent($("#noisePlayButton"), noise.playing ? "pause" : "play", noise.playing ? "Mettre en pause" : "Lancer l’ambiance");
    $("#noisePlayButton").setAttribute("aria-pressed", String(noise.playing));
  }

  function updateNoiseVolume() {
    if (audioContext && noise.gain) {
      noise.gain.gain.setTargetAtTime(noise.volume * 0.32, audioContext.currentTime, 0.06);
    }
  }

  async function startNoise() {
    try {
      const context = await getAudioContext();
      if (noise.playing) return;
      const source = context.createBufferSource();
      source.buffer = createPinkNoiseBuffer(context);
      source.loop = true;
      const filter = context.createBiquadFilter();
      filter.type = "lowpass";
      const gain = context.createGain();
      gain.gain.setValueAtTime(0, context.currentTime);
      gain.gain.linearRampToValueAtTime(noise.volume * 0.32, context.currentTime + 0.35);
      const modulation = context.createGain();
      modulation.gain.value = 0;
      const lfo = context.createOscillator();
      lfo.type = "sine";
      lfo.frequency.value = 0.23;
      lfo.connect(modulation);
      modulation.connect(filter.frequency);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(context.destination);
      noise.source = source;
      noise.filter = filter;
      noise.gain = gain;
      noise.modulation = modulation;
      noise.lfo = lfo;
      configureNoise();
      source.start();
      lfo.start();
      source.onended = () => {
        if (noise.source === source) {
          noise.playing = false;
          noise.source = null;
          renderNoiseControls();
        }
      };
      noise.playing = true;
      renderNoiseControls();
    } catch (error) {
      showToast("Votre navigateur ne permet pas de lire cette ambiance sonore.", "error");
      console.warn(error);
    }
  }

  function stopNoise() {
    if (!audioContext || !noise.source) {
      noise.playing = false;
      renderNoiseControls();
      return;
    }
    const source = noise.source;
    const lfo = noise.lfo;
    const end = audioContext.currentTime + 0.18;
    noise.gain.gain.cancelScheduledValues(audioContext.currentTime);
    noise.gain.gain.setTargetAtTime(0, audioContext.currentTime, 0.05);
    source.stop(end + 0.08);
    if (lfo) lfo.stop(end + 0.08);
    noise.playing = false;
    renderNoiseControls();
  }

  $("#noisePlayButton").addEventListener("click", () => noise.playing ? stopNoise() : startNoise());
  $("#noiseVolume").addEventListener("input", (event) => {
    noise.volume = Number(event.target.value) / 100;
    $("#noiseVolumeValue").textContent = `${event.target.value} %`;
    updateNoiseVolume();
  });
  $("#soundModes").addEventListener("click", (event) => {
    const button = event.target.closest("[data-noise]");
    if (!button) return;
    noise.mode = button.dataset.noise;
    activateFilterGroup($("#soundModes"), button, "data-noise");
    configureNoise();
  });

  // ---------------------------------------------------------
  // Chronomètre et compte à rebours
  // ---------------------------------------------------------
  const stopwatch = { elapsed: 0, startedAt: 0, running: false, frame: null, laps: [] };

  function formatStopwatch(milliseconds) {
    const totalTenths = Math.floor(milliseconds / 100);
    const minutes = Math.floor(totalTenths / 600);
    const seconds = Math.floor((totalTenths % 600) / 10);
    const tenths = totalTenths % 10;
    return { minutes: String(minutes).padStart(2, "0"), seconds: String(seconds).padStart(2, "0"), tenths };
  }

  function currentStopwatchTime() {
    return stopwatch.elapsed + (stopwatch.running ? performance.now() - stopwatch.startedAt : 0);
  }

  function renderStopwatch() {
    const time = formatStopwatch(currentStopwatchTime());
    $("#stopwatchDisplay").innerHTML = `${time.minutes}:${time.seconds}<span>,${time.tenths}</span>`;
  }

  function renderLaps() {
    $("#lapsSection").hidden = stopwatch.laps.length === 0;
    const list = $("#lapList");
    list.replaceChildren();
    [...stopwatch.laps].reverse().forEach((lap) => {
      const item = document.createElement("li");
      const label = document.createElement("span");
      label.textContent = `Tour ${lap.number}`;
      const split = document.createElement("strong");
      split.textContent = lap.split;
      const total = document.createElement("span");
      total.textContent = lap.total;
      item.append(label, split, total);
      list.append(item);
    });
  }

  function tickStopwatch() {
    renderStopwatch();
    if (stopwatch.running) stopwatch.frame = requestAnimationFrame(tickStopwatch);
  }

  function renderStopwatchControls() {
    setButtonContent($("#stopwatchStart"), stopwatch.running ? "pause" : "play", stopwatch.running ? "Pause" : stopwatch.elapsed > 0 ? "Reprendre" : "Démarrer");
    $("#stopwatchLap").disabled = !stopwatch.running;
    $("#stopwatchStatus").textContent = stopwatch.running ? "En cours" : stopwatch.elapsed > 0 ? "En pause" : "Prêt à démarrer";
    $("#stopwatchStart").setAttribute("aria-pressed", String(stopwatch.running));
  }

  $("#stopwatchStart").addEventListener("click", () => {
    if (stopwatch.running) {
      stopwatch.elapsed = currentStopwatchTime();
      stopwatch.running = false;
      cancelAnimationFrame(stopwatch.frame);
      renderStopwatch();
    } else {
      stopwatch.running = true;
      stopwatch.startedAt = performance.now();
      stopwatch.frame = requestAnimationFrame(tickStopwatch);
    }
    renderStopwatchControls();
  });

  $("#stopwatchLap").addEventListener("click", () => {
    if (!stopwatch.running) return;
    const current = currentStopwatchTime();
    const previous = stopwatch.laps.length ? stopwatch.laps[stopwatch.laps.length - 1].milliseconds : 0;
    const splitTime = formatStopwatch(current - previous);
    const totalTime = formatStopwatch(current);
    stopwatch.laps.push({
      number: stopwatch.laps.length + 1,
      milliseconds: current,
      split: `${splitTime.minutes}:${splitTime.seconds},${splitTime.tenths}`,
      total: `${totalTime.minutes}:${totalTime.seconds},${totalTime.tenths}`
    });
    renderLaps();
  });

  $("#stopwatchReset").addEventListener("click", () => {
    stopwatch.running = false;
    stopwatch.elapsed = 0;
    stopwatch.startedAt = 0;
    stopwatch.laps = [];
    cancelAnimationFrame(stopwatch.frame);
    renderStopwatch();
    renderLaps();
    renderStopwatchControls();
  });

  const countdown = { duration: 60, remaining: 60, deadline: 0, interval: null, running: false };

  function formatCountdown(seconds) {
    const safeSeconds = Math.max(0, Math.ceil(seconds));
    const minutes = Math.floor(safeSeconds / 60);
    const remainder = safeSeconds % 60;
    return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
  }

  function renderCountdown() {
    $("#countdownDisplay").textContent = formatCountdown(countdown.remaining);
    const progress = countdown.duration > 0 ? ((countdown.duration - countdown.remaining) / countdown.duration) * 360 : 0;
    $("#countdownRing").style.setProperty("--timer-progress", `${Math.max(0, Math.min(360, progress))}deg`);
    setButtonContent($("#countdownStart"), countdown.running ? "pause" : "play", countdown.running ? "Pause" : countdown.remaining < countdown.duration && countdown.remaining > 0 ? "Reprendre" : "Démarrer");
    $("#countdownStart").disabled = countdown.remaining <= 0 && !countdown.running;
    $("#countdownStart").setAttribute("aria-pressed", String(countdown.running));
  }

  function pauseCountdown() {
    if (!countdown.running) return;
    countdown.remaining = Math.max(0, (countdown.deadline - Date.now()) / 1000);
    countdown.running = false;
    clearInterval(countdown.interval);
    countdown.interval = null;
    $("#countdownStatus").textContent = "En pause";
    renderCountdown();
  }

  function finishCountdown() {
    countdown.running = false;
    countdown.remaining = 0;
    clearInterval(countdown.interval);
    countdown.interval = null;
    $("#countdownStatus").textContent = "Temps écoulé, bravo !";
    renderCountdown();
    playChime();
    showToast("Temps écoulé ! Prenez un instant pour souffler et récupérer.");
  }

  function tickCountdown() {
    countdown.remaining = Math.max(0, (countdown.deadline - Date.now()) / 1000);
    renderCountdown();
    if (countdown.remaining <= 0) finishCountdown();
  }

  function startCountdown() {
    if (countdown.remaining <= 0) return;
    countdown.deadline = Date.now() + countdown.remaining * 1000;
    countdown.running = true;
    clearInterval(countdown.interval);
    countdown.interval = setInterval(tickCountdown, 100);
    $("#countdownStatus").textContent = "En cours";
    getAudioContext().catch(() => {});
    renderCountdown();
  }

  function setCountdownDuration(seconds) {
    if (countdown.running) pauseCountdown();
    countdown.duration = seconds;
    countdown.remaining = seconds;
    countdown.deadline = 0;
    $("#countdownStatus").textContent = "Choisissez votre durée";
    $$("[data-seconds]").forEach((button) => button.classList.toggle("is-active", Number(button.dataset.seconds) === seconds));
    renderCountdown();
  }

  $("#countdownStart").addEventListener("click", () => countdown.running ? pauseCountdown() : startCountdown());
  $("#countdownReset").addEventListener("click", () => {
    if (countdown.running) pauseCountdown();
    countdown.remaining = countdown.duration;
    countdown.deadline = 0;
    $("#countdownStatus").textContent = "Prêt à démarrer";
    renderCountdown();
  });
  $("#countdownPresets").addEventListener("click", (event) => {
    const button = event.target.closest("[data-seconds]");
    if (button) setCountdownDuration(Number(button.dataset.seconds));
  });
  $("#customCountdownForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const seconds = Number($("#customSeconds").value);
    if (!Number.isInteger(seconds) || seconds < 1 || seconds > 3600) {
      showToast("Choisissez une durée entre 1 et 3 600 secondes.", "error");
      return;
    }
    setCountdownDuration(seconds);
    $("#customSeconds").value = "";
    showToast(`Minuteur réglé sur ${formatCountdown(seconds)}.`);
  });

  $$("[data-timer-tab]").forEach((tab) => {
    tab.addEventListener("click", () => activateTimerTab(tab.dataset.timerTab));
    tab.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const next = tab.dataset.timerTab === "stopwatch" ? "countdown" : "stopwatch";
      activateTimerTab(event.key === "Home" ? "stopwatch" : event.key === "End" ? "countdown" : next);
      $(`[data-timer-tab="${event.key === "Home" ? "stopwatch" : event.key === "End" ? "countdown" : next}"]`).focus();
    });
  });

  function activateTimerTab(tabName) {
    $$("[data-timer-tab]").forEach((tab) => {
      const active = tab.dataset.timerTab === tabName;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
    });
    $("#stopwatchPanel").hidden = tabName !== "stopwatch";
    $("#countdownPanel").hidden = tabName !== "countdown";
  }

  // ---------------------------------------------------------
  // Respiration guidée et calcul des cycles de sommeil
  // ---------------------------------------------------------
  const breathing = { running: false, startedAt: 0, elapsedBefore: 0, completed: 0, interval: null, phase: null };

  function renderBreathing() {
    $("#breathCycles").textContent = breathing.completed;
    setButtonContent($("#breathStart"), "play", breathing.running ? "Reprendre" : breathing.startedAt ? "Reprendre" : "Démarrer");
    $("#breathStart").disabled = breathing.running;
    $("#breathStop").disabled = !breathing.running;
    $("#breathOrb").classList.toggle("running", breathing.running);
  }

  function tickBreathing() {
    const elapsed = breathing.elapsedBefore + Date.now() - breathing.startedAt;
    const cycleLength = 10000;
    const completed = Math.floor(elapsed / cycleLength);
    const inCycle = elapsed % cycleLength;
    const inhaling = inCycle < 5000;
    const phaseRemaining = inhaling ? Math.ceil((5000 - inCycle) / 1000) : Math.ceil((10000 - inCycle) / 1000);
    breathing.completed = completed;
    $("#breathCycles").textContent = completed;
    $("#breathLabel").textContent = inhaling ? "Inspirez…" : "Expirez…";
    $("#breathPhaseName").textContent = inhaling ? "Inspirez" : "Expirez";
    $("#breathPhaseTime").textContent = `${phaseRemaining} s`;
    if (breathing.phase !== (inhaling ? "in" : "out")) breathing.phase = inhaling ? "in" : "out";
  }

  $("#breathStart").addEventListener("click", () => {
    if (breathing.running) return;
    breathing.running = true;
    breathing.startedAt = Date.now();
    breathing.phase = null;
    clearInterval(breathing.interval);
    breathing.interval = setInterval(tickBreathing, 100);
    tickBreathing();
    renderBreathing();
  });

  function stopBreathing(resetLabel = true) {
    if (breathing.running) breathing.elapsedBefore += Date.now() - breathing.startedAt;
    breathing.running = false;
    clearInterval(breathing.interval);
    breathing.interval = null;
    if (resetLabel) {
      $("#breathLabel").textContent = "Une petite pause";
      $("#breathPhaseName").textContent = "À votre rythme";
      $("#breathPhaseTime").textContent = "10 s";
    }
    renderBreathing();
  }

  $("#breathStop").addEventListener("click", () => stopBreathing(true));
  $("#breathReset").addEventListener("click", () => {
    stopBreathing(false);
    breathing.completed = 0;
    breathing.startedAt = 0;
    breathing.elapsedBefore = 0;
    breathing.phase = null;
    $("#breathCycles").textContent = "0";
    $("#breathLabel").textContent = "Prêt·e à respirer";
    $("#breathPhaseName").textContent = "Inspirez";
    $("#breathPhaseTime").textContent = "5 s";
    renderBreathing();
  });

  function formatTime(totalMinutes) {
    const normalized = ((totalMinutes % 1440) + 1440) % 1440;
    return `${String(Math.floor(normalized / 60)).padStart(2, "0")}:${String(normalized % 60).padStart(2, "0")}`;
  }

  function calculateSleepTimes(wakeValue) {
    const results = $("#sleepResults");
    results.replaceChildren();
    const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(wakeValue);
    if (!match) {
      const message = document.createElement("p");
      message.className = "empty-list";
      message.textContent = "Choisissez une heure de réveil pour afficher les estimations.";
      results.append(message);
      return;
    }
    const wakeMinutes = Number(match[1]) * 60 + Number(match[2]);
    [6, 5, 4, 3, 2, 1].forEach((cycles) => {
      const bedtime = wakeMinutes - (cycles * 90 + 15);
      const card = document.createElement("div");
      card.className = `sleep-time-card${cycles === 5 ? " recommended" : ""}`;
      if (cycles === 5) {
        const label = document.createElement("span");
        label.className = "recommended-label";
        label.textContent = "Équilibre recommandé";
        card.append(label);
      }
      const time = document.createElement("strong");
      time.textContent = formatTime(bedtime);
      const description = document.createElement("span");
      description.textContent = `${cycles} cycle${cycles > 1 ? "s" : ""} · ${formatNumber(cycles * 1.5, 1)} h de sommeil`;
      card.append(time, description);
      results.append(card);
    });
  }

  $("#wakeTime").addEventListener("input", (event) => calculateSleepTimes(event.target.value));

  // ---------------------------------------------------------
  // Citations et initialisation
  // ---------------------------------------------------------
  const QUOTES = [
    { text: "Prendre soin de soi n’est pas une récompense après avoir tout accompli. C’est le début de tout.", source: "Alice Wellness" },
    { text: "La constance tranquille produit plus de résultats que la perfection occasionnelle.", source: "Le petit rappel d’Alice" },
    { text: "Écoutez votre corps : il vous parle avec douceur, à condition de lui laisser un peu de silence.", source: "Alice Wellness" },
    { text: "Un pas, un verre d’eau, une respiration : les petits gestes tissent les grandes transformations.", source: "Le petit rappel d’Alice" },
    { text: "Votre bien-être n’est pas une course. Choisissez le rythme qui vous permet de durer.", source: "Alice Wellness" },
    { text: "Se reposer fait partie du progrès, tout autant que bouger.", source: "Le petit rappel d’Alice" },
    { text: "La bienveillance envers soi-même est une force qui apaise et qui aide à avancer.", source: "Alice Wellness" },
    { text: "Mangez avec plaisir, bougez avec joie et dormez avec régularité : l’équilibre aime la simplicité.", source: "Le petit rappel d’Alice" },
    { text: "Vous n’avez pas besoin de tout changer aujourd’hui. Commencez seulement par une habitude.", source: "Alice Wellness" },
    { text: "Prenez le temps de remarquer ce qui vous fait du bien, puis accordez-lui une place dans votre journée.", source: "Le petit rappel d’Alice" }
  ];
  let quoteIndex = 0;

  $("#newQuoteButton").addEventListener("click", () => {
    let nextIndex;
    do { nextIndex = Math.floor(Math.random() * QUOTES.length); } while (nextIndex === quoteIndex && QUOTES.length > 1);
    quoteIndex = nextIndex;
    const quote = QUOTES[quoteIndex];
    $("#dailyQuote").textContent = `« ${quote.text} »`;
    $("#quoteSource").textContent = `— ${quote.source}`;
  });

  function initialize() {
    $("#currentYear").textContent = new Date().getFullYear();
    $("#todayLabel").textContent = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());
    initializeSessionForm();
    ensureWaterDay();
    renderProfile();
    renderWater();
    renderSessions();
    renderRecipes();
    renderExercises();
    const latestBmi = state.bmiHistory[0];
    if (latestBmi) {
      $("#weightInput").value = latestBmi.weight;
      $("#heightInput").value = latestBmi.height;
      renderBmiResult(Number(latestBmi.bmi));
    } else {
      renderBmiResult(null);
    }
    renderBmiHistory();
    renderStopwatch();
    renderStopwatchControls();
    renderCountdown();
    renderBreathing();
    renderNoiseControls();
    calculateSleepTimes($("#wakeTime").value);
    showView(VIEW_HASHES[location.hash.slice(1)] || "accueil", { updateHash: false });

    window.setInterval(() => {
      if (state.water.date !== localDateKey()) renderWater();
    }, 60000);
  }

  initialize();
})();
