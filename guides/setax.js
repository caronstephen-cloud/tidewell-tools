/* 2027 US self-employment tax estimate. Browser: window.SETax. Node: module.exports.
   SE tax = 12.4% Social Security on 92.35% of net earnings, up to the wage base less any W-2 Social Security wages,
   plus 2.9% Medicare on all of it. Owed when net earnings are $400 or more. Leaves out income tax and the extra 0.9% Medicare tax. */
(function (root) {
  "use strict";
  const WAGE_BASE = { 2026: 184500, 2027: 192300 };
  function estimate(profit, opts) {
    const year = (opts && opts.year) || 2027;
    const w2 = Math.max(0, Number((opts && opts.w2Wages) || 0));
    profit = Number(profit);
    if (!isFinite(profit) || !isFinite(w2)) throw new Error("Enter numbers only");
    if (!(year in WAGE_BASE)) throw new Error("Year not covered");
    const base = Math.max(0, profit) * 0.9235;
    if (base < 400) return { year, base: r(base), socialSecurity: 0, medicare: 0, total: 0, halfDeduction: 0, quarterly: 0, owes: false };
    const ssBase = Math.min(base, Math.max(0, WAGE_BASE[year] - w2));
    const socialSecurity = ssBase * 0.124, medicare = base * 0.029, total = socialSecurity + medicare;
    return { year, base: r(base), socialSecurity: r(socialSecurity), medicare: r(medicare), total: r(total), halfDeduction: r(total / 2),
      quarterly: r(total / 4), owes: true };
  }
  function r(x) { return Math.round(x * 100) / 100; }
  const api = { WAGE_BASE, estimate };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SETax = api;
})(typeof window !== "undefined" ? window : this);
