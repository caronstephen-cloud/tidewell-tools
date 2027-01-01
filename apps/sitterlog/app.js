/* Sitter Log UI. All data stays in this browser (localStorage). */
(function () {
  "use strict";
  const C = window.SitterCore, L = window.SitterLicense, P = window.SitterProfile;
  C.setProfile(P);
  const KEY = P.id + ".v1";
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const $ = (s, el) => (el || document).querySelector(s);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const money = (x) => "$" + Number(x).toFixed(2);

  let state = load();
  let pro = false;
  let tab = "today";
  let viewDate = today();
  let openVisit = null;
  let lastInvoice = null;
  let editClient = null;
  let showDetails = null;

  function load() {
    try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.version === 1) { if (!Array.isArray(s.expenses)) s.expenses = []; return s; } } catch (e) { /* fresh start */ }
    return C.emptyState();
  }
  function save() { localStorage.setItem(KEY, JSON.stringify(state)); }
  function flash(msg, bad) { const el = $("#flash"); el.textContent = msg; el.className = bad ? "flash bad" : "flash"; setTimeout(() => { if (el.textContent === msg) el.textContent = ""; }, 4000); }
  function act(fn) { try { fn(); save(); render(); } catch (e) { flash(e.message, true); } }
  const clientName = (id) => (state.clients.find((c) => c.id === id) || {}).name ||
    ((state.visits.find((v) => v.clientId === id && v.clientName) || {}).clientName) || "Former client";
  const confirmed = (msg) => (typeof window.confirm === "function" ? window.confirm(msg) : true);
  const petNames = (id) => C.petsOf(state, id).map((p) => p.name).join(", ");
  const opts = (list, label) => list.map((x) => `<option value="${esc(x.id)}">${esc(label(x))}</option>`).join("");

  function copy(text) {
    if (navigator.share) { navigator.share({ text }).catch(() => {}); return; }
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => flash("Copied"), () => flash("Select the text and copy it", true));
  }

  function taxCard() {
    const y = C.yearSummary(state, today().slice(0, 4));
    const cats = Object.entries(y.byCategory).map(([k, a]) => `<li>${esc(k)}: ${money(a)}</li>`).join("");
    return `<div class="card" id="taxCard"><h2>${y.year} so far, for tax time</h2><ul class="list">
      <li>Income from finished visits: ${money(y.earned)} <span class="muted">(${money(y.collected)} collected)</span></li>
      <li>Business miles: ${y.miles} <span class="muted">= ${money(y.mileage)} at the IRS standard rate</span></li>
      <li>Expenses: ${money(y.expenses)}</li>${cats ? `<ul>${cats}</ul>` : ""}
      <li><b>Income less miles and expenses: ${money(y.net)}</b></li></ul>
      ${y.unratedMiles ? `<p class="muted">${y.unratedMiles} miles are on dates with no IRS rate in this app yet, so they aren't counted in dollars.</p>` : ""}
      <div class="row"><button class="ghost" data-do="yearReport">Copy or share the year summary</button></div>
      <p class="muted">A running total to help with your records, not tax advice. The mileage rate covers gas and other car costs, so don't add those as expenses too.</p></div>`;
  }
  function expList() {
    const xs = (state.expenses || []).filter((x) => x.date.startsWith(today().slice(0, 4))).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20);
    if (!xs.length) return "";
    return `<h2>Recent expenses</h2><ul class="list">${xs.map((x) => `<li class="rowli"><span>${esc(C.prettyDate(x.date))} · ${esc(x.category)} · ${money(x.amount)}${x.note ? " · " + esc(x.note) : ""}</span>
      <button class="ghost small" data-do="delexp" data-id="${x.id}" aria-label="Delete this expense">Delete</button></li>`).join("")}</ul>`;
  }

  const views = {
    today() {
      const vs = C.visitsOn(state, viewDate);
      const rows = vs.map((v) => {
        const done = v.status === "done";
        const form = openVisit === v.id ? `<div class="checks">${C.CHECKS.map(([k, lab]) => `<label><input type="checkbox" name="${k}"> ${lab}</label>`).join("")}
            <textarea name="notes" placeholder="Notes for the client"></textarea>
            <label>Business miles for this visit <input type="number" name="miles" min="0" step="0.1" inputmode="decimal" placeholder="0"></label>
            <label>Price for this visit, with any extras <input type="number" name="price" min="0" step="0.01" inputmode="decimal" value="${v.price}"></label><button data-do="finish" data-id="${v.id}">Save visit</button></div>` : "";
        const c = state.clients.find((x) => x.id === v.clientId) || {};
        const details = showDetails === v.id ? `<div class="details">${c.phone ? `<div>Phone: <a href="tel:${esc(c.phone.replace(/[^0-9+]/g, ""))}">${esc(c.phone)}</a></div>` : ""}
          ${c.address ? `<div>Address: ${esc(c.address)}</div>` : ""}${c.access ? `<div>Access: ${esc(c.access)}</div>` : ""}${c.notes ? `<div>Notes: ${esc(c.notes)}</div>` : ""}
          ${C.petsOf(state, v.clientId).map((p) => `<div><b>${esc(p.name)}</b> ${P.fields.filter(([k]) => p[k]).map(([k, lab]) => `· ${esc(lab)}: ${esc(p[k])}`).join(" ")}</div>`).join("")}</div>` : "";
        return `<li class="visit ${done ? "done" : ""}"><div><b>${esc(v.time || "Any time")}</b> · ${esc(clientName(v.clientId))}
          <span class="muted">${esc(petNames(v.clientId))} · ${esc(v.serviceName)} · ${money(v.price)}${v.paid ? " · paid" : ""}</span></div>
          <div class="row">${done ? `<button data-do="report" data-id="${v.id}">Send report</button>${v.paid ? "" : `<button class="ghost" data-do="reopen" data-id="${v.id}">Reopen</button>`}<span class="ok">Done</span>`
            : `<button data-do="open" data-id="${v.id}">Complete</button><button class="ghost" data-do="cancel" data-id="${v.id}">Cancel visit</button>`}
            <button class="ghost" data-do="details" data-id="${v.id}">${showDetails === v.id ? "Hide details" : "Details"}</button></div>${details}${form}</li>`;
      }).join("");
      return `<div class="row"><input type="date" id="viewDate" value="${viewDate}"><button class="ghost" data-do="prev">‹</button><button class="ghost" data-do="next">›</button></div>
        <h2>${esc(C.prettyDate(viewDate))}</h2>${rows ? `<ul class="list">${rows}</ul>` : `<p class="muted">No visits on this day.</p>`}
        <p class="muted">Unpaid so far: ${money(C.unpaidTotal(state))}</p>`;
    },
    schedule() {
      if (!state.clients.length) return `<p>Add a client first.</p>`;
      const upcoming = state.visits.filter((v) => v.status === "scheduled" && v.date >= today() && v.date <= C.addDays(today(), 14))
        .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
        .map((v) => `<li class="rowli"><span>${esc(C.prettyDate(v.date))} ${esc(v.time)} · ${esc(clientName(v.clientId))} · ${esc(v.serviceName)}</span>
          <button class="ghost small" data-do="delvisit" data-id="${v.id}" aria-label="Delete this visit">Delete</button></li>`).join("");
      return `<form id="schedForm" class="card"><h2>Book visits</h2>
        <label>Client <select name="clientId">${opts(state.clients, (c) => c.name)}</select></label>
        <label>Service <select name="serviceId">${opts(state.services, (s) => `${s.name} (${money(s.price)})`)}</select></label>
        <label>First date <input type="date" name="date" value="${today()}" required></label>
        <label>Time <input type="time" name="time"></label>
        <label>Repeat <select name="every"><option value="">Just once</option><option value="day">Every day</option><option value="week">Every week</option><option value="2weeks">Every 2 weeks</option><option value="4weeks">Every 4 weeks</option></select></label>
        <label>Until <input type="date" name="until"></label>
        <button>Book</button></form><h2>Next 14 days</h2>${upcoming ? `<ul class="list">${upcoming}</ul>` : `<p class="muted">Nothing booked.</p>`}`;
    },
    clients() {
      const list = state.clients.map((c) => editClient === c.id ? `<li><form id="editClientForm" data-id="${c.id}">
          <label>Name <input name="name" value="${esc(c.name)}" required></label><label>Phone <input name="phone" value="${esc(c.phone)}" inputmode="tel"></label>
          <label>Email <input name="email" type="email" value="${esc(c.email)}"></label><label>Address <input name="address" value="${esc(c.address)}"></label>
          <label>Key, lockbox or alarm notes <input name="access" value="${esc(c.access)}"></label><label>Notes <input name="notes" value="${esc(c.notes)}"></label>
          <button>Save</button><button type="button" class="ghost" data-do="editdone">Close</button></form></li>`
        : `<li><b>${esc(c.name)}</b> <span class="muted">${esc(c.phone)} ${esc(c.address)}</span>
        ${c.access ? `<div class="muted">Access: ${esc(c.access)}</div>` : ""}
        <div>${C.petsOf(state, c.id).map((p) => `<span class="pet">${esc(p.name)}${P.fields[0] && p[P.fields[0][0]] ? " (" + esc(p[P.fields[0][0]]) + ")" : ""}
          <button class="x" data-do="delpet" data-id="${p.id}" aria-label="Remove ${esc(p.name)}">×</button></span>`).join(" ")}</div>
        <div class="row"><button class="ghost small" data-do="edit" data-id="${c.id}">Edit</button><button class="ghost small" data-do="delclient" data-id="${c.id}">Delete</button></div></li>`).join("");
      const limit = pro ? "" : `<p class="muted">Free version: ${state.clients.length} of ${C.FREE_CLIENT_LIMIT} clients.</p>`;
      return `${limit}<form id="clientForm" class="card"><h2>New client</h2>
        <label>Name <input name="name" required></label><label>Phone <input name="phone"></label><label>Email <input name="email" type="email"></label>
        <label>Address <input name="address"></label><label>Key, lockbox or alarm notes <input name="access"></label><button>Add client</button></form>
        ${state.clients.length ? `<form id="petForm" class="card"><h2>New ${esc(P.subject)}</h2><label>Client <select name="clientId">${opts(state.clients, (c) => c.name)}</select></label>
        <label>Name <input name="name" required></label>${P.fields.map(([k, lab]) => `<label>${esc(lab)} <input name="${k}"></label>`).join("")}
        <button>Add ${esc(P.subject)}</button></form>` : ""}
        <ul class="list">${list}</ul>`;
    },
    money() {
      const ym = today().slice(0, 7);
      const m = C.monthSummary(state, ym);
      const inv = lastInvoice ? `<pre id="invText">${esc(lastInvoice.text)}</pre><div class="row"><button data-do="copyInv">Copy or share</button>
        <button class="ghost" data-do="paid">Mark these ${lastInvoice.lines.length} visits paid</button></div>` : "";
      return `<div class="stats"><div><span>${m.visits}</span>visits this month</div><div><span>${money(m.earned)}</span>earned</div>
        <div><span>${money(m.collected)}</span>collected</div><div><span>${money(C.unpaidTotal(state))}</span>unpaid, all time</div></div>
        ${state.clients.length ? `<form id="invForm" class="card"><h2>Invoice</h2><label>Client <select name="clientId">${opts(state.clients, (c) => c.name)}</select></label>
        <label>From <input type="date" name="from"></label><label>To <input type="date" name="to" value="${today()}"></label><button>Make invoice</button></form>${inv}` : ""}
        ${taxCard()}
        <form id="expForm" class="card"><h2>Add an expense</h2><label>Date <input type="date" name="date" value="${today()}" required></label>
        <label>Amount <input type="number" name="amount" step="0.01" min="0.01" inputmode="decimal" required></label>
        <label>Category <select name="category">${C.EXPENSE_CATEGORIES.map((c) => `<option>${esc(c)}</option>`).join("")}</select></label>
        <label>Note <input name="note" placeholder="What it was for"></label><button>Add expense</button></form>
        ${expList()}
        <div class="card"><h2>Year files (CSV)</h2>${pro ? `<button data-do="csv">Download ${today().slice(0, 4)} income</button> <button class="ghost" data-do="expcsv">Download ${today().slice(0, 4)} expenses</button>` : `<p class="muted">A Pro feature.</p>`}</div>`;
    },
    settings() {
      const b = state.business;
      return `<form id="bizForm" class="card"><h2>Your business</h2><label>Business name <input name="name" value="${esc(b.name)}"></label>
        <label>Your name (signs reports) <input name="sitter" value="${esc(b.sitter)}"></label><label>Phone <input name="phone" value="${esc(b.phone)}"></label>
        <label>How to pay you (shown on invoices) <input name="paymentNote" value="${esc(b.paymentNote)}"></label><button>Save</button></form>
        <form id="svcForm" class="card"><h2>Services</h2><ul class="list">${state.services.map((s) => `<li class="rowli"><span>${esc(s.name)} · ${money(s.price)}</span>
          <button type="button" class="ghost small" data-do="delsvc" data-id="${s.id}" aria-label="Remove ${esc(s.name)}">Remove</button></li>`).join("")}</ul>
        <label>Name <input name="name" required></label><label>Price <input name="price" type="number" step="0.01" min="0" required></label><button>Add service</button></form>
        <div class="card"><h2>Backup</h2>${pro ? `<button data-do="backup">Download backup</button><label>Restore <input type="file" id="restore" accept=".json,application/json"></label>`
          : `<p class="muted">Backups are a Pro feature. Your data lives only in this browser.</p>`}</div>
        <div class="card"><h2>Help</h2><p><a href="help.html">Questions and answers</a>, including how to keep your data safe when you change phones.</p></div>
        <form id="licForm" class="card"><h2>${pro ? "Pro is unlocked" : "Unlock Pro"}</h2>${pro ? `<p>Thank you! Unlimited clients, backups and CSV export are on.</p>` :
          `<p>Pro adds unlimited clients, backups, and income and expense files for tax time, for one payment.</p><label>License key <input name="key" autocomplete="off"></label><button>Unlock</button>
          <p><a href="https://payhip.com/b/iDHyd" data-link="PAYHIP_SITTERLOG">Buy Pro</a></p>`}</form>`;
    },
  };

  function render() {
    document.querySelectorAll("nav button").forEach((b) => b.classList.toggle("on", b.dataset.tab === tab));
    $("#main").innerHTML = views[tab]();
    $("#plan").textContent = pro ? "Pro" : "Free";
  }

  function formData(form) { return Object.fromEntries(new FormData(form).entries()); }

  document.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target, d = formData(f);
    if (f.id === "clientForm") act(() => { C.addClient(state, d, pro); flash("Client added"); });
    if (f.id === "petForm") act(() => { C.addPet(state, d); flash(cap(P.subject) + " added"); });
    if (f.id === "schedForm") act(() => {
      const made = C.scheduleVisits(state, { clientId: d.clientId, serviceId: d.serviceId, date: d.date, time: d.time,
        repeat: d.every && d.until ? { every: d.every, until: d.until } : null });
      flash(`${made.length} visit${made.length === 1 ? "" : "s"} booked`);
    });
    if (f.id === "invForm") act(() => { lastInvoice = C.invoice(state, d.clientId, d.from, d.to); });
    if (f.id === "editClientForm") act(() => { C.updateClient(state, f.dataset.id, d); editClient = null; flash("Saved"); });
    if (f.id === "bizForm") act(() => { Object.assign(state.business, d); flash("Saved"); });
    if (f.id === "expForm") act(() => { C.addExpense(state, d); flash("Expense added"); });
    if (f.id === "svcForm") act(() => { C.addService(state, d); flash("Service added"); });
    if (f.id === "licForm") {
      const ok = await L.verify(d.key);
      if (ok) { state.license = d.key.trim(); pro = true; save(); render(); flash("Pro unlocked"); } else flash("That key didn't work. Check it and try again.", true);
    }
  });

  document.addEventListener("click", (e) => {
    const t = e.target.closest("button, a");
    if (!t) return;
    if (t.dataset.tab) { tab = t.dataset.tab; lastInvoice = null; render(); return; }
    const id = t.dataset.id;
    switch (t.dataset.do) {
      case "prev": viewDate = C.addDays(viewDate, -1); openVisit = null; render(); break;
      case "next": viewDate = C.addDays(viewDate, 1); openVisit = null; render(); break;
      case "open": openVisit = id; render(); break;
      case "cancel": if (confirmed("Cancel this visit?")) act(() => C.cancelVisit(state, id)); break;
      case "details": showDetails = showDetails === id ? null : id; render(); break;
      case "reopen": act(() => C.reopenVisit(state, id)); break;
      case "delvisit": if (confirmed("Delete this booked visit?")) act(() => { C.deleteVisit(state, id); flash("Visit deleted"); }); break;
      case "edit": editClient = id; render(); break;
      case "editdone": editClient = null; render(); break;
      case "delpet": if (confirmed("Remove this " + P.subject + "?")) act(() => C.deletePet(state, id)); break;
      case "delclient": if (confirmed("Delete this client and their booked visits? Finished visits stay in your income.")) act(() => { const n = C.deleteClient(state, id); flash(`Client deleted${n ? `, with ${n} booked visit${n === 1 ? "" : "s"}` : ""}`); }); break;
      case "finish": {
        const box = t.closest(".checks");
        const checks = {};
        box.querySelectorAll("input[type=checkbox]").forEach((c) => { checks[c.name] = c.checked; });
        act(() => { C.completeVisit(state, id, checks, $("textarea", box).value, $("input[name=miles]", box).value, $("input[name=price]", box).value); openVisit = null; });
        break;
      }
      case "report": copy(C.visitReport(state, id)); break;
      case "copyInv": copy(lastInvoice.text); break;
      case "paid": act(() => { const n = C.markPaid(state, lastInvoice.lines.map((v) => v.id)); lastInvoice = null; flash(`${n} visits marked paid`); }); break;
      case "csv": download(`${P.id}-income-${today().slice(0, 4)}.csv`, C.incomeCsv(state, today().slice(0, 4)), "text/csv"); break;
      case "yearReport": copy(C.yearReport(state, today().slice(0, 4))); break;
      case "delsvc": if (confirmed("Remove this service? Visits already booked keep their price.")) act(() => C.deleteService(state, id)); break;
      case "delexp": if (confirmed("Delete this expense?")) act(() => C.deleteExpense(state, id)); break;
      case "expcsv": download(`${P.id}-expenses-${today().slice(0, 4)}.csv`, C.expensesCsv(state, today().slice(0, 4)), "text/csv"); break;
      case "backup": download(`${P.id}-backup-${today()}.json`, C.exportBackup(state), "application/json"); break;
    }
  });

  document.addEventListener("change", (e) => {
    if (e.target.id === "viewDate") { viewDate = e.target.value || today(); render(); }
    if (e.target.id === "restore" && e.target.files[0]) {
      e.target.files[0].text().then((txt) => act(() => {
        const s = C.importBackup(txt);
        s.license = state.license;
        state = s;
        flash("Backup restored");
      }));
    }
  });

  function download(name, text, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
  }

  async function start() {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    if (state.license) pro = !!(await L.verify(state.license));
    render();
    if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
  }
  window.SitterApp = { getState: () => state, isPro: () => pro };
  start();
})();
