/* "What should I charge?" Works back from the take-home pay you want to a price per visit.
   Browser: window.VisitRates. Node: module.exports. */
(function (root) {
  "use strict";
  const DEFAULTS = { takeHome: 30000, weeks: 48, visitsPerWeek: 20, minutes: 45, milesPerVisit: 5, costPerMile: 0.765,
    suppliesPerVisit: 1, yearlyCosts: 1200, taxPercent: 25, feePercent: 3 };

  function quote(input) {
    const p = Object.assign({}, DEFAULTS, input || {});
    for (const [k, v] of Object.entries(p)) if (typeof v !== "number" || !isFinite(v) || v < 0) throw new Error(`${k} must be a number of 0 or more`);
    if (!(p.weeks > 0 && p.weeks <= 52)) throw new Error("weeks must be between 1 and 52");
    if (!(p.visitsPerWeek > 0)) throw new Error("visitsPerWeek must be more than 0");
    if (!(p.minutes > 0)) throw new Error("minutes must be more than 0");
    if (p.taxPercent >= 100 || p.feePercent >= 100) throw new Error("percentages must be under 100");
    const visits = p.weeks * p.visitsPerWeek;
    const profitBeforeTax = p.takeHome / (1 - p.taxPercent / 100);
    const carCosts = visits * p.milesPerVisit * p.costPerMile;
    const supplies = visits * p.suppliesPerVisit;
    const costs = carCosts + supplies + p.yearlyCosts;
    const revenue = (profitBeforeTax + costs) / (1 - p.feePercent / 100);
    const perVisit = revenue / visits;
    const hours = visits * p.minutes / 60;
    const r2 = (x) => Math.round(x * 100) / 100;
    return { visits, hours: r2(hours), revenue: r2(revenue), costs: r2(costs), carCosts: r2(carCosts), supplies: r2(supplies),
      fees: r2(revenue * p.feePercent / 100), taxSetAside: r2(profitBeforeTax - p.takeHome), perVisit: r2(perVisit),
      perVisitRounded: Math.ceil(perVisit - 1e-9), takeHomePerHour: r2(p.takeHome / hours), chargedPerHour: r2(revenue / hours) };
  }
  const api = { DEFAULTS, quote };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.VisitRates = api;
})(typeof window !== "undefined" ? window : this);
