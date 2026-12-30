(function () {
  "use strict";

  var API = "/api";
  var THEMES = [
    { id: "sand", name: "Sand & Clay", note: "Warm, earthy and light", sw: ["#F7F1E8", "#B4593A", "#6E7F5E"] },
    { id: "forest", name: "Forest & Gold", note: "Classic and elegant", sw: ["#17342F", "#C8A15A", "#F4E1DC"] },
    { id: "ocean", name: "Ocean Calm", note: "Fresh island blues and seafoam", sw: ["#0E3B43", "#4FB3A6", "#E3F2EF"] },
    { id: "midnight", name: "Midnight Rose", note: "Dark, luxurious evening spa", sw: ["#121116", "#D9A38F", "#3A2E35"] },
    { id: "candle", name: "Candlelight", note: "Espresso and warm gold, full-screen photos", sw: ["#17110D", "#C9A063", "#362A21"] },
    { id: "emerald", name: "Emerald & Champagne", note: "Deep green and champagne gold, full-screen photos", sw: ["#0E211D", "#D6B46C", "#23413A"] },
    { id: "plum", name: "Plum & Rose Gold", note: "Aubergine and rose gold, full-screen photos", sw: ["#1B1120", "#DFA488", "#3A2840"] },
    { id: "noir", name: "Ivory Noir", note: "Black photo header, ivory page, bronze", sw: ["#0F0D0B", "#A8824A", "#F4EFE7"] }
  ];
  var DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  var WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
  var IMG_MAX = 2000, IMG_QUALITY = 0.85, VIDEO_MAX = 25 * 1024 * 1024;

  var ICON = {
    wa: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm4.5 12.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7.5-.1 1.5-.6 1.8-1.2.2-.6.2-1.1.1-1.2z"/></svg>',
    call: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>',
    more: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
    up: '<svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
    down: '<svg viewBox="0 0 24 24"><path d="M12 5v14M6 13l6 6 6-6"/></svg>',
    left: '<svg viewBox="0 0 24 24"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>',
    right: '<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    del: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>'
  };

  var S = {
    content: null, schedule: null, today: null, notify: null, mediaStore: "local", storage: "file",
    bookings: [], filter: "upcoming",
    draft: null, contentDirty: false, // business, services, salons
    week: null, weekDirty: false,
    month: null, selDay: null, day: null,
    theme: null,
    media: null, mediaDirty: false, uploading: 0
  };

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function digits(s) { return String(s || "").replace(/\D/g, ""); }
  function toMin(t) { var p = t.split(":"); return +p[0] * 60 + +p[1]; }
  function fromMin(m) { return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); }
  function short(t) { return t.replace(/^0/, "").replace(/:00$/, ""); }
  function pretty(t) { return t.replace(/^0/, ""); }
  function utc(date) { var p = date.split("-"); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); }
  function fmt(date, o) { return utc(date).toLocaleDateString("en-GB", Object.assign({ timeZone: "UTC" }, o)); }
  function addDays(date, n) { return new Date(utc(date).getTime() + n * 86400000).toISOString().slice(0, 10); }
  function addMonths(month, n) { var p = month.split("-").map(Number); return new Date(Date.UTC(p[0], p[1] - 1 + n, 1)).toISOString().slice(0, 7); }
  function setMsg(el, text, kind) { el.textContent = text || ""; el.className = "msg" + (kind ? " is-" + kind : ""); }

  function api(path, opts) {
    opts = opts || {};
    var init = { method: opts.method || "GET", headers: {}, cache: "no-store", credentials: "same-origin" };
    if (opts.body !== undefined) { init.headers["Content-Type"] = "application/json"; init.body = JSON.stringify(opts.body); }
    return fetch(API + path, init).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401 && path.indexOf("/admin/login") < 0) { showLogin(); }
        if (!r.ok) { var e = new Error(j.error || "Something went wrong (" + r.status + ")."); e.status = r.status; throw e; }
        return j;
      });
    });
  }

  /* ================= Login ================= */
  function showLogin(note) {
    $("[data-app]").hidden = true;
    $("[data-login]").hidden = false;
    if (note) setMsg($("[data-login-msg]"), note, "error");
    var pw = $("[data-login-form] [name=password]");
    if (pw) pw.focus();
  }
  $("[data-login-form]").addEventListener("submit", function (e) {
    e.preventDefault();
    var btn = e.target.querySelector("button");
    btn.disabled = true;
    api("/admin/login", { method: "POST", body: { password: e.target.password.value } })
      .then(function () { e.target.password.value = ""; setMsg($("[data-login-msg]"), ""); return load(); })
      .catch(function (err) { setMsg($("[data-login-msg]"), err.message, "error"); })
      .then(function () { btn.disabled = false; });
  });
  $("[data-logout]").addEventListener("click", function () {
    if (anyDirty() && !confirm("You have changes that aren't saved. Log out anyway?")) return;
    api("/admin/logout", { method: "POST" }).then(function () { S.contentDirty = S.weekDirty = S.mediaDirty = false; showLogin(); });
  });

  api("/admin/session").then(function (s) {
    if (!s.configured) { showLogin("The admin login isn't switched on yet: MASSAGE_ADMIN_PASSWORD needs to be set on the server."); $("[data-login-form] button").disabled = true; return; }
    if (!s.authenticated) { showLogin(); return; }
    load();
  }).catch(function () { showLogin("Can't reach the server. Check your connection and reload."); });

  function load() {
    return Promise.all([api("/admin/state"), api("/admin/bookings")]).then(function (r) {
      var st = r[0];
      S.content = st.content; S.schedule = st.schedule; S.today = st.today; S.notify = st.notify;
      S.mediaStore = st.media.store; S.storage = st.storage;
      S.bookings = r[1].bookings;
      resetDrafts();
      $("[data-login]").hidden = true;
      $("[data-app]").hidden = false;
      var banner = $("[data-banner]");
      banner.hidden = S.storage !== "file" && !window.SPA_DEMO;
      banner.textContent = window.SPA_DEMO
        ? "Preview without a server: changes are saved in this browser only, nobody else sees them, and no WhatsApp messages are sent."
        : "Test mode: bookings and settings are saved in files on this server only, not in the live database.";
      renderAll();
      route();
    }).catch(function (err) { if (err.status !== 401) alert(err.message); });
  }

  function resetDrafts() {
    S.draft = { business: clone(S.content.business), services: clone(S.content.services), salons: clone(S.content.salons) };
    S.week = { weekly: clone(S.schedule.weekly), rules: clone(S.schedule.rules), timezone: S.schedule.timezone };
    S.media = S.content.media.map(function (m) { return Object.assign({}, m, { isNew: false, preview: "" }); });
    S.theme = S.content.theme;
    S.month = S.month || S.today.slice(0, 7);
    S.contentDirty = S.weekDirty = S.mediaDirty = false;
  }

  function renderAll() {
    $("[data-biz-name]").textContent = S.content.business.name;
    renderBookings(); renderWeek(); renderRules(); renderMonth(); renderThemes(); renderThemeQuick();
    renderServices(); renderBusiness(); renderSalons(); renderMedia(); renderWhatsapp();
  }

  function anyDirty() { return S.contentDirty || S.weekDirty || S.mediaDirty || S.uploading > 0; }
  window.addEventListener("beforeunload", function (e) { if (anyDirty()) { e.preventDefault(); e.returnValue = ""; } });

  /* ================= Tabs ================= */
  var TABS = ["bookings", "availability", "themes", "treatments", "salons", "media", "whatsapp"];
  function route() {
    var tab = location.hash.slice(1);
    if (TABS.indexOf(tab) < 0) tab = "bookings";
    $$("[data-view]").forEach(function (v) { v.hidden = v.getAttribute("data-view") !== tab; });
    $$("[data-tab]").forEach(function (a) { if (a.getAttribute("data-tab") === tab) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    if (tab === "themes") requestAnimationFrame(scaleThemePreviews);
    if (tab === "bookings") refreshBookings();
    window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", route);

  /* ================= Bookings ================= */
  var ACTIVE = { confirmed: 1, done: 1, no_show: 1 };
  function isNew(b) { return b.status === "confirmed" && Date.now() - new Date(b.createdAt).getTime() < 24 * 3600 * 1000; }
  function priceNum(p) { var m = String(p || "").replace(/,/g, "").match(/\d+(\.\d+)?/); return m ? +m[0] : 0; }
  function money(n) {
    var sample = (S.content.services.find(function (s) { return /\d/.test(s.price); }) || {}).price || "";
    var prefix = (sample.match(/^[^\d]*/) || [""])[0];
    return prefix + Math.round(n).toLocaleString("en-US");
  }

  function refreshBookings() {
    api("/admin/bookings").then(function (r) { S.bookings = r.bookings; S.today = r.today; renderBookings(); renderMonth(); }).catch(function () {});
  }
  setInterval(function () { if (!$("[data-app]").hidden && document.visibilityState === "visible" && location.hash.replace("#", "") in { "": 1, bookings: 1 }) refreshBookings(); }, 60000);

  $$("[data-bk-filter] button").forEach(function (b) {
    b.addEventListener("click", function () {
      S.filter = b.getAttribute("data-f");
      $$("[data-bk-filter] button").forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
      renderBookings();
    });
  });

  function renderBookings() {
    var today = S.today, week = addDays(today, 6);
    var active = S.bookings.filter(function (b) { return ACTIVE[b.status]; });
    var todays = active.filter(function (b) { return b.date === today; });
    var thisWeek = active.filter(function (b) { return b.date >= today && b.date <= week; });
    var newOnes = S.bookings.filter(function (b) { return isNew(b) && b.date >= today; });
    var takings = thisWeek.reduce(function (n, b) { return n + priceNum(b.price); }, 0);
    $("[data-stats]").innerHTML = [
      ["Today", todays.length + (todays.length === 1 ? " client" : " clients")],
      ["Next 7 days", thisWeek.length + (thisWeek.length === 1 ? " booking" : " bookings")],
      ["Next 7 days' takings", money(takings)],
      ["New in the last day", String(newOnes.length)]
    ].map(function (s) { return '<div class="stat"><small>' + s[0] + "</small><b>" + esc(s[1]) + "</b></div>"; }).join("");
    var badge = $("[data-new-count]");
    badge.hidden = !newOnes.length;
    badge.textContent = newOnes.length + " new";

    var list = S.bookings.filter(function (b) {
      if (S.filter === "cancelled") return b.status === "cancelled";
      if (b.status === "cancelled") return false;
      return S.filter === "upcoming" ? b.date >= today : b.date < today;
    });
    if (S.filter === "past") list = list.slice().reverse();
    if (!list.length) {
      $("[data-bk-list]").innerHTML = '<p class="empty">' + (S.filter === "upcoming" ? "No upcoming bookings yet. They appear here as soon as a customer books." : S.filter === "past" ? "No past bookings in the last 30 days." : "No cancelled bookings.") + "</p>";
      return;
    }
    var groups = [], cur = null;
    list.forEach(function (b) {
      if (!cur || cur.date !== b.date) { cur = { date: b.date, items: [] }; groups.push(cur); }
      cur.items.push(b);
    });
    $("[data-bk-list]").innerHTML = groups.map(function (g) {
      var label = g.date === today ? "Today · " : g.date === addDays(today, 1) ? "Tomorrow · " : "";
      return '<div class="daygrp"><h3>' + label + esc(fmt(g.date, { weekday: "long", day: "numeric", month: "long" })) + "</h3>" + g.items.map(bookingRow).join("") + "</div>";
    }).join("");
  }

  function bookingRow(b) {
    var tags = "";
    if (isNew(b)) tags += '<span class="tag new">NEW</span>';
    if (b.status !== "confirmed") tags += '<span class="tag ' + b.status + '">' + { cancelled: "CANCELLED", done: "DONE", no_show: "NO-SHOW" }[b.status] + "</span>";
    if (b.notify === "failed") tags += '<span class="tag alert-failed" title="The WhatsApp alert for this booking could not be sent">ALERT NOT SENT</span>';
    var wa = digits(b.phone).length >= 7 ? "https://wa.me/" + digits(b.phone) + "?text=" + encodeURIComponent("Hello " + b.name.split(" ")[0] + ", this is about your " + b.serviceName + " booking on " + fmt(b.date, { weekday: "short", day: "numeric", month: "short" }) + " at " + pretty(b.time) + ". ") : "";
    var menu = b.status === "cancelled"
      ? '<button type="button" data-st="confirmed">Restore booking</button>'
      : (b.status !== "done" ? '<button type="button" data-st="done">Mark as done</button>' : '<button type="button" data-st="confirmed">Mark as not done</button>') +
        (b.status !== "no_show" ? '<button type="button" data-st="no_show">Didn\'t come</button>' : "") +
        '<button type="button" class="danger" data-st="cancelled">Cancel booking</button>';
    return '<div class="bk-row' + (isNew(b) ? " is-new" : "") + (b.status === "cancelled" || b.status === "no_show" ? " is-off" : "") + '" data-bk="' + esc(b.date + "|" + b.id) + '">' +
      '<div class="tm">' + pretty(b.time) + "<small>" + b.duration + " min</small></div>" +
      '<div class="who"><b>' + esc(b.name) + "</b>" + tags +
        "<p>" + esc(b.serviceName) + (b.price ? " · " + esc(b.price) : "") + " · " + esc(b.salonName) + " · " + esc(b.phone) + "</p>" +
        (b.note ? '<p class="note">"' + esc(b.note) + '"</p>' : "") + "</div>" +
      '<div class="acts">' +
        (wa ? '<a class="ib wa" href="' + esc(wa) + '" target="_blank" rel="noopener" aria-label="WhatsApp ' + esc(b.name) + '">' + ICON.wa + "</a>" : "") +
        '<a class="ib" href="tel:' + esc(b.phone.replace(/[^\d+]/g, "")) + '" aria-label="Call ' + esc(b.name) + '">' + ICON.call + "</a>" +
        '<span class="more"><button type="button" class="ib" data-more aria-haspopup="true" aria-expanded="false" aria-label="More for ' + esc(b.name) + '">' + ICON.more + '</button><span class="more-menu" hidden>' + menu + "</span></span>" +
      "</div></div>";
  }

  document.addEventListener("click", function (e) {
    var more = e.target.closest("[data-more]");
    $$(".more-menu").forEach(function (m) { if (!more || m !== more.nextElementSibling) { m.hidden = true; m.previousElementSibling.setAttribute("aria-expanded", "false"); } });
    if (more) {
      var menu = more.nextElementSibling;
      menu.hidden = !menu.hidden;
      more.setAttribute("aria-expanded", String(!menu.hidden));
      return;
    }
    var st = e.target.closest("[data-st]");
    if (!st) return;
    var row = st.closest("[data-bk]");
    var parts = row.getAttribute("data-bk").split("|");
    var status = st.getAttribute("data-st");
    var b = S.bookings.find(function (x) { return x.id === parts[1]; });
    if (status === "cancelled" && !confirm("Cancel " + b.name + "'s booking on " + fmt(b.date, { weekday: "short", day: "numeric", month: "short" }) + " at " + pretty(b.time) + "?\n\nThe time becomes free for others. Remember to let them know.")) return;
    api("/admin/bookings/" + parts[0] + "/" + parts[1] + "/status", { method: "POST", body: { status: status } })
      .then(function (r) {
        S.bookings = S.bookings.map(function (x) { return x.id === r.booking.id ? r.booking : x; });
        renderBookings(); renderMonth();
      })
      .catch(function (err) { alert(err.message); });
  });

  /* ================= Availability: usual week ================= */
  function timeOptions(selected, from, to) {
    var out = "", seen = false;
    for (var m = from; m <= to; m += 15) {
      var t = fromMin(m);
      if (t === selected) seen = true;
      out += '<option value="' + t + '"' + (t === selected ? " selected" : "") + ">" + pretty(t) + "</option>";
    }
    if (selected && !seen) out = '<option value="' + selected + '" selected>' + pretty(selected) + "</option>" + out;
    return out;
  }
  function salonOptions(selected) {
    return S.content.salons.map(function (s) { return '<option value="' + esc(s.id) + '"' + (s.id === selected ? " selected" : "") + ">" + esc(s.name) + "</option>"; }).join("");
  }
  function periodRow(p, attr) {
    return '<div class="per" ' + attr + ">" +
      '<select class="in" data-k="start" aria-label="From">' + timeOptions(p.start, 300, 1380) + "</select><span>to</span>" +
      '<select class="in" data-k="end" aria-label="To">' + timeOptions(p.end, 315, 1440 - 15) + "</select>" +
      (S.content.salons.length > 1 ? '<select class="in" data-k="salonId" aria-label="Salon">' + salonOptions(p.salonId) + "</select>" : "") +
      '<button type="button" class="x" data-del aria-label="Remove these hours">✕</button></div>';
  }
  function defaultPeriod(prev) {
    var salon = (prev && prev.salonId) || S.content.salons[0].id;
    if (prev) {
      var start = Math.min(toMin(prev.end) + 60, 1320);
      return { salonId: salon, start: fromMin(start), end: fromMin(Math.min(start + 240, 1425)) };
    }
    return { salonId: salon, start: "09:00", end: "18:00" };
  }

  function renderWeek() {
    $("[data-week]").innerHTML = WEEK_ORDER.map(function (d) {
      var periods = S.week.weekly[d];
      var on = periods.length > 0;
      return '<div class="wk-row" data-day="' + d + '"><b>' + DAY_NAMES[d] + "</b>" +
        '<button type="button" class="toggle" role="switch" aria-checked="' + on + '" aria-label="Working on ' + DAY_NAMES[d] + '" data-toggle></button>' +
        (on ? '<div class="periods">' + periods.map(function (p, i) { return periodRow(p, 'data-i="' + i + '"'); }).join("") +
          '<div><button type="button" class="linkish" data-add>+ Add hours</button></div></div>'
          : '<span class="off-text">Not working</span>') + "</div>";
    }).join("");
  }
  $("[data-week]").addEventListener("click", function (e) {
    var row = e.target.closest("[data-day]");
    if (!row) return;
    var d = +row.getAttribute("data-day");
    var list = S.week.weekly[d];
    if (e.target.closest("[data-toggle]")) S.week.weekly[d] = list.length ? [] : [defaultPeriod()];
    else if (e.target.closest("[data-add]")) list.push(defaultPeriod(list[list.length - 1]));
    else if (e.target.closest("[data-del]")) list.splice(+e.target.closest("[data-i]").getAttribute("data-i"), 1);
    else return;
    S.weekDirty = true;
    setMsg($("[data-week-msg]"), "Not saved yet.");
    renderWeek();
  });
  $("[data-week]").addEventListener("change", function (e) {
    var per = e.target.closest("[data-i]"), row = e.target.closest("[data-day]");
    if (!per || !row) return;
    S.week.weekly[+row.getAttribute("data-day")][+per.getAttribute("data-i")][e.target.getAttribute("data-k")] = e.target.value;
    S.weekDirty = true;
    setMsg($("[data-week-msg]"), "Not saved yet.");
  });

  var RULES = {
    buffer: [[0, "No break"], [5, "5 min"], [10, "10 min"], [15, "15 min"], [20, "20 min"], [30, "30 min"], [45, "45 min"], [60, "1 hour"]],
    minNotice: [[0, "Any time"], [30, "30 min ahead"], [60, "1 hour ahead"], [120, "2 hours ahead"], [180, "3 hours ahead"], [240, "4 hours ahead"], [720, "12 hours ahead"], [1440, "1 day ahead"], [2880, "2 days ahead"]],
    horizonDays: [[7, "1 week ahead"], [14, "2 weeks ahead"], [28, "4 weeks ahead"], [42, "6 weeks ahead"], [56, "8 weeks ahead"], [91, "3 months ahead"], [182, "6 months ahead"]],
    slotStep: [[15, "15 minutes"], [20, "20 minutes"], [30, "30 minutes"], [45, "45 minutes"], [60, "hour"]]
  };
  function renderRules() {
    Object.keys(RULES).forEach(function (k) {
      var cur = S.week.rules[k];
      var opts = RULES[k].slice();
      if (!opts.some(function (o) { return o[0] === cur; })) opts.push([cur, cur + (k === "horizonDays" ? " days" : " min")]);
      $('[data-rule="' + k + '"]').innerHTML = opts.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === cur ? " selected" : "") + ">" + o[1] + "</option>"; }).join("");
    });
    $("[data-timezone]").value = S.week.timezone;
  }
  $$("[data-rule]").forEach(function (sel) {
    sel.addEventListener("change", function () { S.week.rules[sel.getAttribute("data-rule")] = +sel.value; S.weekDirty = true; setMsg($("[data-week-msg]"), "Not saved yet."); });
  });
  $("[data-timezone]").addEventListener("input", function (e) { S.week.timezone = e.target.value.trim(); S.weekDirty = true; setMsg($("[data-week-msg]"), "Not saved yet."); });

  $("[data-save-week]").addEventListener("click", function () {
    var btn = this, msg = $("[data-week-msg]");
    btn.disabled = true;
    setMsg(msg, "Saving...");
    api("/admin/schedule", { method: "PUT", body: S.week })
      .then(function (r) {
        S.schedule = r.schedule;
        S.week = { weekly: clone(r.schedule.weekly), rules: clone(r.schedule.rules), timezone: r.schedule.timezone };
        S.weekDirty = false;
        renderWeek(); renderRules(); renderMonth();
        setMsg(msg, "Saved. Customers see the new hours now.", "ok");
      })
      .catch(function (err) { setMsg(msg, err.message, "error"); })
      .then(function () { btn.disabled = false; });
  });

  /* ================= Availability: month and single days ================= */
  function periodsFor(date) {
    var o = S.schedule.overrides[date];
    if (o) return o.mode === "off" ? [] : o.periods;
    return S.schedule.weekly[utc(date).getUTCDay()] || [];
  }
  function salonShort(id) {
    var s = S.content.salons.find(function (x) { return x.id === id; });
    return s ? s.name.replace(/\s+salon$/i, "").split(/\s+/).slice(0, 2).join(" ") : "?";
  }
  function dayLabel(date) {
    var periods = periodsFor(date);
    if (!periods.length) return S.schedule.overrides[date] ? "Day off" : "Not working";
    var multi = S.content.salons.length > 1;
    return periods.map(function (p) { return (multi ? salonShort(p.salonId) + " " : "") + short(p.start) + "–" + short(p.end); }).join(" · ");
  }

  function renderMonth() {
    if (!S.schedule) return;
    var first = S.month + "-01";
    $("[data-month-title]").textContent = fmt(first, { month: "long", year: "numeric" });
    var counts = {};
    S.bookings.forEach(function (b) { if (ACTIVE[b.status]) counts[b.date] = (counts[b.date] || 0) + 1; });
    var html = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(function (d) { return '<span class="dw">' + d + "</span>"; }).join("");
    var lead = (utc(first).getUTCDay() + 6) % 7;
    for (var i = 0; i < lead; i++) html += "<span></span>";
    for (var date = first; date.slice(0, 7) === S.month; date = addDays(date, 1)) {
      var o = S.schedule.overrides[date];
      var periods = periodsFor(date);
      var cls = o ? (o.mode === "off" ? "off" : "custom") : periods.length ? "work" : "off";
      if (date < S.today) cls += " past";
      if (date === S.selDay) cls += " sel";
      var n = counts[date] || 0;
      var blocks = (S.schedule.blocks[date] || []).length;
      html += '<button type="button" class="cell ' + cls + '" data-cell="' + date + '"' + (date < S.today ? " disabled" : "") +
        ' aria-label="' + esc(fmt(date, { weekday: "long", day: "numeric", month: "long" }) + ": " + dayLabel(date) + (n ? ", " + n + " bookings" : "")) + '">' +
        '<span class="n">' + +date.slice(8) + '</span><span class="t">' + esc(dayLabel(date)) + "</span>" +
        (blocks ? '<span class="t blk">' + blocks + " busy</span>" : "") +
        (n ? '<span class="bk"><i></i>' + n + "<span>&nbsp;booked</span></span>" : "") + "</button>";
    }
    $("[data-month]").innerHTML = html;
  }
  $("[data-m-prev]").addEventListener("click", function () { S.month = addMonths(S.month, -1); renderMonth(); });
  $("[data-m-next]").addEventListener("click", function () { S.month = addMonths(S.month, 1); renderMonth(); });
  $("[data-m-today]").addEventListener("click", function () { S.month = S.today.slice(0, 7); renderMonth(); });
  $("[data-month]").addEventListener("click", function (e) {
    var cell = e.target.closest("[data-cell]");
    if (!cell || cell.disabled) return;
    openDay(cell.getAttribute("data-cell"));
  });

  function openDay(date) {
    S.selDay = date;
    var o = S.schedule.overrides[date];
    S.day = {
      mode: o ? o.mode : "usual",
      periods: o && o.mode === "custom" ? clone(o.periods) : clone(S.schedule.weekly[utc(date).getUTCDay()] || []),
      blocks: clone(S.schedule.blocks[date] || [])
    };
    renderMonth();
    renderDay();
    $("[data-day-editor]").hidden = false;
    setMsg($("[data-day-msg]"), "");
    $("[data-day-editor]").scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function renderDay() {
    var date = S.selDay, d = S.day;
    $("[data-day-title]").textContent = fmt(date, { weekday: "long", day: "numeric", month: "long" });
    $$("[data-day-mode] button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-mode") === d.mode)); });
    var usual = S.schedule.weekly[utc(date).getUTCDay()] || [];
    var usualText = usual.length ? usual.map(function (p) { return pretty(p.start) + "–" + pretty(p.end) + (S.content.salons.length > 1 ? " at " + salonShort(p.salonId) : ""); }).join(", ") : "not working";
    $("[data-day-usual]").textContent = d.mode === "usual" ? "Usual " + DAY_NAMES[utc(date).getUTCDay()] + ": " + usualText + "." : d.mode === "off" ? "No bookings can be made on this day." : "Only these hours are bookable on this day:";
    $("[data-day-periods]").innerHTML = d.mode === "custom" ? d.periods.map(function (p, i) { return periodRow(p, 'data-i="' + i + '"'); }).join("") : "";
    $("[data-add-day-period]").hidden = d.mode !== "custom";
    $("[data-day-blocks]").innerHTML = d.blocks.map(function (b, i) {
      return '<div class="blk-row" data-i="' + i + '"><select class="in" data-k="start" aria-label="Busy from">' + timeOptions(b.start, 300, 1380) + '</select><span>to</span><select class="in" data-k="end" aria-label="Busy until">' + timeOptions(b.end, 315, 1425) + "</select>" +
        '<input class="in note-in" data-k="note" maxlength="80" placeholder="Note (only you see it)" value="' + esc(b.note) + '"><button type="button" class="x" data-del aria-label="Remove busy time">✕</button></div>';
    }).join("");
    var todays = S.bookings.filter(function (b) { return b.date === date && ACTIVE[b.status]; });
    $("[data-day-bookings]").textContent = todays.length ? "Booked: " + todays.map(function (b) { return pretty(b.time) + " " + b.name; }).join(", ") : "";
  }
  $$("[data-day-mode] button").forEach(function (b) {
    b.addEventListener("click", function () {
      S.day.mode = b.getAttribute("data-mode");
      if (S.day.mode === "custom" && !S.day.periods.length) S.day.periods = [defaultPeriod()];
      renderDay();
    });
  });
  $("[data-add-day-period]").addEventListener("click", function () { S.day.periods.push(defaultPeriod(S.day.periods[S.day.periods.length - 1])); renderDay(); });
  $("[data-add-block]").addEventListener("click", function () {
    var last = S.day.blocks[S.day.blocks.length - 1];
    var start = last ? Math.min(toMin(last.end) + 60, 1320) : 720;
    S.day.blocks.push({ id: "", start: fromMin(start), end: fromMin(start + 60), note: "" });
    renderDay();
  });
  $("[data-day-editor]").addEventListener("click", function (e) {
    var del = e.target.closest("[data-del]");
    if (!del) return;
    var i = +del.closest("[data-i]").getAttribute("data-i");
    if (del.closest("[data-day-periods]")) S.day.periods.splice(i, 1); else S.day.blocks.splice(i, 1);
    renderDay();
  });
  $("[data-day-editor]").addEventListener("change", function (e) {
    var row = e.target.closest("[data-i]");
    if (!row) return;
    var list = row.closest("[data-day-periods]") ? S.day.periods : S.day.blocks;
    list[+row.getAttribute("data-i")][e.target.getAttribute("data-k")] = e.target.value;
  });
  $("[data-day-editor]").addEventListener("input", function (e) {
    if (e.target.getAttribute("data-k") !== "note") return;
    S.day.blocks[+e.target.closest("[data-i]").getAttribute("data-i")].note = e.target.value;
  });
  $("[data-save-day]").addEventListener("click", function () {
    var btn = this, msg = $("[data-day-msg]");
    btn.disabled = true;
    setMsg(msg, "Saving...");
    api("/admin/day/" + S.selDay, { method: "PUT", body: S.day })
      .then(function (r) { S.schedule = r.schedule; renderMonth(); openDay(S.selDay); setMsg(msg, "Saved.", "ok"); })
      .catch(function (err) { setMsg(msg, err.message, "error"); })
      .then(function () { btn.disabled = false; });
  });

  /* ================= Themes ================= */
  function renderThemes() {
    $("[data-themes]").innerHTML = THEMES.map(function (t) {
      var live = t.id === S.content.theme;
      return '<div><button type="button" class="th" role="radio" aria-checked="' + (t.id === S.theme) + '" data-theme="' + t.id + '">' +
        '<div class="th-prev"><iframe src="./?preview=' + t.id + '" title="' + esc(t.name) + ' preview" tabindex="-1" loading="lazy"></iframe></div>' +
        '<div class="th-info"><span class="sw">' + t.sw.map(function (c) { return '<i style="background:' + c + '"></i>'; }).join("") + "</span>" +
        "<span><b>" + esc(t.name) + (live ? '<span class="live">LIVE NOW</span>' : "") + "</b><small>" + esc(t.note) + '</small></span><span class="radio"></span></div></button>' +
        '<p class="th-actions"><a href="./?preview=' + t.id + '" target="_blank" rel="noopener">Open full preview ↗</a></p></div>';
    }).join("");
    $$("[data-theme]").forEach(function (b) {
      b.addEventListener("click", function () { S.theme = b.getAttribute("data-theme"); renderThemes(); requestAnimationFrame(scaleThemePreviews); });
    });
    updateThemeBar();
  }
  function scaleThemePreviews() {
    $$(".th-prev").forEach(function (box) {
      var f = box.querySelector("iframe");
      if (f && box.clientWidth) f.style.transform = "scale(" + box.clientWidth / 1280 + ")";
    });
  }
  window.addEventListener("resize", scaleThemePreviews);
  function themeName(id) { return (THEMES.find(function (t) { return t.id === id; }) || {}).name || id; }
  function updateThemeBar() {
    var same = S.theme === S.content.theme;
    $("[data-theme-status]").innerHTML = same ? "<b>" + esc(themeName(S.content.theme)) + "</b> is live on the website." : "Publish to switch the website from <b>" + esc(themeName(S.content.theme)) + "</b> to <b>" + esc(themeName(S.theme)) + "</b>.";
    $("[data-publish-theme]").disabled = same;
  }
  /** Publish a theme to the website (both the Themes tab and the quick switch use this). */
  function publishTheme(id) {
    return api("/admin/theme", { method: "PUT", body: { theme: id } }).then(function (r) {
      S.content.theme = r.theme;
      S.theme = r.theme;
      renderThemes();
      renderThemeQuick();
      requestAnimationFrame(scaleThemePreviews);
      return r.theme;
    });
  }
  function liveNote(id) {
    return window.SPA_DEMO
      ? "<b>" + esc(themeName(id)) + "</b> is on the preview now (in this browser only)."
      : "<b>" + esc(themeName(id)) + "</b> is now live. Customers see it the next time they open the site.";
  }
  $("[data-publish-theme]").addEventListener("click", function () {
    var btn = this;
    btn.disabled = true;
    publishTheme(S.theme)
      .then(function (id) { $("[data-theme-status]").innerHTML = liveNote(id); })
      .catch(function (err) { alert(err.message); btn.disabled = false; });
  });

  /* ---------- Quick theme switch (top right) ---------- */
  function swatches(t) { return t.sw.map(function (c) { return '<i style="background:' + c + '"></i>'; }).join(""); }
  function renderThemeQuick() {
    var cur = THEMES.find(function (t) { return t.id === S.content.theme; }) || THEMES[0];
    $("[data-tq-sw]").innerHTML = swatches(cur);
    $("[data-tq-name]").textContent = cur.name;
    $("[data-tq-list]").innerHTML = THEMES.map(function (t) {
      var on = t.id === S.content.theme;
      return '<button type="button" class="tq-item" role="menuitemradio" aria-checked="' + on + '" data-tq-theme="' + t.id + '">' +
        '<span class="sw">' + swatches(t) + '</span><span class="tq-text"><b>' + esc(t.name) + "</b><small>" + esc(t.note) + "</small></span>" +
        '<span class="tq-check" aria-hidden="true">' + (on ? "✓" : "") + "</span></button>";
    }).join("");
  }
  var tqTimer = null;
  function tqMessage(html, kind) {
    var el = $("[data-tq-msg]");
    el.innerHTML = html;
    el.className = "tq-msg" + (kind ? " is-" + kind : "");
    el.hidden = false;
    clearTimeout(tqTimer);
    tqTimer = setTimeout(function () { el.hidden = true; }, 10000);
  }
  function openThemeMenu(open) {
    $("[data-tq-menu]").hidden = !open;
    $("[data-tq-btn]").setAttribute("aria-expanded", String(open));
    if (open) { var cur = $('[data-tq-list] [aria-checked="true"]'); (cur || $("[data-tq-list] button")).focus(); }
  }
  $("[data-tq-btn]").addEventListener("click", function () { openThemeMenu($("[data-tq-menu]").hidden); });
  $("[data-tq-more]").addEventListener("click", function () { openThemeMenu(false); });
  document.addEventListener("click", function (e) { if (!e.target.closest("[data-tq]")) openThemeMenu(false); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !$("[data-tq-menu]").hidden) { openThemeMenu(false); $("[data-tq-btn]").focus(); }
  });
  $("[data-tq-list]").addEventListener("click", function (e) {
    var item = e.target.closest("[data-tq-theme]");
    if (!item) return;
    var id = item.getAttribute("data-tq-theme"), before = S.content.theme;
    openThemeMenu(false);
    if (id === before) return;
    $("[data-tq-btn]").disabled = true;
    tqMessage("Switching to <b>" + esc(themeName(id)) + "</b>...");
    publishTheme(id)
      .then(function (live) {
        tqMessage(liveNote(live) + ' <button type="button" class="linkish" data-tq-undo="' + before + '">Undo</button>', "ok");
      })
      .catch(function (err) { tqMessage(esc(err.message), "error"); })
      .then(function () { $("[data-tq-btn]").disabled = false; });
  });
  $("[data-tq-msg]").addEventListener("click", function (e) {
    var undo = e.target.closest("[data-tq-undo]");
    if (!undo) return;
    var back = undo.getAttribute("data-tq-undo");
    publishTheme(back).then(function () { tqMessage("Back to <b>" + esc(themeName(back)) + "</b>.", "ok"); }).catch(function (err) { tqMessage(esc(err.message), "error"); });
  });

  /* ================= Treatments ================= */
  function mediaChoices(selected) {
    var opts = '<option value="">Illustration</option>';
    S.content.media.forEach(function (m, i) {
      if (m.kind === "youtube") return;
      opts += '<option value="' + esc(m.file) + '"' + (m.file === selected ? " selected" : "") + ">" + esc(m.caption || (m.kind === "image" ? "Photo " : "Video ") + (i + 1)) + "</option>";
    });
    return opts;
  }
  function thumbFor(file) {
    if (!file) return "None";
    var m = S.content.media.find(function (x) { return x.file === file; });
    if (!m) return "None";
    return m.kind === "video" ? '<video src="media/' + encodeURIComponent(file) + '#t=0.1" muted preload="metadata"></video>' : '<img src="media/' + encodeURIComponent(file) + '" alt="">';
  }
  function renderServices() {
    var list = S.draft.services;
    $("[data-services]").innerHTML = list.map(function (s, i) {
      return '<div class="item' + (s.active ? "" : " is-hidden") + '" data-i="' + i + '"><div class="item-fields">' +
        '<label class="fld">Name<input data-k="name" maxlength="80" value="' + esc(s.name) + '" placeholder="e.g. Deep tissue massage"></label>' +
        '<label class="fld">Minutes<input data-k="duration" type="number" min="10" max="480" step="5" value="' + esc(s.duration) + '"></label>' +
        '<label class="fld">Price<input data-k="price" maxlength="30" value="' + esc(s.price) + '" placeholder="e.g. Rs 1,500"></label>' +
        '<label class="fld wide">Description<textarea data-k="description" rows="2" maxlength="400">' + esc(s.description) + "</textarea></label>" +
        '<div class="fld"><span>Picture</span><div class="pick-img"><span class="thumb">' + thumbFor(s.image) + '</span><select class="in" data-k="image">' + mediaChoices(s.image) + "</select></div></div>" +
        '<label class="check"><input type="checkbox" data-k="active"' + (s.active ? " checked" : "") + "> Show on the website</label>" +
        '</div><div class="item-side">' +
        '<button type="button" class="ib" data-move="-1" aria-label="Move up"' + (i === 0 ? " disabled" : "") + ">" + ICON.up + "</button>" +
        '<button type="button" class="ib" data-move="1" aria-label="Move down"' + (i === list.length - 1 ? " disabled" : "") + ">" + ICON.down + "</button>" +
        '<button type="button" class="ib danger" data-remove aria-label="Delete treatment">' + ICON.del + "</button></div></div>";
    }).join("") || '<p class="empty">No treatments. Add one so customers can book.</p>';
  }
  function bindList(container, getList, render, msgSel) {
    container.addEventListener("input", function (e) {
      var row = e.target.closest("[data-i]"), k = e.target.getAttribute("data-k");
      if (!row || !k) return;
      var item = getList()[+row.getAttribute("data-i")];
      item[k] = e.target.type === "checkbox" ? e.target.checked : e.target.type === "number" ? +e.target.value : e.target.value;
      if (k === "active") row.classList.toggle("is-hidden", !e.target.checked);
      if (k === "image") row.querySelector(".thumb").innerHTML = thumbFor(e.target.value);
      S.contentDirty = true;
      setMsg($(msgSel), "Not saved yet.");
    });
    container.addEventListener("click", function (e) {
      var row = e.target.closest("[data-i]");
      if (!row) return;
      var list = getList(), i = +row.getAttribute("data-i");
      var mv = e.target.closest("[data-move]");
      if (mv) { var j = i + +mv.getAttribute("data-move"); var tmp = list[i]; list[i] = list[j]; list[j] = tmp; }
      else if (e.target.closest("[data-remove]")) {
        if (!confirmRemove(list, i)) return;
        list.splice(i, 1);
      } else return;
      S.contentDirty = true;
      setMsg($(msgSel), "Not saved yet.");
      render();
    });
  }
  function confirmRemove(list, i) {
    if (list === S.draft.services) return confirm("Delete " + (list[i].name || "this treatment") + "? Bookings already made stay as they are.");
    if (list.length < 2) { alert("You need at least one salon."); return false; }
    var hasHours = S.schedule.weekly.some(function (d) { return d.some(function (p) { return p.salonId === list[i].id; }); });
    return confirm("Delete " + (list[i].name || "this salon") + "?" + (hasHours ? " Its working hours will be removed too." : ""));
  }
  bindList($("[data-services]"), function () { return S.draft.services; }, renderServices, "[data-svc-msg]");
  $("[data-add-service]").addEventListener("click", function () {
    S.draft.services.push({ id: "", name: "", duration: 60, price: "", description: "", image: "", active: true });
    S.contentDirty = true;
    renderServices();
    var inputs = $$("[data-services] [data-k=name]");
    inputs[inputs.length - 1].focus();
  });

  /* ================= Salons & business ================= */
  function renderBusiness() {
    $$("[data-b]").forEach(function (el) { el.value = S.draft.business[el.getAttribute("data-b")] || ""; });
  }
  $$("[data-b]").forEach(function (el) {
    el.addEventListener("input", function () { S.draft.business[el.getAttribute("data-b")] = el.value; S.contentDirty = true; setMsg($("[data-salon-msg]"), "Not saved yet."); });
  });
  function renderSalons() {
    var list = S.draft.salons;
    $("[data-salons]").innerHTML = list.map(function (s, i) {
      return '<div class="item" data-i="' + i + '"><div class="item-fields salon-fields">' +
        '<label class="fld">Salon name<input data-k="name" maxlength="60" value="' + esc(s.name) + '" placeholder="e.g. Flacq salon"></label>' +
        '<label class="fld">Phone<input data-k="phone" type="tel" maxlength="24" value="' + esc(s.phone) + '" placeholder="Leave empty to use the main phone"></label>' +
        '<label class="fld wide">Address<textarea data-k="address" rows="2" maxlength="200">' + esc(s.address) + "</textarea></label>" +
        '<label class="fld">WhatsApp<input data-k="whatsapp" type="tel" maxlength="24" value="' + esc(s.whatsapp) + '" placeholder="Leave empty to use the main one"></label>' +
        '<label class="fld">Google Maps link (optional)<input data-k="mapUrl" maxlength="300" value="' + esc(s.mapUrl) + '" placeholder="https://maps.app.goo.gl/..."></label>' +
        '</div><div class="item-side">' +
        '<button type="button" class="ib" data-move="-1" aria-label="Move up"' + (i === 0 ? " disabled" : "") + ">" + ICON.up + "</button>" +
        '<button type="button" class="ib" data-move="1" aria-label="Move down"' + (i === list.length - 1 ? " disabled" : "") + ">" + ICON.down + "</button>" +
        '<button type="button" class="ib danger" data-remove aria-label="Delete salon">' + ICON.del + "</button></div></div>";
    }).join("");
  }
  bindList($("[data-salons]"), function () { return S.draft.salons; }, renderSalons, "[data-salon-msg]");
  $("[data-add-salon]").addEventListener("click", function () {
    S.draft.salons.push({ id: "", name: "", address: "", phone: "", whatsapp: "", mapUrl: "" });
    S.contentDirty = true;
    renderSalons();
    var inputs = $$("[data-salons] [data-k=name]");
    inputs[inputs.length - 1].focus();
  });

  $$("[data-save-content]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var msg = $(btn.getAttribute("data-save-content") === "svc" ? "[data-svc-msg]" : "[data-salon-msg]");
      var newSalon = S.draft.salons.some(function (s) { return !s.id; });
      btn.disabled = true;
      setMsg(msg, "Saving...");
      api("/admin/content", { method: "PUT", body: S.draft })
        .then(function (r) {
          S.content = r.content;
          S.draft = { business: clone(r.content.business), services: clone(r.content.services), salons: clone(r.content.salons) };
          S.contentDirty = false;
          return api("/admin/state").then(function (st) { S.schedule = st.schedule; resetWeekDraft(); });
        })
        .then(function () {
          renderAll();
          setMsg(msg, newSalon ? "Saved. Now set the new salon's hours under Availability." : "Saved. The website shows the changes now.", "ok");
        })
        .catch(function (err) { setMsg(msg, err.message, "error"); })
        .then(function () { btn.disabled = false; });
    });
  });
  function resetWeekDraft() {
    if (S.weekDirty) return;
    S.week = { weekly: clone(S.schedule.weekly), rules: clone(S.schedule.rules), timezone: S.schedule.timezone };
  }

  /* ================= Photos & videos ================= */
  function mediaUrl(m) { return m.preview || "media/" + encodeURIComponent(m.file); }
  function renderMedia() {
    var list = S.media;
    $("[data-media-empty]").hidden = list.length > 0 || S.uploading > 0;
    var html = list.map(function (m, i) {
      var thumb = m.kind === "youtube" ? '<img src="https://i.ytimg.com/vi/' + m.youtube + '/hqdefault.jpg" alt="">'
        : m.kind === "video" ? '<video src="' + mediaUrl(m) + '#t=0.1" muted preload="metadata"></video>'
        : '<img src="' + mediaUrl(m) + '" alt="">';
      return '<div class="mcard' + (m.isNew ? " is-new" : "") + '" data-i="' + i + '"><div class="mthumb">' + thumb +
        '<span class="kind">' + (m.kind === "youtube" ? "YouTube" : m.kind === "video" ? "Video" : "Photo") + (m.isNew ? " · new" : "") + '</span><span class="pos">' + (i + 1) + "</span></div>" +
        '<div class="mbody"><input class="in" data-k="caption" maxlength="120" placeholder="Caption (optional)" value="' + esc(m.caption) + '">' +
        '<div class="mrow"><label class="check"><input type="checkbox" data-k="hero"' + (m.hero ? " checked" : "") + "> Slideshow</label><span class=\"mrow-btns\">" +
        '<button type="button" class="ib" data-move="-1" aria-label="Move earlier"' + (i === 0 ? " disabled" : "") + ">" + ICON.left + "</button> " +
        '<button type="button" class="ib" data-move="1" aria-label="Move later"' + (i === list.length - 1 ? " disabled" : "") + ">" + ICON.right + "</button> " +
        '<button type="button" class="ib danger" data-remove aria-label="Delete">' + ICON.del + "</button></span></div></div></div>";
    }).join("");
    $("[data-media]").innerHTML = html;
  }
  function mediaChanged() { S.mediaDirty = true; setMsg($("[data-media-msg]"), "Not saved yet: press Save and publish."); }
  $("[data-media]").addEventListener("input", function (e) {
    var card = e.target.closest("[data-i]"), k = e.target.getAttribute("data-k");
    if (!card || !k) return;
    S.media[+card.getAttribute("data-i")][k] = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    mediaChanged();
  });
  $("[data-media]").addEventListener("click", function (e) {
    var card = e.target.closest("[data-i]");
    if (!card) return;
    var i = +card.getAttribute("data-i");
    var mv = e.target.closest("[data-move]");
    if (mv) { var j = i + +mv.getAttribute("data-move"); var t = S.media[i]; S.media[i] = S.media[j]; S.media[j] = t; }
    else if (e.target.closest("[data-remove]")) { S.media.splice(i, 1); }
    else return;
    mediaChanged();
    renderMedia();
  });

  function resizeImage(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      var url = URL.createObjectURL(file);
      img.onload = function () {
        var scale = Math.min(1, IMG_MAX / Math.max(img.naturalWidth, img.naturalHeight));
        var c = document.createElement("canvas");
        c.width = Math.round(img.naturalWidth * scale);
        c.height = Math.round(img.naturalHeight * scale);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { b ? resolve(b) : reject(new Error("Couldn't read " + file.name)); }, "image/jpeg", IMG_QUALITY);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error(file.name + " isn't a photo this browser can open.")); };
      img.src = url;
    });
  }
  function uploadBlob(blob, onProgress) {
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open("POST", API + "/admin/media/upload");
      xhr.setRequestHeader("Content-Type", blob.type || "application/octet-stream");
      xhr.upload.onprogress = function (e) { if (e.lengthComputable) onProgress(e.loaded / e.total); };
      xhr.onload = function () {
        var j = {};
        try { j = JSON.parse(xhr.responseText); } catch (e) { /* ignore */ }
        if (xhr.status === 401) { showLogin(); reject(new Error("Please log in again.")); return; }
        if (xhr.status >= 200 && xhr.status < 300) resolve(j); else reject(new Error(j.error || "Upload failed (" + xhr.status + ")."));
      };
      xhr.onerror = function () { reject(new Error("Upload failed. Check your connection.")); };
      xhr.send(blob);
    });
  }

  function addFiles(files) {
    var msg = $("[data-upload-msg]");
    setMsg(msg, "");
    if (window.SPA_DEMO) { setMsg(msg, "This is a preview without a server, so photos and videos can't be uploaded. YouTube links work.", "error"); return; }
    var heroCount = S.media.filter(function (m) { return m.hero; }).length;
    var queue = Array.prototype.slice.call(files);
    var errors = [];
    function next() {
      var file = queue.shift();
      if (!file) {
        setMsg(msg, errors.join(" "), errors.length ? "error" : "");
        if (!errors.length) setMsg($("[data-media-msg]"), "Uploaded. Press Save and publish to show them on the site.");
        return;
      }
      var isVideo = /^video\//.test(file.type) || /\.(mp4|mov|webm)$/i.test(file.name);
      if (isVideo && file.size > VIDEO_MAX) { errors.push(file.name + " is larger than 25 MB. Try a shorter clip, or add it as a YouTube link."); next(); return; }
      S.uploading++;
      var tmp = document.createElement("div");
      tmp.className = "mcard";
      tmp.setAttribute("data-uploading", "");
      tmp.innerHTML = '<div class="mthumb"></div><div class="mbody"><span class="hint">Uploading ' + esc(file.name) + '</span><div class="progress"><i></i></div></div>';
      $("[data-uploads]").appendChild(tmp);
      $("[data-media-empty]").hidden = true;
      var bar = tmp.querySelector(".progress i");
      (isVideo ? Promise.resolve(file) : resizeImage(file))
        .then(function (blob) {
          return uploadBlob(blob, function (p) { bar.style.width = Math.round(p * 100) + "%"; }).then(function (r) {
            S.media.push({ id: "", kind: r.kind, file: r.file, youtube: "", caption: "", hero: r.kind === "image" && heroCount++ < 6, isNew: true, preview: URL.createObjectURL(blob) });
            mediaChanged();
          });
        })
        .catch(function (err) { errors.push(err.message); })
        .then(function () { S.uploading--; tmp.remove(); renderMedia(); next(); });
    }
    next();
  }
  $("[data-file]").addEventListener("change", function (e) { addFiles(e.target.files); e.target.value = ""; });
  var drop = $(".add");
  ["dragenter", "dragover"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add("is-over"); }); });
  ["dragleave", "drop"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove("is-over"); }); });
  drop.addEventListener("drop", function (e) { if (e.dataTransfer && e.dataTransfer.files.length) addFiles(e.dataTransfer.files); });

  $("[data-yt-form]").addEventListener("submit", function (e) {
    e.preventDefault();
    var input = $("[data-yt]"), v = input.value.trim();
    var m = v.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/))([A-Za-z0-9_-]{11})/) || v.match(/^([A-Za-z0-9_-]{11})$/);
    if (!m) { setMsg($("[data-upload-msg]"), "That doesn't look like a YouTube link.", "error"); return; }
    S.media.push({ id: "", kind: "youtube", file: "", youtube: m[1], caption: "", hero: false, isNew: true, preview: "" });
    input.value = "";
    setMsg($("[data-upload-msg]"), "");
    mediaChanged();
    renderMedia();
  });

  $("[data-save-media]").addEventListener("click", function () {
    var btn = this, msg = $("[data-media-msg]");
    if (S.uploading) { setMsg(msg, "Wait for the uploads to finish.", "error"); return; }
    btn.disabled = true;
    setMsg(msg, "Saving...");
    var body = { media: S.media.map(function (m) { return { id: m.id, kind: m.kind, file: m.file, youtube: m.youtube, caption: m.caption, hero: m.hero }; }) };
    api("/admin/media", { method: "PUT", body: body })
      .then(function (r) {
        S.content = r.content;
        S.media = r.content.media.map(function (m) { return Object.assign({}, m, { isNew: false, preview: "" }); });
        S.mediaDirty = false;
        S.draft.services.forEach(function (s) { if (s.image && !S.content.media.some(function (m) { return m.file === s.image; })) s.image = ""; });
        renderMedia(); renderServices();
        setMsg(msg, "Published. They're on the website now.", "ok");
      })
      .catch(function (err) { setMsg(msg, err.message, "error"); })
      .then(function () { btn.disabled = false; });
  });

  /* ================= WhatsApp ================= */
  function renderWhatsapp() {
    var f = $("[data-wa-form]");
    f.number.value = S.notify.number || "";
    f.key.value = "";
    f.key.placeholder = S.notify.hasKey ? "Saved (type a new one to change it)" : "e.g. 123456";
    $("[data-wa-state]").textContent = S.notify.number && S.notify.hasKey ? "Alerts are on: new bookings are sent to " + S.notify.number + "." : "Alerts are off until both are saved.";
  }
  $("[data-wa-form]").addEventListener("submit", function (e) {
    e.preventDefault();
    var f = e.target, msg = $("[data-wa-msg]");
    setMsg(msg, "Saving...");
    api("/admin/notify", { method: "PUT", body: { number: f.number.value.trim(), key: f.key.value.trim() } })
      .then(function (r) { S.notify = r.notify; renderWhatsapp(); setMsg(msg, "Saved. Now send a test message.", "ok"); })
      .catch(function (err) { setMsg(msg, err.message, "error"); });
  });
  $("[data-wa-test]").addEventListener("click", function () {
    var btn = this, msg = $("[data-wa-msg]");
    btn.disabled = true;
    setMsg(msg, "Sending...");
    api("/admin/notify/test", { method: "POST" })
      .then(function () { setMsg(msg, "Sent. Check WhatsApp on your phone.", "ok"); })
      .catch(function (err) { setMsg(msg, err.message, "error"); })
      .then(function () { btn.disabled = false; });
  });
})();
