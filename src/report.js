/* Leeph Studio Monthly Care Report v2
   Plain browser script. Logic is also exported for node:test. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.CareReport = api;
  if (typeof document !== "undefined" && document.getElementById("root")) api.boot();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var SLUG = /^[a-z0-9_-]{1,80}$/;
  var MONTH = /^\d{4}-\d{2}$/;
  var MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  var MONTHS_SHORT = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  var NA = "Not available";
  var MAIL = "leeph@leephstudio.com";
  var LINK_MAIL = "mailto:" + MAIL + "?subject=" + encodeURIComponent("My Leeph Studio Care report link");

  var TIERS = {
    care: {
      id: "care",
      name: "Care",
      price: 129,
      badge: "Care · $129/mo",
      includedMin: 60,
      hoursLabel: "1 hr",
      response: "2-business-day",
      responsePhrase: "2 business days",
      notice: "30 days' notice",
      extra: "Extra edits $75/hr"
    },
    "care-plus": {
      id: "care-plus",
      name: "Care Plus",
      price: 249,
      badge: "Care Plus · $249/mo",
      includedMin: 180,
      hoursLabel: "3 hrs",
      response: "1-business-day",
      responsePhrase: "1 business day",
      notice: "30 days' notice",
      extra: "Extra edits $75/hr"
    }
  };

  function resolveTier(raw) {
    if (raw === "carePlus") raw = "care-plus";
    return TIERS[raw] || null;
  }

  function tierTerms(tier) {
    return [
      tier.badge,
      tier.hoursLabel + " edits included",
      tier.response + " response",
      "Month-to-month, " + tier.notice,
      tier.extra
    ];
  }

  function isMissing(v) {
    return v === null || v === undefined || (typeof v === "number" && !isFinite(v));
  }

  function fmtCount(v) {
    if (isMissing(v)) return NA;
    return String(Math.round(v));
  }

  function parseSearch(search) {
    var q = new URLSearchParams(search || "");
    var hasClient = q.has("client");
    var hasReport = q.has("report");
    if (!hasClient && !hasReport) return { kind: "landing" };
    var raw = hasClient ? q.get("client") : q.get("report");
    if (raw == null || !SLUG.test(raw)) return { kind: "error", reason: "slug" };
    var month = q.get("month");
    return {
      kind: "report",
      slug: raw,
      param: hasClient ? "client" : "report",
      month: month && MONTH.test(month) ? month : null
    };
  }

  function normalizeReport(data) {
    if (!data || typeof data !== "object") return { error: "invalid" };
    if (typeof data.isExample !== "boolean") return { error: "invalid" };
    if (!data.client || typeof data.client.name !== "string" || !data.client.name.trim()) return { error: "invalid" };
    var tier = data.plan ? resolveTier(data.plan.tier) : null;
    if (!tier) return { error: "invalid" };
    var months;
    if (Array.isArray(data.months)) {
      months = data.months.filter(function (m) {
        return m && m.period && typeof m.period.month === "string" && MONTH.test(m.period.month);
      }).map(function (m) { return m; });
      if (!months.length) return { error: "invalid" };
    } else if (data.period && typeof data.period.month === "string" && MONTH.test(data.period.month)) {
      months = [{
        period: data.period,
        history: data.history,
        health: data.health,
        done: data.done,
        topPages: data.topPages,
        sources: data.sources,
        suggestion: data.suggestion
      }];
    } else {
      return { error: "invalid" };
    }
    months = months.slice().sort(function (a, b) {
      return a.period.month < b.period.month ? 1 : a.period.month > b.period.month ? -1 : 0;
    });
    return {
      error: null,
      isExample: data.isExample,
      client: { name: data.client.name, site: data.client.site || "" },
      tier: tier,
      months: months
    };
  }

  function pickMonth(months, monthParam) {
    if (monthParam) {
      for (var i = 0; i < months.length; i++) {
        if (months[i].period.month === monthParam) return months[i];
      }
    }
    return months[0];
  }

  function monthIndex(ym) {
    var p = ym.split("-");
    return Number(p[0]) * 12 + Number(p[1]);
  }

  function shiftMonth(ym, delta) {
    var i = monthIndex(ym) + delta;
    var y = Math.floor((i - 1) / 12);
    var m = ((i - 1) % 12) + 1;
    if (m <= 0) { m += 12; y -= 1; }
    return y + "-" + String(m).padStart(2, "0");
  }

  function monthName(ym, short) {
    var m = Number(ym.split("-")[1]);
    return (short ? MONTHS_SHORT : MONTHS)[m - 1] || ym;
  }

  function shortDate(iso) {
    if (!iso || typeof iso !== "string") return "";
    var p = iso.split("-");
    if (p.length < 3) return iso;
    return MONTHS_SHORT[Number(p[1]) - 1] + " " + Number(p[2]);
  }

  function recentHistory(history, limit) {
    var rows = Array.isArray(history) ? history.filter(function (h) { return h && MONTH.test(h.month); }) : [];
    rows.sort(function (a, b) { return a.month < b.month ? -1 : a.month > b.month ? 1 : 0; });
    if (rows.length > limit) rows = rows.slice(rows.length - limit);
    return rows;
  }

  function findMonth(rows, ym) {
    for (var i = 0; i < rows.length; i++) if (rows[i].month === ym) return rows[i];
    return null;
  }

  function trendPill(kind, rows, periodMonth) {
    var cur = findMonth(rows, periodMonth);
    var prevYm = shiftMonth(periodMonth, -1);
    var prev = findMonth(rows, prevYm);
    var key = kind === "visits" ? "visits" : "inquiries";
    if (!cur || !prev || isMissing(cur[key]) || isMissing(prev[key])) return null;
    var label = monthName(prevYm, true);
    if (kind === "visits") {
      if (prev.visits === 0) return null;
      var pct = Math.round(((cur.visits - prev.visits) / prev.visits) * 100);
      if (pct === 0) return { dir: "flat", text: "Same as " + label };
      if (pct > 0) return { dir: "up", text: "↑ +" + pct + "% vs " + label };
      return { dir: "down", text: "↓ −" + Math.abs(pct) + "% vs " + label };
    }
    var diff = cur.inquiries - prev.inquiries;
    if (diff === 0) return { dir: "flat", text: "Same as " + label };
    if (diff > 0) return { dir: "up", text: "↑ +" + diff + " vs " + label };
    return { dir: "down", text: "↓ −" + Math.abs(diff) + " vs " + label };
  }

  function editStats(done, tier) {
    var rows = Array.isArray(done) ? done : [];
    var used = 0;
    rows.forEach(function (row) {
      if (row && row.kind === "edit") used += isMissing(row.minutes) ? 0 : Number(row.minutes);
    });
    var cap = tier.includedMin;
    var over = Math.max(0, used - cap);
    return { used: used, cap: cap, over: over, left: Math.max(0, cap - used) };
  }

  function editSub(stats, periodMonth) {
    if (stats.over > 0) return stats.over + " min over. Extra edits $75/hr, quoted first.";
    return stats.left + " min remaining in " + monthName(periodMonth, true);
  }

  function healthView(health, done) {
    var status = health && health.status;
    var note = health && health.note;
    if (status === "clear") {
      return { label: "All clear", tone: "clear", sub: note || testedNote(done) || "Checked this month" };
    }
    if (status === "attention") {
      return { label: "Needs a look", tone: "warn", sub: note || "Something needs a look" };
    }
    return { label: "Not checked", tone: "off", sub: note || "Not checked this month" };
  }

  function testedNote(done) {
    var dates = [];
    (done || []).forEach(function (row) {
      if (row && row.tag === "form-test" && row.date) dates.push(shortDate(row.date));
    });
    if (!dates.length) return "";
    if (dates.length === 1) return "Tested " + dates[0];
    return "Tested " + dates.slice(0, -1).join(", ") + " & " + dates[dates.length - 1];
  }

  function checklistSummary(done) {
    var checks = 0, edits = 0, mins = 0;
    (done || []).forEach(function (row) {
      if (!row) return;
      if (row.kind === "edit") { edits++; mins += isMissing(row.minutes) ? 0 : Number(row.minutes); }
      else checks++;
    });
    return checks + " checks · " + edits + " edits · " + mins + " min of edits";
  }

  function takeaway(rows, periodMonth) {
    var valid = rows.filter(function (r) { return !isMissing(r.visits); });
    if (valid.length < 2) return "";
    var first = valid[0];
    var last = valid[valid.length - 1];
    var pct = first.visits === 0 ? null : Math.round(((last.visits - first.visits) / first.visits) * 100);
    var verb = pct === 0 || pct === null ? "held steady" : pct > 0 ? "grew " + pct + "%" : "fell " + Math.abs(pct) + "%";
    var inq = isMissing(last.inquiries) ? "inquiries not available" : last.inquiries + " inquiries";
    return "Visits " + verb + " since " + monthName(first.month, false) + ", with " + inq + " in " + monthName(last.month, false) + ".";
  }

  function mailto(isExample, clientName, periodLabel) {
    var subject = isExample
      ? "Care plan question after the example report"
      : "Update request: " + clientName + " (" + periodLabel + ")";
    var body = isExample
      ? "Hi Leeph Studio,\n\nI have a question after looking at the example care report."
      : "Hi Leeph Studio,\n\nI would like a small update on " + clientName + ".";
    return "mailto:" + MAIL + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
  }

  function inclusionLine(isExample, tier) {
    if (isExample) return "Included with " + tier.name + " · Reply within " + tier.responsePhrase;
    return "Included with your " + tier.name + " plan · Reply within " + tier.responsePhrase;
  }

  function sourcesNote(isExample, sources) {
    if (isExample) return "Every number on this page is a sample.";
    if (Array.isArray(sources) && sources.length) return "Numbers come from " + sources.join(" and ") + ".";
    return "Numbers come from the records on file.";
  }

  function yMax(rows) {
    var max = 0;
    rows.forEach(function (r) { if (!isMissing(r.visits) && r.visits > max) max = r.visits; });
    if (max <= 0) return 100;
    return Math.ceil((max * 1.08) / 100) * 100;
  }

  /* Fritsch–Carlson monotone cubic slopes, then cubic beziers. */
  function monotonePath(pts) {
    if (pts.length < 2) return "";
    var n = pts.length;
    var d = [];
    for (var i = 0; i < n - 1; i++) {
      var dx = pts[i + 1].x - pts[i].x;
      d.push(dx === 0 ? 0 : (pts[i + 1].y - pts[i].y) / dx);
    }
    var m = new Array(n);
    m[0] = d[0];
    m[n - 1] = d[n - 2];
    for (i = 1; i < n - 1; i++) {
      if (d[i - 1] * d[i] <= 0) m[i] = 0;
      else m[i] = (d[i - 1] + d[i]) / 2;
    }
    for (i = 0; i < n - 1; i++) {
      if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
      var a = m[i] / d[i];
      var b = m[i + 1] / d[i];
      var s = a * a + b * b;
      if (s > 9) {
        var t = 3 / Math.sqrt(s);
        m[i] = t * a * d[i];
        m[i + 1] = t * b * d[i];
      }
    }
    var path = "M" + pts[0].x.toFixed(2) + " " + pts[0].y.toFixed(2);
    for (i = 0; i < n - 1; i++) {
      var dx2 = pts[i + 1].x - pts[i].x;
      var c1x = pts[i].x + dx2 / 3;
      var c1y = pts[i].y + m[i] * dx2 / 3;
      var c2x = pts[i + 1].x - dx2 / 3;
      var c2y = pts[i + 1].y - m[i + 1] * dx2 / 3;
      path += " C" + c1x.toFixed(2) + " " + c1y.toFixed(2) + " " + c2x.toFixed(2) + " " + c2y.toFixed(2) + " " + pts[i + 1].x.toFixed(2) + " " + pts[i + 1].y.toFixed(2);
    }
    return path;
  }

  function chartHitColWidth(rowCount, chartWidth) {
    chartWidth = Math.max(280, chartWidth || 640);
    return rowCount ? chartWidth / rowCount : chartWidth;
  }

  function chartModel(rows, periodMonth, width) {
    width = Math.max(280, width || 640);
    var plotH = 210, barH = 52, axisH = 26, padL = 36, padR = 16, padT = 18;
    var height = padT + plotH + 28 + barH + axisH;
    var innerW = width - padL - padR;
    var ymax = yMax(rows);
    var n = rows.length;
    function xAt(i) { return n <= 1 ? padL + innerW / 2 : padL + (innerW * i) / (n - 1); }
    function yAt(v) { return padT + plotH - (v / ymax) * plotH; }
    var segments = [];
    var cur = [];
    rows.forEach(function (row, i) {
      if (isMissing(row.visits)) {
        if (cur.length) segments.push(cur);
        cur = [];
      } else {
        cur.push({ x: xAt(i), y: yAt(row.visits), v: row.visits, i: i });
      }
    });
    if (cur.length) segments.push(cur);
    var validVisits = rows.filter(function (r) { return !isMissing(r.visits); }).length;
    return {
      width: width,
      height: height,
      padL: padL,
      padT: padT,
      plotH: plotH,
      barH: barH,
      ymax: ymax,
      rows: rows,
      periodMonth: periodMonth,
      xAt: xAt,
      yAt: yAt,
      segments: segments,
      empty: validVisits < 2,
      emptyText: "The trend appears once two months of visit data are in."
    };
  }

  function present(data, monthParam) {
    var model = normalizeReport(data);
    if (model.error) return { error: true, reason: model.error };
    var active = pickMonth(model.months, monthParam);
    var tier = model.tier;
    var period = active.period;
    var rows = recentHistory(active.history, 6);
    var cur = findMonth(rows, period.month);
    var visits = cur ? cur.visits : null;
    var inquiries = cur ? cur.inquiries : null;
    var stats = editStats(active.done, tier);
    var health = healthView(active.health, active.done);
    var pages = (Array.isArray(active.topPages) ? active.topPages : []).slice(0, 5);
    var showSwitcher = model.months.length > 1;
    var periodLabel = period.label || (monthName(period.month, false) + " " + period.month.slice(0, 4));
    return {
      error: false,
      isExample: model.isExample,
      showBanner: model.isExample === true,
      showSuggestion: false,
      clientName: model.client.name,
      site: model.client.site,
      tier: tier,
      terms: tierTerms(tier),
      badge: tier.badge,
      showSwitcher: showSwitcher,
      months: model.months.map(function (m) {
        return { month: m.period.month, label: m.period.label || m.period.month };
      }),
      activeMonth: period.month,
      periodLabel: periodLabel,
      subtitle: periodLabel + " · Monthly care report",
      title: (model.isExample ? "Example care report" : "Care report") + " | " + model.client.name + " | Leeph Studio",
      kpis: {
        visits: { value: fmtCount(visits), missing: isMissing(visits), pill: trendPill("visits", rows, period.month), sub: "Real visits this month" },
        inquiries: { value: fmtCount(inquiries), missing: isMissing(inquiries), pill: trendPill("inquiries", rows, period.month), sub: "Contact & quote requests" },
        health: health,
        edits: {
          used: stats.used,
          cap: stats.cap,
          over: stats.over,
          figure: String(stats.used),
          unit: "/ " + stats.cap + " min",
          sub: editSub(stats, period.month),
          pct: stats.cap ? Math.min(100, (stats.used / stats.cap) * 100) : 0
        }
      },
      history: rows,
      takeaway: takeaway(rows, period.month),
      spark: rows.length > 1 && rows.every(function (r) { return !isMissing(r.visits); }),
      pages: pages,
      checks: {
        summary: checklistSummary(active.done),
        rows: (Array.isArray(active.done) ? active.done : []).slice()
      },
      quick: {
        line: "Send the page, the change, and any photo. We will reply with a time.",
        inclusion: inclusionLine(model.isExample, tier),
        mailto: mailto(model.isExample, model.client.name, periodLabel)
      },
      footer: {
        note: sourcesNote(model.isExample, active.sources)
      }
    };
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function svgEl(name, attrs) {
    var node = document.createElementNS("http://www.w3.org/2000/svg", name);
    if (attrs) Object.keys(attrs).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    return node;
  }

  function icon(kind) {
    var s = svgEl("svg", { viewBox: "0 0 24 24", "aria-hidden": "true" });
    var p = svgEl("path", kind === "edit"
      ? { d: "M4 20h4L19 9l-4-4L4 16v4z M14 6l4 4" }
      : { d: "M5 12.5l5 5L19 7.5" });
    s.appendChild(p);
    return s;
  }

  function pillNode(pill) {
    if (!pill) return null;
    var node = el("span", "pill" + (pill.dir === "up" ? "" : " " + pill.dir), pill.text);
    return node;
  }

  function renderGate(kind) {
    var rootEl = document.getElementById("root");
    rootEl.replaceChildren();
    var bar = el("header", "topbar");
    var shell = el("div", "shell");
    var id = el("div", "id");
    var logo = el("a", "logo");
    logo.href = "./";
    var img = document.createElement("img");
    img.src = "./assets/leeph-lockup-horizontal-teal.svg";
    img.alt = "LS · Leeph Studio";
    img.width = 138;
    img.height = 34;
    logo.appendChild(img);
    id.appendChild(logo);
    shell.appendChild(id);
    bar.appendChild(shell);
    rootEl.appendChild(bar);

    var main = el("main", "shell gate-wrap");
    var card = el("section", "card gate");
    card.appendChild(el("h1", null, kind === "error" ? "We couldn't find that report link" : "Monthly Care Reports"));
    card.appendChild(el("p", "lead", kind === "error"
      ? "Check the link you were sent, or email us and we will resend it."
      : "Open your private report link to view your latest monthly Care report. Need your link resent? Email us anytime."));
    var actions = el("div", "actions");
    var ex = el("a", "btn btn-primary", "View an example report");
    ex.href = "?client=example";
    var mail = el("a", "btn btn-outline", "Email us for your link");
    mail.href = LINK_MAIL;
    actions.appendChild(ex);
    actions.appendChild(mail);
    card.appendChild(actions);
    main.appendChild(card);
    rootEl.appendChild(main);
    rootEl.appendChild(siteFooter(null));
    document.title = (kind === "error" ? "Report link not found" : "Monthly Care Reports") + " | Leeph Studio";
    document.documentElement.dataset.ready = "1";
    document.documentElement.dataset.state = kind;
  }

  function siteFooter(vm) {
    var foot = el("footer", "foot shell");
    if (vm) {
      var terms = el("p", "terms");
      vm.terms.forEach(function (part, i) {
        if (i) terms.appendChild(document.createTextNode(" · "));
        terms.appendChild(el("span", null, part));
      });
      foot.appendChild(terms);
    }
    var links = el("p", "links");
    var brand = el("a", "brandtxt", "Leeph Studio");
    brand.href = "https://leephstudio.com";
    var email = el("a", null, MAIL);
    email.href = "mailto:" + MAIL;
    var site = el("a", null, "leephstudio.com");
    site.href = "https://leephstudio.com";
    links.appendChild(brand);
    links.appendChild(el("span", null, " · "));
    links.appendChild(email);
    links.appendChild(el("span", null, " · "));
    links.appendChild(site);
    foot.appendChild(links);
    if (vm) foot.appendChild(el("p", "src", vm.footer.note));
    return foot;
  }

  function renderReport(vm, route) {
    var rootEl = document.getElementById("root");
    rootEl.replaceChildren();
    document.title = vm.title;

    var bar = el("header", "topbar");
    var shell = el("div", "shell");
    var id = el("div", "id");
    var logo = el("a", "logo");
    logo.href = "./";
    var img = document.createElement("img");
    img.src = "./assets/leeph-lockup-horizontal-teal.svg";
    img.alt = "LS · Leeph Studio";
    img.width = 138;
    img.height = 34;
    logo.appendChild(img);
    id.appendChild(logo);
    id.appendChild(el("div", "divider"));
    var client = el("div", "client");
    client.appendChild(el("h1", null, vm.clientName));
    client.appendChild(el("p", null, vm.subtitle));
    var phoneBadge = el("span", "badge", vm.badge);
    client.appendChild(phoneBadge);
    id.appendChild(client);
    shell.appendChild(id);

    var actions = el("div", "bar-actions");
    if (vm.showSwitcher) {
      var select = document.createElement("select");
      select.className = "month-select";
      select.setAttribute("aria-label", "Select report month");
      vm.months.forEach(function (m) {
        var opt = document.createElement("option");
        opt.value = m.month;
        opt.textContent = m.label;
        if (m.month === vm.activeMonth) opt.selected = true;
        select.appendChild(opt);
      });
      select.addEventListener("change", function () {
        var params = new URLSearchParams(location.search);
        params.set(route.param, route.slug);
        params.set("month", select.value);
        history.replaceState(null, "", "?" + params.toString());
        load(route.slug, select.value, route.param);
      });
      actions.appendChild(select);
    }
    actions.appendChild(el("span", "badge", vm.badge));
    var printBtn = el("button", "btn btn-outline btn-compact", "Print / Save PDF");
    printBtn.type = "button";
    printBtn.setAttribute("data-print", "");
    printBtn.addEventListener("click", function () { window.print(); });
    actions.appendChild(printBtn);
    shell.appendChild(actions);
    bar.appendChild(shell);
    rootEl.appendChild(bar);

    var page = el("div", "shell");
    if (vm.showBanner) {
      var note = el("div", "notice");
      note.setAttribute("role", "note");
      note.appendChild(el("span", "tag", "Example"));
      note.appendChild(el("strong", null, "Example report — sample numbers shown"));
      note.appendChild(el("span", "m", vm.clientName + " is a made-up business."));
      page.appendChild(note);
    }

    var main = el("main");
    main.appendChild(kpiRow(vm));
    main.appendChild(chartRow(vm));
    main.appendChild(lowerRow(vm));
    page.appendChild(main);
    rootEl.appendChild(page);
    rootEl.appendChild(siteFooter(vm));
    document.documentElement.dataset.ready = "1";
    document.documentElement.dataset.state = "report";
    document.documentElement.dataset.month = vm.activeMonth;
    drawChart();
    if (!window.__careResize) {
      window.__careResize = true;
      window.addEventListener("resize", drawChart);
    }
  }

  function kpiRow(vm) {
    var grid = el("div", "grid kpis");
    grid.appendChild(metricCard("Website visits", vm.kpis.visits, true));
    grid.appendChild(metricCard("Form inquiries", vm.kpis.inquiries, false));
    grid.appendChild(healthCard(vm.kpis.health));
    grid.appendChild(editCard(vm.kpis.edits));
    return grid;
  }

  function metricCard(label, metric, withSpark) {
    var card = el("article", "card kpi");
    var head = el("div", "head");
    head.appendChild(el("p", "k", label));
    var headPill = pillNode(metric.pill);
    if (headPill) head.appendChild(headPill);
    card.appendChild(head);
    var row = el("div", "row");
    var fig = el("span", "fig num" + (metric.missing ? " is-na" : ""), metric.value);
    row.appendChild(fig);
    var rowPill = pillNode(metric.pill);
    if (rowPill) row.appendChild(rowPill);
    if (withSpark && !metric.missing) {
      var spark = svgEl("svg", { class: "spark", viewBox: "0 0 84 34", "aria-hidden": "true" });
      spark.classList.add("spark");
      row.appendChild(spark);
    }
    card.appendChild(row);
    card.appendChild(el("p", "sub", metric.sub));
    return card;
  }

  function healthCard(health) {
    var card = el("article", "card kpi");
    card.appendChild(el("p", "k", "Site & form health"));
    var row = el("div", "row");
    var fig = el("span", "fig" + (health.tone === "clear" ? " is-clear" : health.tone === "warn" ? " is-long" : " is-na"));
    var dot = el("span", "dot" + (health.tone === "warn" ? " warn" : health.tone === "off" ? " off" : ""));
    fig.appendChild(dot);
    fig.appendChild(document.createTextNode(health.label));
    row.appendChild(fig);
    card.appendChild(row);
    card.appendChild(el("p", "sub", health.sub));
    return card;
  }

  function editCard(edits) {
    var card = el("article", "card kpi");
    card.appendChild(el("p", "k", "Edit time used"));
    var row = el("div", "row");
    var fig = el("span", "fig num", edits.figure);
    fig.appendChild(el("small", null, edits.unit));
    row.appendChild(fig);
    card.appendChild(row);
    var meter = el("div", "meter");
    meter.setAttribute("role", "progressbar");
    meter.setAttribute("aria-valuemin", "0");
    meter.setAttribute("aria-valuemax", String(edits.cap));
    meter.setAttribute("aria-valuenow", String(edits.used));
    meter.setAttribute("aria-label", "Edit time used");
    var fill = el("i");
    fill.style.width = edits.pct + "%";
    meter.appendChild(fill);
    card.appendChild(meter);
    card.appendChild(el("p", "sub", edits.sub));
    return card;
  }

  function chartRow(vm) {
    var grid = el("div", "grid charts");
    var trend = el("section", "card");
    var head = el("div", "card-head");
    var titles = el("div");
    titles.appendChild(el("h2", "card-title", "Visits & inquiries"));
    titles.appendChild(el("p", "card-sub", "Last " + vm.history.length + " months"));
    head.appendChild(titles);
    var legend = el("ul", "legend");
    var li1 = el("li"); li1.appendChild(el("i", "sw-line")); li1.appendChild(document.createTextNode("Visits"));
    var li2 = el("li"); li2.appendChild(el("i", "sw-bar")); li2.appendChild(document.createTextNode("Inquiries"));
    legend.appendChild(li1); legend.appendChild(li2);
    head.appendChild(legend);
    trend.appendChild(head);
    var chart = el("div", "chart");
    chart.dataset.history = JSON.stringify(vm.history);
    chart.dataset.period = vm.activeMonth;
    trend.appendChild(chart);
    if (vm.takeaway) trend.appendChild(el("p", "takeaway", vm.takeaway));
    grid.appendChild(trend);

    var pages = el("section", "card");
    var phead = el("div", "card-head");
    phead.appendChild(el("h2", "card-title", "Top pages"));
    phead.appendChild(el("span", "col-label", "Times viewed"));
    pages.appendChild(phead);
    if (!vm.pages.length) pages.appendChild(el("p", "empty", "No page counts this month."));
    else {
      var list = el("ol", "pages");
      var max = 0;
      vm.pages.forEach(function (p) { if (!isMissing(p.views) && p.views > max) max = p.views; });
      vm.pages.forEach(function (p) {
        var li = document.createElement("li");
        var name = el("div");
        name.appendChild(el("span", "pt", p.title || "Page"));
        if (p.path) name.appendChild(el("span", "pp", p.path));
        li.appendChild(name);
        li.appendChild(el("span", "pv num", isMissing(p.views) ? NA : String(p.views)));
        var track = el("div", "track");
        var bar = el("i");
        var w = max && !isMissing(p.views) ? Math.max(4, (p.views / max) * 100) : 0;
        bar.style.width = w + "%";
        track.appendChild(bar);
        li.appendChild(track);
        list.appendChild(li);
      });
      pages.appendChild(list);
    }
    grid.appendChild(pages);
    return grid;
  }

  function lowerRow(vm) {
    var grid = el("div", "grid lower");
    var checks = el("section", "card");
    checks.appendChild(el("h2", "card-title", "Completed & checked"));
    checks.appendChild(el("p", "card-sub", vm.checks.summary));
    if (!vm.checks.rows.length) checks.appendChild(el("p", "empty", "Nothing logged this month."));
    else {
      var list = el("ul", "checks");
      vm.checks.rows.forEach(function (row) {
        var li = document.createElement("li");
        var badge = el("span", "ic" + (row.kind === "edit" ? " edit" : ""));
        badge.appendChild(icon(row.kind === "edit" ? "edit" : "check"));
        li.appendChild(badge);
        li.appendChild(el("span", "d", shortDate(row.date)));
        var body = el("div");
        body.appendChild(el("span", "t", row.title || ""));
        if (row.detail) body.appendChild(el("span", "x", row.detail));
        li.appendChild(body);
        if (row.kind === "edit") li.appendChild(el("span", "r pill", (isMissing(row.minutes) ? NA : row.minutes + " min")));
        else li.appendChild(el("span", "ok", "Passed"));
        list.appendChild(li);
      });
      checks.appendChild(list);
    }
    grid.appendChild(checks);

    var quick = el("section", "card quick");
    quick.appendChild(el("h2", "card-title", "Need a quick change?"));
    quick.appendChild(el("p", "l", vm.quick.line));
    var acts = el("div", "actions");
    var mail = el("a", "btn btn-primary", "Email an update request");
    mail.href = vm.quick.mailto;
    var printBtn = el("button", "btn btn-outline", "Print / Save PDF");
    printBtn.type = "button";
    printBtn.setAttribute("data-print", "");
    printBtn.addEventListener("click", function () { window.print(); });
    acts.appendChild(mail);
    acts.appendChild(printBtn);
    quick.appendChild(acts);
    quick.appendChild(el("p", "plan-line", vm.quick.inclusion));
    quick.appendChild(el("p", "print-only", "To request a change, email " + MAIL));
    grid.appendChild(quick);
    return grid;
  }

  function drawChart() {
    var chart = document.querySelector(".chart");
    if (!chart || !chart.dataset.history) return;
    var rows = JSON.parse(chart.dataset.history);
    var period = chart.dataset.period;
    var model = chartModel(rows, period, chart.clientWidth || 640);
    chart.replaceChildren();
    if (model.empty) {
      chart.appendChild(el("p", "empty", model.emptyText));
      paintSpark(rows);
      return;
    }
    var svg = svgEl("svg", { viewBox: "0 0 " + model.width + " " + model.height, width: String(model.width), height: String(model.height), role: "img" });
    svg.appendChild(svgEl("title", {})).textContent = "Visits and inquiries";
    [0, 0.5, 1].forEach(function (t) {
      var y = model.yAt(model.ymax * t);
      var line = svgEl("line", { x1: model.padL, x2: model.width - 16, y1: y, y2: y, stroke: "#ECE9E2", "stroke-width": "1" });
      svg.appendChild(line);
      var lab = svgEl("text", { x: 0, y: y + 4 });
      lab.textContent = String(Math.round(model.ymax * t));
      svg.appendChild(lab);
    });
    var defs = svgEl("defs");
    var grad = svgEl("linearGradient", { id: "areaFill", x1: "0", y1: "0", x2: "0", y2: "1" });
    grad.appendChild(svgEl("stop", { offset: "0%", "stop-color": "#086360", "stop-opacity": "0.14" }));
    grad.appendChild(svgEl("stop", { offset: "100%", "stop-color": "#086360", "stop-opacity": "0" }));
    defs.appendChild(grad);
    svg.appendChild(defs);

    var baseY = model.yAt(0);
    model.segments.forEach(function (seg) {
      if (seg.length < 2) return;
      var d = monotonePath(seg);
      var area = d + " L" + seg[seg.length - 1].x.toFixed(2) + " " + baseY.toFixed(2) + " L" + seg[0].x.toFixed(2) + " " + baseY.toFixed(2) + " Z";
      svg.appendChild(svgEl("path", { d: area, fill: "url(#areaFill)" }));
      svg.appendChild(svgEl("path", { d: d, fill: "none", stroke: "#086360", "stroke-width": "2.25", "stroke-linejoin": "round", "stroke-linecap": "round" }));
    });

    var barBase = model.padT + model.plotH + 36;
    var maxInq = 1;
    rows.forEach(function (r) { if (!isMissing(r.inquiries) && r.inquiries > maxInq) maxInq = r.inquiries; });
    rows.forEach(function (row, i) {
      var x = model.xAt(i);
      var now = row.month === period;
      if (!isMissing(row.visits)) {
        var cy = model.yAt(row.visits);
        svg.appendChild(svgEl("circle", {
          cx: x, cy: cy, r: now ? 4.5 : 3.5,
          fill: now ? "#086360" : "#FFFFFF",
          stroke: "#086360", "stroke-width": "2"
        }));
        var vl = svgEl("text", { x: x, y: cy - 10, "text-anchor": "middle", class: now ? "v-now" : "" });
        vl.textContent = String(row.visits);
        svg.appendChild(vl);
      } else {
        var na = svgEl("text", { x: x, y: model.yAt(model.ymax * 0.08), "text-anchor": "middle" });
        na.textContent = "n/a";
        svg.appendChild(na);
      }
      var bw = 14;
      var bh = isMissing(row.inquiries) ? 0 : Math.max(4, (row.inquiries / maxInq) * 36);
      if (!isMissing(row.inquiries)) {
        svg.appendChild(svgEl("rect", {
          x: x - bw / 2, y: barBase - bh, width: bw, height: bh, rx: 2,
          fill: now ? "#086360" : "#8A8478"
        }));
        var il = svgEl("text", { x: x, y: barBase - bh - 4, "text-anchor": "middle", class: now ? "v-now" : "" });
        il.textContent = String(row.inquiries);
        svg.appendChild(il);
      } else {
        var ina = svgEl("text", { x: x, y: barBase - 4, "text-anchor": "middle" });
        ina.textContent = "n/a";
        svg.appendChild(ina);
      }
      var ml = svgEl("text", { x: x, y: model.height - 6, "text-anchor": "middle", class: now ? "m-now" : "" });
      ml.textContent = monthName(row.month, true);
      svg.appendChild(ml);
    });

    var colW = chartHitColWidth(rows.length, model.width);
    rows.forEach(function (row, i) {
      var x = model.xAt(i);
      var g = svgEl("g", { class: "col" });
      var guide = svgEl("line", { class: "guide", x1: x, x2: x, y1: model.padT, y2: baseY });
      g.appendChild(guide);
      var hit = svgEl("rect", {
        class: "hit",
        x: i * colW, y: 0, width: colW, height: model.height,
        tabindex: "0",
        role: "button",
        "aria-label": monthName(row.month, false) + " " + row.month.slice(0, 4) + ": " + fmtCount(row.visits) + " visits, " + fmtCount(row.inquiries) + " inquiries"
      });
      g.appendChild(hit);
      svg.appendChild(g);
    });
    chart.appendChild(svg);
    var tip = el("div", "tip");
    tip.setAttribute("role", "tooltip");
    chart.appendChild(tip);

    function show(i, on) {
      var cols = svg.querySelectorAll(".col");
      cols.forEach(function (c, idx) { c.classList.toggle("is-on", on && idx === i); });
      if (!on) { tip.classList.remove("on"); return; }
      var row = rows[i];
      tip.replaceChildren();
      tip.appendChild(el("b", null, monthName(row.month, false) + " " + row.month.slice(0, 4)));
      tip.appendChild(document.createTextNode(fmtCount(row.visits) + " visits · " + fmtCount(row.inquiries) + " inquiries"));
      var x = model.xAt(i);
      var left = Math.max(70, Math.min(model.width - 70, x));
      tip.style.left = left + "px";
      tip.style.top = "12px";
      tip.classList.add("on");
    }
    svg.querySelectorAll(".hit").forEach(function (hit, i) {
      hit.addEventListener("mouseenter", function () { show(i, true); });
      hit.addEventListener("mouseleave", function () { show(i, false); });
      hit.addEventListener("focus", function () { show(i, true); });
      hit.addEventListener("blur", function () { show(i, false); });
    });
    paintSpark(rows);
  }

  function paintSpark(rows) {
    var spark = document.querySelector(".spark");
    if (!spark) return;
    spark.replaceChildren();
    if (!rows.length || rows.some(function (r) { return isMissing(r.visits); })) return;
    var vals = rows.map(function (r) { return r.visits; });
    var min = Math.min.apply(null, vals);
    var max = Math.max.apply(null, vals);
    var span = max - min || 1;
    var pts = vals.map(function (v, i) {
      var x = vals.length === 1 ? 42 : (i / (vals.length - 1)) * 80 + 2;
      var y = 30 - ((v - min) / span) * 24;
      return x.toFixed(1) + "," + y.toFixed(1);
    }).join(" ");
    spark.appendChild(svgEl("polyline", { points: pts, fill: "none", stroke: "#086360", "stroke-width": "2", "stroke-linejoin": "round", "stroke-linecap": "round" }));
  }

  var current = null;

  function load(slug, month, param) {
    document.documentElement.removeAttribute("data-ready");
    fetch("./reports/" + slug + ".json", { cache: "no-store" }).then(function (res) {
      if (!res.ok) throw new Error("missing");
      return res.json();
    }).then(function (data) {
      var vm = present(data, month);
      if (vm.error) { renderGate("error"); return; }
      current = { slug: slug, param: param || "client" };
      var params = new URLSearchParams(location.search);
      params.set(current.param, slug);
      if (vm.showSwitcher) params.set("month", vm.activeMonth);
      else params.delete("month");
      var next = "?" + params.toString();
      if (next !== location.search) history.replaceState(null, "", next);
      var fontsWait = document.fonts
        ? Promise.race([document.fonts.ready, new Promise(function (r) { setTimeout(r, 1500); })])
        : Promise.resolve();
      return fontsWait.then(function () {
        renderReport(vm, { slug: slug, param: current.param });
      });
    }).catch(function () {
      renderGate("error");
    });
  }

  function boot() {
    var route = parseSearch(location.search);
    if (route.kind === "landing") { renderGate("landing"); return; }
    if (route.kind === "error") { renderGate("error"); return; }
    load(route.slug, route.month, route.param);
  }

  return {
    SLUG: SLUG,
    TIERS: TIERS,
    NA: NA,
    parseSearch: parseSearch,
    resolveTier: resolveTier,
    normalizeReport: normalizeReport,
    pickMonth: pickMonth,
    present: present,
    chartModel: chartModel,
    chartHitColWidth: chartHitColWidth,
    monotonePath: monotonePath,
    editStats: editStats,
    fmtCount: fmtCount,
    boot: boot
  };
});
