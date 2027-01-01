/* 3D print job pricing: cost, fail-rate allowance, labor, markup and marketplace fees.
   Browser: window.PrintPricing. Node: module.exports. */
(function (root) {
  "use strict";
  const DEFAULTS = {
    filamentPerKg: 20, grams: 120, hours: 6, watts: 150, kwhPrice: 0.16,
    printerCost: 600, printerLifeHours: 5000, maintPerHour: 0.05, failRate: 10,
    laborMinutes: 15, laborPerHour: 20, packaging: 1.5, markup: 40,
    feePercent: 9.5, feeFixed: 0.45,
  };

  function price(input) {
    const p = Object.assign({}, DEFAULTS, input || {});
    for (const [k, v] of Object.entries(p)) {
      if (typeof v !== "number" || !isFinite(v) || v < 0) throw new Error(`${k} must be a number of 0 or more`);
    }
    if (p.failRate >= 100) throw new Error("failRate must be under 100");
    if (p.feePercent >= 100) throw new Error("feePercent must be under 100");
    if (p.printerLifeHours === 0) throw new Error("printerLifeHours must be more than 0");
    const material = p.filamentPerKg * p.grams / 1000;
    const electricity = p.watts / 1000 * p.hours * p.kwhPrice;
    const machine = p.printerCost / p.printerLifeHours * p.hours + p.maintPerHour * p.hours;
    const printCost = material + electricity + machine;
    const withFails = printCost / (1 - p.failRate / 100);
    const labor = p.laborMinutes / 60 * p.laborPerHour;
    const totalCost = withFails + labor + p.packaging;
    const target = totalCost * (1 + p.markup / 100); // what you want to keep after fees
    const listPrice = (target + p.feeFixed) / (1 - p.feePercent / 100);
    const fees = listPrice * p.feePercent / 100 + p.feeFixed;
    const profit = listPrice - fees - totalCost;
    const r = (x) => Math.round(x * 100) / 100;
    return {
      material: r(material), electricity: r(electricity), machine: r(machine), failAllowance: r(withFails - printCost),
      labor: r(labor), packaging: r(p.packaging), totalCost: r(totalCost), listPrice: r(listPrice), fees: r(fees),
      profit: r(profit), margin: listPrice > 0 ? r(profit / listPrice * 100) : 0,
    };
  }

  const api = { DEFAULTS, price };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PrintPricing = api;
})(typeof window !== "undefined" ? window : this);
