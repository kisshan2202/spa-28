(function () {
  "use strict";

  var API = "/api";
  var THEMES = ["sand", "forest", "ocean", "midnight", "candle", "emerald", "plum", "noir"];
  var ART_SCENES = ["cupping", "stones", "candles", "oil", "leaves", "hands"];
  var CARD_SCENES = ["oil", "hands", "cupping", "stones", "leaves", "candles"];
  var DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var WA_ICON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7.5-.1 1.5-.6 1.8-1.2.2-.6.2-1.1.1-1.2l-.4-.3z"/></svg>';
  var PLAY = '<span class="play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" fill="currentColor"/></svg></span>';

  var site = null;
  var fullHero = false; // photo-led themes: full-screen slideshow at the top
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function digits(s) { return String(s || "").replace(/\D/g, ""); }
  function waLink(number, text) {
    var d = digits(number);
    return d.length >= 7 ? "https://wa.me/" + d + (text ? "?text=" + encodeURIComponent(text) : "") : "";
  }
  function toMin(t) { var p = t.split(":"); return +p[0] * 60 + +p[1]; }
  function prettyTime(t) { return t.replace(/^0/, ""); }
  function utcDate(date) { var p = date.split("-"); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); }
  function fmtDate(date, opts) { return utcDate(date).toLocaleDateString("en-GB", Object.assign({ timeZone: "UTC" }, opts)); }
  function addDays(date, n) { return new Date(utcDate(date).getTime() + n * 86400000).toISOString().slice(0, 10); }
  function mediaSrc(m) { return "media/" + encodeURIComponent(m.file); }
  function ytThumb(id) { return "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg"; }

  /* ================= Load ================= */
  fetch(API + "/site", { cache: "no-store" })
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(function (data) {
      site = data;
      applyTheme();
      renderText();
      renderSlides();
      renderServices();
      renderGallery();
      renderSalons();
      initBooking();
      document.body.classList.remove("is-loading");
    })
    .catch(function (err) {
      console.error(err);
      document.body.classList.remove("is-loading");
      $("[data-load-err]").hidden = false;
    });

  function applyTheme() {
    var preview = (/[?&]preview=(\w+)/.exec(location.search) || [])[1];
    var theme = THEMES.indexOf(preview) >= 0 ? preview : site.theme;
    document.documentElement.className = "t-" + theme;
    // Photo-led themes set --hero: full for a full-screen photo slideshow at the top.
    fullHero = getComputedStyle(document.documentElement).getPropertyValue("--hero").trim() === "full";
    document.documentElement.classList.toggle("hero-full", fullHero);
    if (!preview) { try { localStorage.setItem("massage-theme", theme); } catch (e) { /* private mode */ } }
    var meta = $('meta[name="theme-color"]');
    var color = getComputedStyle(document.documentElement).getPropertyValue("--brand").trim();
    if (meta && color) meta.setAttribute("content", color);
  }

  /* ================= Text, contact links, footer ================= */
  function openDaysLabel() {
    var on = site.weekly.map(function (p) { return p.length > 0; });
    var order = [1, 2, 3, 4, 5, 6, 0];
    var days = order.filter(function (d) { return on[d]; });
    if (!days.length) return "";
    if (days.length === 7) return "7 days";
    // A single run like Mon–Sat reads best; otherwise just count the days.
    var first = order.indexOf(days[0]), last = order.indexOf(days[days.length - 1]);
    if (last - first + 1 === days.length && days.length > 2) return DAY_SHORT[days[0]] + "–" + DAY_SHORT[days[days.length - 1]];
    return days.length + (days.length === 1 ? " day" : " days") + " a week";
  }

  function renderText() {
    var b = site.business;
    $$("[data-name]").forEach(function (el) { el.textContent = b.name; });
    $("[data-tagline]").textContent = b.tagline;
    document.title = b.name + (b.tagline ? " | " + b.tagline : "") + " | Book online";
    $("[data-eyebrow]").textContent = site.services.slice(0, 3).map(function (s) { return s.name.replace(/ (massage|therapy)$/i, ""); }).join(" · ");
    $("[data-headline]").textContent = b.headline;
    $("[data-headline-accent]").textContent = b.headlineAccent;
    $("[data-intro]").textContent = b.intro;

    var facts = [[site.services.length, site.services.length === 1 ? "treatment" : "treatments"], [site.salons.length, site.salons.length === 1 ? "salon" : "salons"]];
    var open = openDaysLabel();
    if (open) facts.push([open, "open"]);
    $("[data-facts]").innerHTML = facts.map(function (f) { return "<div><b>" + esc(f[0]) + "</b>" + esc(f[1]) + "</div>"; }).join("");

    var wa = waLink(b.whatsapp, "Hello " + b.name + ", I have a question about a massage.");
    $$("[data-wa-link]").forEach(function (a) {
      if (!wa) { a.hidden = true; return; }
      a.href = wa;
      a.hidden = false;
      if (!a.textContent.trim()) a.innerHTML = WA_ICON;
    });

    var bits = [];
    if (b.tagline) bits.push("<p>" + esc(b.tagline) + (site.salons.length ? " · " + site.salons.map(function (s) { return esc(s.name); }).join(", ") : "") + "</p>");
    var contact = [];
    if (b.phone) contact.push('<a href="tel:' + esc(b.phone.replace(/[^\d+]/g, "")) + '">' + esc(b.phone) + "</a>");
    if (b.email) contact.push('<a href="mailto:' + esc(b.email) + '">' + esc(b.email) + "</a>");
    if (b.facebook) contact.push('<a href="' + esc(b.facebook) + '" target="_blank" rel="noopener">Facebook</a>');
    if (b.instagram) contact.push('<a href="' + esc(b.instagram) + '" target="_blank" rel="noopener">Instagram</a>');
    if (contact.length) bits.push("<p>" + contact.join(" · ") + "</p>");
    $("[data-footer]").innerHTML = bits.join("");
  }

  /* ================= Slideshow ================= */
  var slides = [], slideItems = [], active = 0, timer = null, hovering = false;

  function renderSlides() {
    var media = site.media.filter(function (m) { return m.hero; });
    if (!media.length) media = site.media.filter(function (m) { return m.kind !== "youtube"; }).slice(0, 8);
    slideItems = media.length
      ? media.map(function (m) { return { media: m }; })
      : ART_SCENES.map(function (s) { return { art: s }; });

    var wrap = $("[data-slides]");
    var dots = $("[data-dots]");
    wrap.innerHTML = "";
    dots.innerHTML = "";
    slideItems.forEach(function (it, i) {
      var el = document.createElement("button");
      el.type = "button";
      el.className = "slide";
      el.setAttribute("aria-roledescription", "slide");
      if (it.art) {
        el.innerHTML = ART.get(it.art);
        el.setAttribute("aria-label", "Illustration " + (i + 1));
      } else {
        var m = it.media;
        el.setAttribute("aria-label", (m.caption || (m.kind === "image" ? "Photo " : "Video ") + (i + 1)) + ". Open full screen");
        if (m.kind === "image") el.innerHTML = '<img src="' + mediaSrc(m) + '" alt=""' + (i > 1 ? ' loading="lazy"' : "") + ">";
        else if (m.kind === "video") el.innerHTML = '<video src="' + mediaSrc(m) + '#t=0.1" muted loop playsinline preload="metadata"></video>';
        else el.innerHTML = '<img src="' + ytThumb(m.youtube) + '" alt="">' + PLAY;
      }
      el.addEventListener("click", function () {
        if (i !== active) { go(i); return; }
        if (it.media) openLightbox(site.media.indexOf(it.media));
      });
      wrap.appendChild(el);
      slides.push(el);
      var d = document.createElement("button");
      d.type = "button";
      d.setAttribute("aria-label", "Show " + (i + 1) + " of " + slideItems.length);
      d.addEventListener("click", function () { go(i); });
      dots.appendChild(d);
    });
    var single = slideItems.length < 2;
    $("[data-prev]").hidden = $("[data-next]").hidden = dots.hidden = single;
    $("[data-prev]").addEventListener("click", function () { go(active - 1); });
    $("[data-next]").addEventListener("click", function () { go(active + 1); });

    var stage = $(".stage");
    stage.addEventListener("mouseenter", function () { hovering = true; });
    stage.addEventListener("mouseleave", function () { hovering = false; });
    var startX = null;
    stage.addEventListener("pointerdown", function (e) { startX = e.clientX; });
    stage.addEventListener("pointerup", function (e) {
      if (startX == null) return;
      var dx = e.clientX - startX;
      startX = null;
      if (Math.abs(dx) > 40) go(active + (dx < 0 ? 1 : -1));
    });
    window.addEventListener("resize", layoutSlides);
    layoutSlides();
    if (!reduceMotion && !single) timer = setInterval(function () { if (!hovering && document.visibilityState === "visible" && !lbOpen) go(active + 1); }, 5500);
  }

  function go(i) {
    var n = slideItems.length;
    active = ((i % n) + n) % n;
    layoutSlides();
  }

  function layoutSlides() {
    var n = slideItems.length;
    var stageW = $(".stage").clientWidth;
    var shift = Math.min(250, stageW * 0.38);
    slides.forEach(function (el, i) {
      var off = i - active;
      if (n > 2) { if (off > n / 2) off -= n; if (off < -n / 2) off += n; }
      var abs = Math.abs(off);
      el.classList.toggle("is-active", off === 0);
      if (fullHero) {
        // Full-screen photos cross-fade in place.
        el.style.transform = "none";
        el.style.opacity = abs === 0 ? "1" : "0";
        el.style.zIndex = abs === 0 ? "3" : "2";
        el.style.pointerEvents = abs === 0 ? "" : "none";
        el.tabIndex = abs === 0 ? 0 : -1;
      } else {
        el.style.transform = off === 0 ? "none" : "translateX(" + off * shift + "px) translateY(45px) scale(.72)";
        el.style.opacity = abs === 0 ? "1" : abs === 1 ? ".55" : "0";
        el.style.zIndex = String(3 - abs);
        el.style.pointerEvents = abs > 1 ? "none" : "";
        el.tabIndex = abs > 1 ? -1 : 0;
      }
      var v = el.querySelector("video");
      if (v) { if (off === 0 && !reduceMotion) { var p = v.play(); if (p && p.catch) p.catch(function () {}); } else v.pause(); }
    });
    var it = slideItems[active];
    $("[data-slide-caption]").textContent = it && it.media ? it.media.caption : "";
    $$("[data-dots] button").forEach(function (d, i) { d.setAttribute("aria-current", i === active ? "true" : "false"); });
  }

  /* ================= Treatments ================= */
  function renderServices() {
    var byFile = {};
    site.media.forEach(function (m) { if (m.file) byFile[m.file] = m; });
    $("[data-services]").innerHTML = site.services.map(function (s, i) {
      var img = s.image && byFile[s.image]
        ? (byFile[s.image].kind === "video"
          ? '<video src="media/' + encodeURIComponent(s.image) + '#t=0.1" muted playsinline preload="metadata"></video>'
          : '<img src="media/' + encodeURIComponent(s.image) + '" alt="" loading="lazy">')
        : ART.get(CARD_SCENES[i % CARD_SCENES.length]);
      return '<article class="card"><div class="card-img">' + img + '</div><div class="card-body">' +
        "<h3>" + esc(s.name) + '</h3><div class="meta"><span class="pill">' + s.duration + " min</span>" +
        (s.price ? '<span class="price">' + esc(s.price) + "</span>" : "") + "</div>" +
        (s.description ? "<p>" + esc(s.description) + "</p>" : "<p></p>") +
        '<button type="button" class="link" data-book-svc="' + esc(s.id) + '">Book this →</button></div></article>';
    }).join("") || '<p class="empty-times">Treatments are coming soon.</p>';
    $$("[data-book-svc]").forEach(function (b) {
      b.addEventListener("click", function () {
        selectService(b.getAttribute("data-book-svc"));
        $("#book").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
      });
    });
  }

  /* ================= Gallery ================= */
  function renderGallery() {
    var media = site.media;
    var section = $("#gallery");
    $$("[data-gallery-link]").forEach(function (a) { a.hidden = !media.length; });
    if (!media.length) { section.hidden = true; return; }
    section.hidden = false;
    var pattern = media.length > 4 ? ["tall", "wide", "", "tall", "", "", "wide", "", ""] : [];
    $("[data-gallery]").innerHTML = media.map(function (m, i) {
      var size = pattern.length ? pattern[i % pattern.length] : "";
      var inner = m.kind === "image" ? '<img src="' + mediaSrc(m) + '" alt="" loading="lazy">'
        : m.kind === "video" ? '<video src="' + mediaSrc(m) + '#t=0.1" muted playsinline preload="metadata"></video>' + PLAY
        : '<img src="' + ytThumb(m.youtube) + '" alt="" loading="lazy">' + PLAY;
      var label = m.caption || (m.kind === "image" ? "Photo " : "Video ") + (i + 1);
      return '<button type="button" class="tile ' + size + '" data-open="' + i + '" aria-label="' + esc(label) + '">' + inner +
        (m.caption ? '<span class="tile-cap">' + esc(m.caption) + "</span>" : "") + "</button>";
    }).join("");
    $$("[data-open]").forEach(function (b) {
      b.addEventListener("click", function () { openLightbox(+b.getAttribute("data-open")); });
    });
  }

  /* ================= Lightbox ================= */
  var lb = $("[data-lightbox]"), lbIndex = 0, lbOpen = false, lbReturn = null;
  function openLightbox(i) {
    if (i < 0 || !site.media.length) return;
    lbReturn = document.activeElement;
    lbOpen = true;
    lb.hidden = false;
    document.body.style.overflow = "hidden";
    showLightbox(i);
    $("[data-lb-close]").focus();
  }
  function showLightbox(i) {
    var n = site.media.length;
    lbIndex = ((i % n) + n) % n;
    var m = site.media[lbIndex];
    var stage = $("[data-lb-stage]");
    stage.innerHTML = m.kind === "image" ? '<img src="' + mediaSrc(m) + '" alt="' + esc(m.caption) + '">'
      : m.kind === "video" ? '<video src="' + mediaSrc(m) + '" controls autoplay playsinline></video>'
      : '<iframe src="https://www.youtube-nocookie.com/embed/' + m.youtube + '?autoplay=1&rel=0" title="' + esc(m.caption || "Video") + '" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>';
    $("[data-lb-cap]").textContent = m.caption || "";
    $("[data-lb-prev]").hidden = $("[data-lb-next]").hidden = n < 2;
  }
  function closeLightbox() {
    lbOpen = false;
    lb.hidden = true;
    $("[data-lb-stage]").innerHTML = "";
    document.body.style.overflow = "";
    if (lbReturn && lbReturn.focus) lbReturn.focus();
  }
  $("[data-lb-close]").addEventListener("click", closeLightbox);
  $("[data-lb-prev]").addEventListener("click", function () { showLightbox(lbIndex - 1); });
  $("[data-lb-next]").addEventListener("click", function () { showLightbox(lbIndex + 1); });
  lb.addEventListener("click", function (e) { if (e.target === lb || e.target === $("[data-lb-stage]")) closeLightbox(); });
  document.addEventListener("keydown", function (e) {
    if (!lbOpen) return;
    if (e.key === "Escape") closeLightbox();
    if (e.key === "ArrowLeft") showLightbox(lbIndex - 1);
    if (e.key === "ArrowRight") showLightbox(lbIndex + 1);
  });

  /* ================= Salons ================= */
  function hoursFor(salonId) {
    // Group days that have the same hours at this salon: "Mon, Wed, Fri  9:00 – 18:00"
    var groups = [];
    [1, 2, 3, 4, 5, 6, 0].forEach(function (d) {
      var spans = site.weekly[d].filter(function (p) { return p.salonId === salonId; })
        .map(function (p) { return prettyTime(p.start) + " – " + prettyTime(p.end); }).join(", ");
      if (!spans) return;
      var g = groups.find(function (x) { return x.spans === spans; });
      if (g) g.days.push(d); else groups.push({ spans: spans, days: [d] });
    });
    var order = [1, 2, 3, 4, 5, 6, 0];
    return groups.map(function (g) {
      var idx = g.days.map(function (d) { return order.indexOf(d); });
      var run = idx.length > 2 && idx[idx.length - 1] - idx[0] === idx.length - 1;
      var label = run ? DAY_SHORT[g.days[0]] + "–" + DAY_SHORT[g.days[g.days.length - 1]] : g.days.map(function (d) { return DAY_SHORT[d]; }).join(", ");
      return "<dt>" + label + "</dt><dd>" + g.spans + "</dd>";
    }).join("");
  }
  function directionsUrl(s) {
    return s.mapUrl || (s.address ? "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(s.name + ", " + s.address) : "");
  }
  function mapArt(i) {
    return '<svg viewBox="0 0 210 220" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
      '<rect width="210" height="220" style="fill:var(--soft)"/>' +
      '<path d="M-10 60 L220 30 M-10 150 L220 180 M60 -10 L90 230 M150 -10 L130 230" style="stroke:var(--surface)" stroke-width="12"/>' +
      '<path d="M-10 105 L220 100" style="stroke:var(--surface)" stroke-width="6"/>' +
      '<rect x="100" y="120" width="40" height="40" rx="4" style="fill:var(--i1)" opacity=".18"/>' +
      '<rect x="10" y="70" width="40" height="70" rx="4" style="fill:var(--i1)" opacity=".12"/>' +
      '<g transform="translate(' + (i % 2 ? 98 : 112) + ' 100)"><path d="M0 -30 C-16 -30 -22 -18 -22 -10 C-22 6 0 22 0 22 C0 22 22 6 22 -10 C22 -18 16 -30 0 -30Z" style="fill:var(--accent)"/><circle cy="-11" r="7" style="fill:var(--surface)"/></g></svg>';
  }
  function renderSalons() {
    var b = site.business;
    var words = ["", "One place", "Two places", "Three places", "Four places", "Five places"];
    $("[data-salons-title]").textContent = site.salons.length > 1 ? (words[site.salons.length] || site.salons.length + " places") + " to find us" : "Where to find us";
    $("[data-salons]").innerHTML = site.salons.map(function (s, i) {
      var phone = s.phone || b.phone;
      var wa = waLink(s.whatsapp || b.whatsapp, "Hello, I have a question about the " + s.name + ".");
      var dir = directionsUrl(s);
      var hours = hoursFor(s.id);
      return '<article class="loc"><div class="map">' + mapArt(i) + '</div><div class="loc-body">' +
        "<h3>" + esc(s.name) + "</h3>" + (s.address ? '<p class="addr">' + esc(s.address) + "</p>" : "") +
        (phone ? '<p class="phone"><a href="tel:' + esc(phone.replace(/[^\d+]/g, "")) + '">' + esc(phone) + "</a></p>" : "") +
        (hours ? '<dl class="hours">' + hours + "</dl>" : "") +
        '<div class="loc-btns">' +
          (phone ? '<a class="btn btn-accent" href="tel:' + esc(phone.replace(/[^\d+]/g, "")) + '">Call</a>' : "") +
          (wa ? '<a class="btn btn-quiet" href="' + esc(wa) + '" target="_blank" rel="noopener">WhatsApp</a>' : "") +
          (dir ? '<a class="btn btn-quiet" href="' + esc(dir) + '" target="_blank" rel="noopener">Directions</a>' : "") +
          '<a class="btn btn-quiet" href="#book" data-book-salon="' + esc(s.id) + '">Book here</a>' +
        "</div></div></article>";
    }).join("");
    $$("[data-book-salon]").forEach(function (a) {
      a.addEventListener("click", function () { selectSalon(a.getAttribute("data-book-salon")); });
    });
  }

  /* ================= Booking ================= */
  var bk = { svc: null, salon: null, month: null, date: null, time: null, cache: {}, req: 0, autoAdvanced: false, last: null };

  function svcById(id) { return site.services.find(function (s) { return s.id === id; }); }
  function salonById(id) { return site.salons.find(function (s) { return s.id === id; }); }
  function monthOf(date) { return date.slice(0, 7); }
  function addMonths(month, n) {
    var p = month.split("-").map(Number);
    var d = new Date(Date.UTC(p[0], p[1] - 1 + n, 1));
    return d.toISOString().slice(0, 7);
  }
  function lastBookable() { return addDays(site.today, site.horizonDays); }

  function initBooking() {
    if (!site.services.length) { $("[data-booker]").innerHTML = '<p class="empty-times">Online booking opens soon. Please contact us to book.</p>'; return; }
    $("[data-salon-wrap]").hidden = site.salons.length < 2;
    bk.month = monthOf(site.today);
    bk.svc = site.services[0].id;
    bk.salon = site.salons[0].id;
    renderOptions();
    loadMonth();

    $("[data-month-prev]").addEventListener("click", function () { bk.month = addMonths(bk.month, -1); bk.date = null; bk.time = null; loadMonth(); });
    $("[data-month-next]").addEventListener("click", function () { bk.month = addMonths(bk.month, 1); bk.date = null; bk.time = null; loadMonth(); });
    $("[data-continue]").addEventListener("click", showDetails);
    $("[data-back]").addEventListener("click", function () { showStep("pick"); });
    $("[data-step=details]").addEventListener("submit", submitBooking);
    $("[data-again]").addEventListener("click", function () {
      bk.cache = {}; bk.date = null; bk.time = null; bk.month = monthOf(site.today);
      showStep("pick"); loadMonth();
    });
    $("[data-ics]").addEventListener("click", downloadIcs);

    try {
      var saved = JSON.parse(localStorage.getItem("massage-contact") || "null");
      if (saved) { $("[name=name]").value = saved.name || ""; $("[name=phone]").value = saved.phone || ""; }
    } catch (e) { /* ignore */ }
  }

  function renderOptions() {
    $("[data-svc-opts]").innerHTML = site.services.map(function (s) {
      return '<button type="button" class="opt" role="radio" aria-checked="' + (s.id === bk.svc) + '" data-svc="' + esc(s.id) + '"><span>' + esc(s.name) + "</span><small>" + s.duration + " min" + (s.price ? " · " + esc(s.price) : "") + "</small></button>";
    }).join("");
    $("[data-salon-opts]").innerHTML = site.salons.map(function (s) {
      return '<button type="button" class="opt" role="radio" aria-checked="' + (s.id === bk.salon) + '" data-salon="' + esc(s.id) + '"><span>' + esc(s.name) + "</span><small>" + esc((s.address || "").split(",")[0]) + "</small></button>";
    }).join("");
    $$("[data-svc]").forEach(function (b) { b.addEventListener("click", function () { selectService(b.getAttribute("data-svc")); }); });
    $$("[data-salon]").forEach(function (b) { b.addEventListener("click", function () { selectSalon(b.getAttribute("data-salon")); }); });
  }

  function selectService(id) {
    if (!svcById(id)) return;
    bk.svc = id;
    afterChoiceChange();
  }
  function selectSalon(id) {
    if (!salonById(id)) return;
    bk.salon = id;
    afterChoiceChange();
  }
  function afterChoiceChange() {
    bk.time = null;
    bk.autoAdvanced = false;
    renderOptions();
    showStep("pick");
    loadMonth();
  }

  function loadMonth() {
    var key = bk.svc + "|" + bk.salon + "|" + bk.month;
    var first = bk.month + "-01";
    var from = first < site.today ? site.today : first;
    var last = addDays(addMonths(bk.month, 1) + "-01", -1);
    var days = Math.round((utcDate(last) - utcDate(from)) / 86400000) + 1;
    renderCalendar(null);
    if (from > lastBookable() || days < 1) { renderCalendar({}); return; }
    if (bk.cache[key]) { renderCalendar(bk.cache[key]); return; }
    var ticket = ++bk.req;
    $("[data-cal]").classList.add("is-busy");
    fetch(API + "/availability?service=" + encodeURIComponent(bk.svc) + "&salon=" + encodeURIComponent(bk.salon) + "&from=" + from + "&days=" + days, { cache: "no-store" })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "HTTP " + r.status); return j; }); })
      .then(function (j) {
        var map = {};
        j.days.forEach(function (d) { if (d.times.length) map[d.date] = d.times; });
        bk.cache[key] = map;
        if (ticket !== bk.req) return;
        $("[data-cal]").classList.remove("is-busy");
        // Nothing free this month? Show next month once, if bookable.
        if (!Object.keys(map).length && !bk.autoAdvanced && addMonths(bk.month, 1) + "-01" <= lastBookable()) {
          bk.autoAdvanced = true;
          bk.month = addMonths(bk.month, 1);
          loadMonth();
          return;
        }
        renderCalendar(map);
      })
      .catch(function (err) {
        if (ticket !== bk.req) return;
        $("[data-cal]").classList.remove("is-busy");
        $("[data-cal-note]").textContent = "Couldn't load free times. " + err.message;
      });
  }

  function renderCalendar(map) {
    var first = bk.month + "-01";
    $("[data-month-label]").textContent = fmtDate(first, { month: "long", year: "numeric" });
    $("[data-month-prev]").disabled = bk.month <= monthOf(site.today);
    $("[data-month-next]").disabled = addMonths(bk.month, 1) + "-01" > lastBookable();
    var html = ["M", "T", "W", "T", "F", "S", "S"].map(function (d) { return '<span class="dow" aria-hidden="true">' + d + "</span>"; }).join("");
    var lead = (utcDate(first).getUTCDay() + 6) % 7;
    for (var i = 0; i < lead; i++) html += "<span></span>";
    var date = first;
    var available = map ? Object.keys(map).sort() : [];
    if (map && (!bk.date || !map[bk.date])) { bk.date = available[0] || null; bk.time = null; }
    while (monthOf(date) === bk.month) {
      var ok = map && map[date];
      var n = +date.slice(8);
      var label = fmtDate(date, { weekday: "long", day: "numeric", month: "long" }) + (ok ? ", " + map[date].length + " free times" : ", no free times");
      html += ok
        ? '<button type="button" class="d ok' + (date === bk.date ? " sel" : "") + '" data-date="' + date + '" aria-label="' + label + '" aria-pressed="' + (date === bk.date) + '">' + n + "</button>"
        : '<span class="d no" aria-label="' + label + '">' + n + "</span>";
      date = addDays(date, 1);
    }
    var cal = $("[data-cal]");
    cal.innerHTML = html;
    $$("[data-date]", cal).forEach(function (b) {
      b.addEventListener("click", function () { bk.date = b.getAttribute("data-date"); bk.time = null; renderCalendar(map); });
    });
    $("[data-cal-note]").textContent = !map ? "Loading free times..." : available.length ? "" : "No free times this month." + ($("[data-month-next]").disabled ? "" : " Try the next month.");
    renderTimes(map);
  }

  function renderTimes(map) {
    var box = $("[data-times]");
    var times = map && bk.date ? map[bk.date] || [] : [];
    $("[data-time-label]").textContent = bk.date ? "· " + fmtDate(bk.date, { weekday: "short", day: "numeric", month: "short" }) : "";
    if (!map) { box.innerHTML = ""; }
    else if (!times.length) { box.innerHTML = '<p class="empty-times">Choose a highlighted day to see the free times.</p>'; }
    else {
      var groups = [["Morning", 0, 720], ["Afternoon", 720, 1020], ["Evening", 1020, 1440]];
      box.innerHTML = groups.map(function (g) {
        var list = times.filter(function (t) { return toMin(t) >= g[1] && toMin(t) < g[2]; });
        if (!list.length) return "";
        return '<p class="group">' + g[0] + '</p><div class="slots">' + list.map(function (t) {
          return '<button type="button" class="slot" data-time="' + t + '" aria-pressed="' + (t === bk.time) + '">' + prettyTime(t) + "</button>";
        }).join("") + "</div>";
      }).join("");
      $$("[data-time]", box).forEach(function (b) {
        b.addEventListener("click", function () { bk.time = b.getAttribute("data-time"); renderTimes(map); });
      });
    }
    var btn = $("[data-continue]");
    btn.disabled = !bk.time;
    btn.textContent = bk.time ? "Continue · " + fmtDate(bk.date, { weekday: "short", day: "numeric", month: "short" }) + ", " + prettyTime(bk.time) : "Continue";
  }

  function endTime(time, duration) {
    var m = toMin(time) + duration;
    return Math.floor(m / 60) + ":" + String(m % 60).padStart(2, "0");
  }

  function showStep(step) {
    ["pick", "details", "done"].forEach(function (s) { $("[data-step=" + s + "]").hidden = s !== step; });
  }

  function showDetails() {
    var s = svcById(bk.svc), salon = salonById(bk.salon);
    if (!s || !salon || !bk.date || !bk.time) return;
    $("[data-summary]").innerHTML =
      "<dt>Treatment</dt><dd>" + esc(s.name) + ", " + s.duration + " min</dd>" +
      "<dt>When</dt><dd>" + esc(fmtDate(bk.date, { weekday: "long", day: "numeric", month: "long" })) + ", " + prettyTime(bk.time) + " – " + endTime(bk.time, s.duration) + "</dd>" +
      "<dt>Where</dt><dd>" + esc(salon.name) + (salon.address ? "<br>" + esc(salon.address) : "") + "</dd>" +
      (s.price ? "<dt>Price</dt><dd>" + esc(s.price) + ", pay at the salon</dd>" : "");
    $("[data-form-err]").textContent = "";
    showStep("details");
    $("[data-booker]").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    var name = $("[name=name]");
    setTimeout(function () { (name.value ? $("[name=phone]") : name).focus({ preventScroll: true }); }, reduceMotion ? 0 : 350);
  }

  function submitBooking(e) {
    e.preventDefault();
    var form = e.target;
    var fName = form.elements.namedItem("name"); // form.name is the form's own name, not the field
    var err = $("[data-form-err]");
    var name = fName.value.trim(), phone = form.phone.value.trim();
    fName.setAttribute("aria-invalid", String(!name));
    var phoneOk = /^\+?[0-9][0-9 ()-]{5,22}$/.test(phone) && digits(phone).length >= 7;
    form.phone.setAttribute("aria-invalid", String(!phoneOk));
    if (!name) { err.textContent = "Please enter your name."; fName.focus(); return; }
    if (!phoneOk) { err.textContent = "Please enter your WhatsApp number with the country code, e.g. +230 5712 3456."; form.phone.focus(); return; }
    err.textContent = "";
    var btn = $("[data-confirm]");
    btn.disabled = true;
    btn.textContent = "Booking...";
    fetch(API + "/bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ serviceId: bk.svc, salonId: bk.salon, date: bk.date, time: bk.time, name: name, phone: phone, note: form.note.value.trim(), website: form.website.value })
    })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, status: r.status, j: j }; }); })
      .then(function (res) {
        if (!res.ok) {
          err.textContent = res.j.error || "Something went wrong. Please try again.";
          if (res.status === 409) {
            // Someone took the time: refresh free times.
            bk.cache = {}; bk.time = null;
            setTimeout(function () { showStep("pick"); loadMonth(); }, 2200);
          }
          return;
        }
        try { localStorage.setItem("massage-contact", JSON.stringify({ name: name, phone: phone })); } catch (e2) { /* ignore */ }
        form.note.value = "";
        bk.cache = {};
        showDone(res.j.booking);
      })
      .catch(function () { err.textContent = "Couldn't reach the booking system. Check your connection and try again."; })
      .then(function () { btn.disabled = false; btn.textContent = "Confirm booking"; });
  }

  function showDone(b) {
    bk.last = b;
    var salon = salonById(bk.salon) || {};
    $("[data-done-title]").textContent = "You're booked in, " + b.name.split(" ")[0] + "!";
    $("[data-ticket]").innerHTML =
      '<span class="when">' + esc(fmtDate(b.date, { weekday: "long", day: "numeric", month: "long" })) + ", " + prettyTime(b.time) + "</span>" +
      "<p><b>" + esc(b.serviceName) + "</b> · " + b.duration + " min" + (b.price ? " · " + esc(b.price) : "") + "</p>" +
      "<p><b>" + esc(b.salonName) + "</b>" + (b.salonAddress ? " · " + esc(b.salonAddress) : "") + "</p>";
    var dir = directionsUrl(salon);
    var dirBtn = $("[data-directions]");
    dirBtn.hidden = !dir;
    if (dir) dirBtn.href = dir;
    var wa = waLink(salon.whatsapp || site.business.whatsapp, "Hello, I booked " + b.serviceName + " on " + fmtDate(b.date, { weekday: "short", day: "numeric", month: "short" }) + " at " + prettyTime(b.time) + " (" + b.name + "). ");
    var phone = salon.phone || site.business.phone;
    $("[data-change-note]").innerHTML = wa ? 'Need to change it? <a href="' + esc(wa) + '" target="_blank" rel="noopener">Message us on WhatsApp</a>.'
      : phone ? 'Need to change it? Call <a href="tel:' + esc(phone.replace(/[^\d+]/g, "")) + '">' + esc(phone) + "</a>." : "";
    showStep("done");
    $("[data-done-title]").focus();
  }

  function downloadIcs() {
    var b = bk.last;
    if (!b) return;
    var stamp = function (date, time) { return date.replace(/-/g, "") + "T" + time.replace(":", "") + "00"; };
    var endMin = toMin(b.time) + b.duration;
    var end = String(Math.floor(endMin / 60)).padStart(2, "0") + ":" + String(endMin % 60).padStart(2, "0");
    var clean = function (s) { return String(s || "").replace(/[\\,;]/g, function (c) { return "\\" + c; }).replace(/\n/g, "\\n"); };
    var ics = [
      "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//massage-site//booking//EN", "BEGIN:VEVENT",
      "UID:" + b.id + "@massage-site",
      "DTSTAMP:" + new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z",
      "DTSTART:" + stamp(b.date, b.time), "DTEND:" + stamp(b.date, end),
      "SUMMARY:" + clean(b.serviceName + " – " + site.business.name),
      "LOCATION:" + clean(b.salonName + (b.salonAddress ? ", " + b.salonAddress : "")),
      "END:VEVENT", "END:VCALENDAR"
    ].join("\r\n");
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
    a.download = "massage-booking.ics";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
})();
