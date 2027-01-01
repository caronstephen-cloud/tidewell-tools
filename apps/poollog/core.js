/* Sitter Log core: data model, scheduling, visit reports, invoices and income. No DOM here.
   Browser: window.SitterCore. Node: module.exports. */
(function (root) {
  "use strict";
  const FREE_CLIENT_LIMIT = 3;
  let CHECKS = [["fed", "Fed"], ["water", "Fresh water"], ["walked", "Walked"], ["potty", "Potty break"],
    ["meds", "Medicine given"], ["litter", "Litter scooped"], ["play", "Play time"], ["mail", "Mail and packages in"],
    ["plants", "Plants watered"], ["lights", "Lights and locks checked"]];
  let DEFAULT_SERVICES = [
    { id: "s-walk30", name: "30-minute walk", price: 20 },
    { id: "s-dropin", name: "Drop-in visit", price: 22 },
    { id: "s-overnight", name: "Overnight stay", price: 75 },
  ];

  let NONE = "your pets";
  /** Switch the checklist, default services and report wording to another trade (see profile.js). */
  function setProfile(p) {
    if (!p) return;
    if (p.checks) CHECKS = p.checks;
    if (p.services) DEFAULT_SERVICES = p.services;
    if (p.none) NONE = p.none;
    api.CHECKS = CHECKS;
    api.DEFAULT_SERVICES = DEFAULT_SERVICES;
  }

  function emptyState() {
    return { version: 1, business: { name: "", sitter: "", phone: "", paymentNote: "" },
      services: DEFAULT_SERVICES.map((s) => Object.assign({}, s)), clients: [], pets: [], visits: [], expenses: [], license: null };
  }

  /* IRS business standard mileage rates, dollars a mile, by the date the miles were driven.
     2025: 70 cents. 2026: 72.5 cents (IR-2025-128), 76 cents from July 1, 2026. 2027: 76.5 cents (IR-2026-155, Notice 2027-2). */
  const MILEAGE_RATES = [["2025-01-01", 0.70], ["2026-01-01", 0.725], ["2026-07-01", 0.76], ["2027-01-01", 0.765]];
  const RATES_KNOWN_THROUGH = "2027-12-31";
  function mileageRate(date) {
    if (date < MILEAGE_RATES[0][0] || date > RATES_KNOWN_THROUGH) return null;
    let r = null;
    for (const [from, rate] of MILEAGE_RATES) if (date >= from) r = rate;
    return r;
  }

  // No "gas" category: the standard mileage rate already covers gas, so adding it as well would count it twice.
  const EXPENSE_CATEGORIES = ["Supplies", "Parking and tolls", "Phone", "Insurance", "Equipment", "Advertising", "Training", "Other"];
  function addExpense(state, data) {
    req(ISO.test(data.date || ""), "Pick a date");
    const amount = Number(data.amount);
    req(isFinite(amount) && amount > 0, "Amount must be more than 0");
    const category = EXPENSE_CATEGORIES.includes(data.category) ? data.category : "Other";
    if (!state.expenses) state.expenses = [];
    const x = { id: newId("x"), date: data.date, amount: round2(amount), category, note: String(data.note || "").trim() };
    state.expenses.push(x);
    return x;
  }
  function deleteExpense(state, id) {
    const n = (state.expenses || []).length;
    state.expenses = (state.expenses || []).filter((x) => x.id !== id);
    req(state.expenses.length < n, "Not found");
  }

  /** Tax-time totals for a year: income, business miles with the IRS rate on each visit's date, and expenses by category.
      Not tax advice: the standard mileage rate and actual car costs can't both be claimed for the same car. */
  function yearSummary(state, year) {
    const y = String(year);
    const done = state.visits.filter((v) => v.status === "done" && v.date.startsWith(y));
    const earned = round2(done.reduce((s, v) => s + v.price, 0));
    const collected = round2(done.filter((v) => v.paid).reduce((s, v) => s + v.price, 0));
    let miles = 0, mileage = 0, unrated = 0;
    for (const v of done) {
      const m = Number(v.miles) || 0;
      if (!m) continue;
      miles += m;
      const r = mileageRate(v.date);
      if (r == null) unrated += m; else mileage += m * r;
    }
    const byCategory = {};
    for (const x of (state.expenses || []).filter((e) => e.date.startsWith(y))) byCategory[x.category] = round2((byCategory[x.category] || 0) + x.amount);
    const expenses = round2(Object.values(byCategory).reduce((s, a) => s + a, 0));
    mileage = round2(mileage);
    return { year: y, visits: done.length, earned, collected, miles: round2(miles), mileage, unratedMiles: round2(unrated),
      byCategory, expenses, net: round2(earned - mileage - expenses) };
  }

  const SCHEDULE_C = { "Supplies": "Schedule C line 22", "Parking and tolls": "add to line 9 with the miles", "Insurance": "line 15 if business insurance",
    "Advertising": "line 8", "Training": "Part V, other expenses" };
  /** Plain-text year summary to hand to a tax preparer. Line hints are the usual places, not advice. */
  function yearReport(state, year) {
    const y = yearSummary(state, year);
    const money = (x) => "$" + x.toFixed(2);
    const lines = [`${state.business.name || "My business"}: ${y.year} summary`, ""];
    lines.push(`Income from ${y.visits} finished visits: ${money(y.earned)} (Schedule C line 1). Collected so far: ${money(y.collected)}.`);
    const months = [];
    for (let m = 1; m <= 12; m++) {
      const s = monthSummary(state, `${y.year}-${String(m).padStart(2, "0")}`);
      if (s.visits) months.push(`  ${y.year}-${String(m).padStart(2, "0")}: ${s.visits} visit${s.visits === 1 ? "" : "s"}, ${money(s.earned)}`);
    }
    if (months.length) lines.push("By month:", ...months);
    lines.push("", `Business miles: ${y.miles}, or ${money(y.mileage)} at the IRS standard rate for each visit's date (line 9).`);
    if (y.unratedMiles) lines.push(`${y.unratedMiles} of those miles are on dates with no rate in this app; work them out separately.`);
    const cats = Object.entries(y.byCategory);
    lines.push("", `Expenses: ${money(y.expenses)}`);
    for (const [k, a] of cats) lines.push(`  ${k}: ${money(a)}${SCHEDULE_C[k] ? " (" + SCHEDULE_C[k] + ")" : " (ask your preparer)"}`);
    lines.push("", `Income less miles and expenses: ${money(y.net)}`, "",
      "Made with a record-keeping app. Line numbers are where these usually go; your preparer decides.");
    return lines.join("\n");
  }

  function expensesCsv(state, year) {
    const rows = [["Date", "Category", "Amount", "Note"]];
    (state.expenses || []).filter((x) => x.date.startsWith(String(year))).sort((a, b) => a.date.localeCompare(b.date))
      .forEach((x) => rows.push([x.date, x.category, x.amount.toFixed(2), x.note]));
    return rows.map((r) => r.map(csvCell).join(",")).join("\n") + "\n";
  }

  let counter = 0;
  function newId(prefix) {
    counter += 1;
    return `${prefix}-${Date.now().toString(36)}-${counter.toString(36)}`;
  }

  function req(cond, msg) { if (!cond) throw new Error(msg); }
  const ISO = /^\d{4}-\d{2}-\d{2}$/;

  function addClient(state, data, isPro) {
    req(data && String(data.name || "").trim(), "Client name is required");
    if (!isPro) req(state.clients.length < FREE_CLIENT_LIMIT, `The free version holds ${FREE_CLIENT_LIMIT} clients. Unlock Pro for unlimited clients.`);
    const c = { id: newId("c"), name: data.name.trim(), phone: data.phone || "", email: data.email || "",
      address: data.address || "", access: data.access || "", notes: data.notes || "" };
    state.clients.push(c);
    return c;
  }

  function addPet(state, data) {
    req(state.clients.some((c) => c.id === data.clientId), "Pick a client");
    req(String(data.name || "").trim(), "Name is required");
    const p = { id: newId("p"), clientId: data.clientId, name: data.name.trim() };
    for (const [k, v] of Object.entries(data)) if (!(k in p) && typeof v === "string") p[k] = v;
    state.pets.push(p);
    return p;
  }

  function addService(state, data) {
    req(String(data.name || "").trim(), "Service name is required");
    const price = Number(data.price);
    req(isFinite(price) && price >= 0, "Price must be 0 or more");
    const s = { id: newId("s"), name: data.name.trim(), price };
    state.services.push(s);
    return s;
  }

  /** Removes a service from the list. Booked and finished visits keep their own name and price. */
  function deleteService(state, id) {
    const n = state.services.length;
    req(n > 1, "Keep at least one service");
    state.services = state.services.filter((x) => x.id !== id);
    req(state.services.length < n, "Service not found");
  }

  /** Schedule one visit, or a repeating set: repeat = { every: "day"|"week"|"2weeks"|"4weeks", until: "YYYY-MM-DD" }. */
  function updateClient(state, id, data) {
    const c = state.clients.find((x) => x.id === id);
    req(c, "Client not found");
    if ("name" in data) req(String(data.name || "").trim(), "Client name is required");
    for (const k of ["name", "phone", "email", "address", "access", "notes"]) if (k in data) c[k] = String(data[k]).trim();
    return c;
  }

  /** Removes the client, their pets and their visits that aren't done yet. Finished visits stay for your income records. */
  function deleteClient(state, id) {
    const c = state.clients.find((x) => x.id === id);
    req(c, "Client not found");
    state.clients = state.clients.filter((x) => x.id !== id);
    state.pets = state.pets.filter((p) => p.clientId !== id);
    const before = state.visits.length;
    state.visits = state.visits.filter((v) => v.clientId !== id || v.status === "done");
    for (const v of state.visits) if (v.clientId === id) v.clientName = c.name;
    return before - state.visits.length;
  }

  function deletePet(state, id) {
    const n = state.pets.length;
    state.pets = state.pets.filter((p) => p.id !== id);
    req(state.pets.length < n, "Not found");
  }

  function deleteVisit(state, id) {
    const v = state.visits.find((x) => x.id === id);
    req(v, "Visit not found");
    req(v.status !== "done", "Finished visits are kept for your records. Mark them paid instead.");
    state.visits = state.visits.filter((x) => x.id !== id);
  }

  function reopenVisit(state, id) {
    const v = state.visits.find((x) => x.id === id);
    req(v, "Visit not found");
    req(!v.paid, "This visit is already paid");
    v.status = "scheduled";
    return v;
  }

  function scheduleVisits(state, data) {
    const client = state.clients.find((c) => c.id === data.clientId);
    req(client, "Pick a client");
    const service = state.services.find((s) => s.id === data.serviceId);
    req(service, "Pick a service");
    req(ISO.test(data.date || ""), "Pick a date");
    const dates = [data.date];
    if (data.repeat && data.repeat.until) {
      req(ISO.test(data.repeat.until) && data.repeat.until >= data.date, "The repeat end date must be on or after the first visit");
      const step = { day: 1, week: 7, "2weeks": 14, "4weeks": 28 }[data.repeat.every];
      req(step, "Pick how often it repeats");
      let d = addDays(data.date, step);
      while (d <= data.repeat.until && dates.length < 366) { dates.push(d); d = addDays(d, step); }
    }
    const made = dates.map((date) => ({ id: newId("v"), clientId: client.id, serviceId: service.id, serviceName: service.name,
      price: service.price, date, time: data.time || "", status: "scheduled", checks: {}, notes: "", paid: false }));
    state.visits.push(...made);
    return made;
  }

  function completeVisit(state, visitId, checks, notes, miles, price) {
    const v = state.visits.find((x) => x.id === visitId);
    req(v, "Visit not found");
    req(v.status !== "cancelled", "This visit was cancelled");
    v.status = "done";
    v.checks = Object.assign({}, checks || {});
    v.notes = notes || "";
    const m = Number(miles || 0);
    req(isFinite(m) && m >= 0 && m < 2000, "Miles must be a number from 0 up");
    v.miles = round2(m);
    if (price !== undefined && price !== null && price !== "") {
      const p = Number(price);
      req(isFinite(p) && p >= 0, "Price must be 0 or more");
      v.price = round2(p);
    }
    return v;
  }

  function cancelVisit(state, visitId) {
    const v = state.visits.find((x) => x.id === visitId);
    req(v, "Visit not found");
    v.status = "cancelled";
    return v;
  }

  function visitsOn(state, date) {
    return state.visits.filter((v) => v.date === date && v.status !== "cancelled")
      .sort((a, b) => (a.time || "99").localeCompare(b.time || "99"));
  }

  function petsOf(state, clientId) { return state.pets.filter((p) => p.clientId === clientId); }

  function prettyDate(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  }

  /** Plain-text visit report to send the owner. */
  function visitReport(state, visitId) {
    const v = state.visits.find((x) => x.id === visitId);
    req(v, "Visit not found");
    const client = state.clients.find((c) => c.id === v.clientId);
    const pets = petsOf(state, v.clientId).map((p) => p.name);
    const names = pets.length ? joinNames(pets) : NONE;
    const first = (client.name.split(" ")[0] || client.name);
    const done = CHECKS.filter(([k]) => v.checks[k]).map(([, label]) => label.toLowerCase());
    const lines = [`Hi ${first}, here's today's update for ${names}.`,
      `${v.serviceName}, ${prettyDate(v.date)}${v.time ? " at " + v.time : ""}.`];
    if (done.length) lines.push(`Done: ${done.join(", ")}.`);
    if (v.notes) lines.push(v.notes);
    lines.push(state.business.sitter ? `— ${state.business.sitter}` : "");
    return lines.filter(Boolean).join("\n");
  }

  function joinNames(n) {
    if (n.length === 1) return n[0];
    return n.slice(0, -1).join(", ") + " and " + n[n.length - 1];
  }

  /** Invoice for a client's completed, unpaid visits in a date range (inclusive). */
  function invoice(state, clientId, from, to) {
    const client = state.clients.find((c) => c.id === clientId);
    req(client, "Pick a client");
    const lines = state.visits.filter((v) => v.clientId === clientId && v.status === "done" && !v.paid &&
      (!from || v.date >= from) && (!to || v.date <= to)).sort((a, b) => a.date.localeCompare(b.date));
    const total = round2(lines.reduce((s, v) => s + v.price, 0));
    const text = [`Invoice for ${client.name}`, state.business.name || "", "",
      ...lines.map((v) => `${prettyDate(v.date)}  ${v.serviceName}  $${v.price.toFixed(2)}`), "",
      `Total due: $${total.toFixed(2)}`, state.business.paymentNote || ""].filter((x, i, a) => !(x === "" && a[i - 1] === "")).join("\n").trim();
    return { client, lines, total, text };
  }

  function markPaid(state, visitIds) {
    let n = 0;
    for (const v of state.visits) if (visitIds.includes(v.id) && v.status === "done") { v.paid = true; n++; }
    return n;
  }

  /** Income for a month "YYYY-MM": earned (done) and collected (done and paid). */
  function monthSummary(state, ym) {
    const vs = state.visits.filter((v) => v.date.startsWith(ym) && v.status === "done");
    const earned = round2(vs.reduce((s, v) => s + v.price, 0));
    const collected = round2(vs.filter((v) => v.paid).reduce((s, v) => s + v.price, 0));
    return { visits: vs.length, earned, collected, unpaid: round2(earned - collected) };
  }

  function unpaidTotal(state) {
    return round2(state.visits.filter((v) => v.status === "done" && !v.paid).reduce((s, v) => s + v.price, 0));
  }

  function incomeCsv(state, year) {
    const rows = [["Date", "Client", "Service", "Price", "Paid", "Miles"]];
    const byId = Object.fromEntries(state.clients.map((c) => [c.id, c.name]));
    for (const v of state.visits) if (v.clientName && !byId[v.clientId]) byId[v.clientId] = v.clientName;
    state.visits.filter((v) => v.status === "done" && v.date.startsWith(String(year)))
      .sort((a, b) => a.date.localeCompare(b.date))
      .forEach((v) => rows.push([v.date, byId[v.clientId] || "", v.serviceName, v.price.toFixed(2), v.paid ? "yes" : "no", String(v.miles || 0)]));
    return rows.map((r) => r.map(csvCell).join(",")).join("\n") + "\n";
  }

  function csvCell(s) {
    s = String(s);
    if (/^[=+\-@]/.test(s)) s = "'" + s; // keep spreadsheet apps from running it as a formula
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function addDays(iso, n) {
    const [y, m, d] = iso.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + n));
    return dt.toISOString().slice(0, 10);
  }

  function round2(x) { return Math.round(x * 100) / 100; }

  function exportBackup(state) { return JSON.stringify(state); }

  function importBackup(text) {
    let s;
    try { s = JSON.parse(text); } catch (e) { throw new Error("That file isn't a backup from this app"); }
    req(s && s.version === 1 && Array.isArray(s.clients) && Array.isArray(s.visits) && Array.isArray(s.pets) && Array.isArray(s.services),
      "That file isn't a backup from this app");
    if (!Array.isArray(s.expenses)) s.expenses = [];
    return s;
  }

  const api = { FREE_CLIENT_LIMIT, CHECKS, DEFAULT_SERVICES, setProfile, emptyState, addClient, updateClient, deleteClient, addPet,
    deletePet, deleteVisit, reopenVisit, addService, deleteService, scheduleVisits,
    completeVisit, cancelVisit, visitsOn, petsOf, visitReport, invoice, markPaid, monthSummary, unpaidTotal, incomeCsv,
    addDays, exportBackup, importBackup, prettyDate, mileageRate, EXPENSE_CATEGORIES, addExpense, deleteExpense, yearSummary, expensesCsv, yearReport };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SitterCore = api;
})(typeof window !== "undefined" ? window : this);
