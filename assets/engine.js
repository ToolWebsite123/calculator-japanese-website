/* 電卓・計算サイト engine — exact rational arithmetic, safe parser (no eval).
   Works in browser (window.CalcEngine) and Node (module.exports) for tests. */
(function (global) {
  'use strict';

  class CalcError extends Error {}

  /* ---------- Rational numbers (BigInt numerator / denominator) ---------- */
  function bgcd(a, b) {
    a = a < 0n ? -a : a; b = b < 0n ? -b : b;
    while (b) { const t = a % b; a = b; b = t; }
    return a || 1n;
  }
  function rat(n, d) {
    d = d === undefined ? 1n : d;
    if (d === 0n) throw new CalcError('0では割れません');
    if (d < 0n) { n = -n; d = -d; }
    const g = bgcd(n, d);
    return { n: n / g, d: d / g };
  }
  function ratFromString(s) {
    s = String(s).trim().replace(/,/g, '');
    if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(s)) throw new CalcError('数字を確認してください');
    const neg = s.startsWith('-');
    s = s.replace(/^[+-]/, '');
    const [int, frac = ''] = s.split('.');
    let n = BigInt((int || '0') + frac);
    if (neg) n = -n;
    return rat(n, 10n ** BigInt(frac.length));
  }
  const R = {
    add: (a, b) => rat(a.n * b.d + b.n * a.d, a.d * b.d),
    sub: (a, b) => rat(a.n * b.d - b.n * a.d, a.d * b.d),
    mul: (a, b) => rat(a.n * b.n, a.d * b.d),
    div: (a, b) => {
      if (b.n === 0n) throw new CalcError('0では割れません');
      return rat(a.n * b.d, a.d * b.n);
    },
    neg: (a) => rat(-a.n, a.d),
    isZero: (a) => a.n === 0n,
    toNumber: (a) => Number(a.n) / Number(a.d),
  };

  function groupInt(s) { return s.replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

  /* Format a rational: exact when terminating, else rounded to 12 decimal
     places for display only (internal value stays exact). */
  function formatRational(a, maxDecimals) {
    maxDecimals = maxDecimals === undefined ? 12 : maxDecimals;
    const neg = a.n < 0n;
    let n = neg ? -a.n : a.n;
    const d = a.d;
    let int = n / d;
    let rem = n % d;
    let frac = '';
    for (let i = 0; i < maxDecimals && rem !== 0n; i++) {
      rem *= 10n;
      frac += String(rem / d);
      rem = rem % d;
    }
    if (rem !== 0n) { // round half up on magnitude at last shown digit
      rem *= 10n;
      if (rem / d >= 5n) {
        let carry = 1n;
        const digits = frac.split('').map(Number);
        for (let i = digits.length - 1; i >= 0 && carry; i--) {
          const v = digits[i] + 1;
          digits[i] = v % 10;
          carry = v >= 10 ? 1n : 0n;
        }
        frac = digits.join('');
        if (carry) int += 1n;
      }
    }
    frac = frac.replace(/0+$/, '');
    return (neg && (int !== 0n || frac) ? '-' : '') + groupInt(String(int)) + (frac ? '.' + frac : '');
  }

  function formatFloat(x) {
    if (!Number.isFinite(x)) throw new CalcError('計算できません');
    if (Object.is(x, -0)) x = 0;
    let s = String(Number(x.toPrecision(12)));
    if (/e/i.test(s)) return s;
    const [int, frac] = s.split('.');
    return groupInt(int) + (frac ? '.' + frac : '');
  }

  /* ---------- Tokenizer ---------- */
  function tokenize(input) {
    const s = String(input).replace(/\s+/g, '')
      .replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-')
      .replace(/（/g, '(').replace(/）/g, ')');
    const tokens = [];
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (/[0-9.]/.test(c)) {
        let j = i;
        while (j < s.length && /[0-9.]/.test(s[j])) j++;
        tokens.push({ t: 'num', v: s.slice(i, j) });
        i = j;
      } else if (/[a-zA-Z]/.test(c)) {
        let j = i;
        while (j < s.length && /[a-zA-Z]/.test(s[j])) j++;
        tokens.push({ t: 'ident', v: s.slice(i, j) });
        i = j;
      } else if (c === 'π') { tokens.push({ t: 'ident', v: 'pi' }); i++; }
      else if (c === '√') { tokens.push({ t: 'ident', v: 'sqrt' }); i++; }
      else if (c === '²') { tokens.push({ t: 'op', v: '^2' }); i++; }
      else if ('+-*/^%!()'.includes(c)) { tokens.push({ t: 'op', v: c }); i++; }
      else throw new CalcError('式を確認してください');
    }
    return tokens;
  }

  /* ---------- Exact parser: + − × ÷ ( ) % Ans, percent-of-base ----------
     200+10% = 220, 200−10% = 180, 100×15% = 15, 50% = 0.5 */
  function evaluateExpression(input, ans, mem) {
    const tokens = tokenize(input);
    if (!tokens.length) throw new CalcError('式を入力してください');
    let pos = 0;
    const peek = () => tokens[pos];
    const next = () => tokens[pos++];

    function parseExpr() {
      let left = parseTerm();
      while (peek() && peek().t === 'op' && (peek().v === '+' || peek().v === '-')) {
        const op = next().v;
        const right = parseTerm();
        let rv = right.v;
        if (right.percentRaw) rv = R.div(R.mul(left.v, right.percentRaw), rat(100n));
        left = { v: op === '+' ? R.add(left.v, rv) : R.sub(left.v, rv) };
      }
      return left;
    }
    function parseTerm() {
      let left = parseFactor();
      let single = true;
      while (peek() && ((peek().t === 'op' && (peek().v === '*' || peek().v === '/' || peek().v === '(')) ||
             peek().t === 'ident' || peek().t === 'num')) {
        const op = (peek().t === 'op' && (peek().v === '*' || peek().v === '/')) ? next().v : '*';
        const right = parseFactor();
        left = { v: op === '*' ? R.mul(left.v, right.v) : R.div(left.v, right.v) };
        single = false;
      }
      if (!single) delete left.percentRaw;
      return left;
    }
    function parseFactor() {
      let node = parseUnary();
      while (peek() && peek().t === 'op' && (peek().v === '%' || peek().v === '!' || peek().v === '^2')) {
        const op = next().v;
        if (op === '%') node = { v: R.div(node.v, rat(100n)), percentRaw: node.v };
        else if (op === '!') node = { v: factorialRat(node.v) };
        else node = { v: R.mul(node.v, node.v) };
      }
      return node;
    }
    function parseUnary() {
      if (peek() && peek().t === 'op' && peek().v === '-') { next(); const n = parseUnary(); return { v: R.neg(n.v) }; }
      if (peek() && peek().t === 'op' && peek().v === '+') { next(); return parseUnary(); }
      return parsePrimary();
    }
    function parsePrimary() {
      const tk = next();
      if (!tk) throw new CalcError('式を確認してください');
      if (tk.t === 'num') return { v: ratFromString(tk.v) };
      if (tk.t === 'ident' && tk.v === 'Ans') {
        if (!ans) throw new CalcError('Ans（前の答え）がありません');
        return { v: ans };
      }
      if (tk.t === 'ident' && tk.v === 'M') {
        if (!mem) throw new CalcError('メモリーが空です');
        return { v: mem };
      }
      if (tk.t === 'op' && tk.v === '(') {
        const inner = parseExpr();
        const close = next();
        if (!close || close.v !== ')') throw new CalcError('かっこを確認してください');
        return { v: inner.v };
      }
      throw new CalcError('式を確認してください');
    }

    const result = parseExpr();
    if (pos !== tokens.length) throw new CalcError('式を確認してください');
    return result.v;
  }

  function factorialRat(a) {
    if (a.d !== 1n || a.n < 0n || a.n > 1000n) throw new CalcError('階乗は0以上の整数で計算してください');
    let r = 1n;
    for (let i = 2n; i <= a.n; i++) r *= i;
    return rat(r);
  }

  /* ---------- Scientific parser (float): functions, ^, !, π, e ---------- */
  function evaluateScientific(input, degMode, ansFloat, memFloat) {
    const tokens = tokenize(input);
    if (!tokens.length) throw new CalcError('式を入力してください');
    let pos = 0;
    const peek = () => tokens[pos];
    const next = () => tokens[pos++];
    const toRad = (x) => degMode ? x * Math.PI / 180 : x;
    const fromRad = (x) => degMode ? x * 180 / Math.PI : x;

    function applyFunc(name, x) {
      let r;
      switch (name) {
        case 'sin': r = Math.sin(toRad(x)); break;
        case 'cos': r = Math.cos(toRad(x)); break;
        case 'tan': r = Math.tan(toRad(x)); break;
        case 'asin': r = fromRad(Math.asin(x)); break;
        case 'acos': r = fromRad(Math.acos(x)); break;
        case 'atan': r = fromRad(Math.atan(x)); break;
        case 'log': r = Math.log10(x); break;
        case 'ln': r = Math.log(x); break;
        case 'sqrt': r = Math.sqrt(x); break;
        default: throw new CalcError('式を確認してください');
      }
      if (!Number.isFinite(r)) throw new CalcError('この値は計算できません');
      return r;
    }
    function parseExpr() {
      let left = parseTerm();
      while (peek() && peek().v && (peek().v === '+' || peek().v === '-') && peek().t === 'op') {
        const op = next().v;
        const right = parseTerm();
        let rv = right.v;
        if (right.percentRaw !== undefined) rv = left.v * right.percentRaw / 100;
        left = { v: op === '+' ? left.v + rv : left.v - rv };
      }
      return left;
    }
    function parseTerm() {
      let left = parsePower();
      let single = true;
      while (peek() && ((peek().t === 'op' && (peek().v === '*' || peek().v === '/' || peek().v === '(')) ||
             peek().t === 'ident' || peek().t === 'num')) {
        const op = (peek().t === 'op' && (peek().v === '*' || peek().v === '/')) ? next().v : '*';
        const right = parsePower();
        if (op === '/' && right.v === 0) throw new CalcError('0では割れません');
        left = { v: op === '*' ? left.v * right.v : left.v / right.v };
        single = false;
      }
      if (!single) delete left.percentRaw;
      return left;
    }
    function parsePower() {
      const base = parsePostfix();
      if (peek() && peek().t === 'op' && peek().v === '^') {
        next();
        const exp = parsePower();
        const r = Math.pow(base.v, exp.v);
        if (!Number.isFinite(r)) throw new CalcError('この値は計算できません');
        return { v: r };
      }
      return base;
    }
    function parsePostfix() {
      let node = parseUnary();
      while (peek() && peek().t === 'op' && (peek().v === '%' || peek().v === '!' || peek().v === '^2')) {
        const op = next().v;
        if (op === '%') node = { v: node.v / 100, percentRaw: node.v };
        else if (op === '^2') node = { v: node.v * node.v };
        else {
          if (!Number.isInteger(node.v) || node.v < 0 || node.v > 170) throw new CalcError('階乗は0以上の整数で計算してください');
          let r = 1; for (let i = 2; i <= node.v; i++) r *= i;
          node = { v: r };
        }
      }
      return node;
    }
    function parseUnary() {
      if (peek() && peek().t === 'op' && peek().v === '-') { next(); return { v: -parseUnary().v }; }
      if (peek() && peek().t === 'op' && peek().v === '+') { next(); return parseUnary(); }
      return parsePrimary();
    }
    function parsePrimary() {
      const tk = next();
      if (!tk) throw new CalcError('式を確認してください');
      if (tk.t === 'num') {
        const v = Number(tk.v);
        if (!Number.isFinite(v)) throw new CalcError('数字を確認してください');
        return { v };
      }
      if (tk.t === 'ident') {
        if (tk.v === 'pi') return { v: Math.PI };
        if (tk.v === 'e') return { v: Math.E };
        if (tk.v === 'Ans') {
          if (ansFloat === undefined || ansFloat === null) throw new CalcError('Ans（前の答え）がありません');
          return { v: ansFloat };
        }
        if (tk.v === 'M') {
          if (memFloat === undefined || memFloat === null) throw new CalcError('メモリーが空です');
          return { v: memFloat };
        }
        const open = next();
        if (!open || open.v !== '(') throw new CalcError('式を確認してください');
        const inner = parseExpr();
        const close = next();
        if (!close || close.v !== ')') throw new CalcError('かっこを確認してください');
        return { v: applyFunc(tk.v, inner.v) };
      }
      if (tk.t === 'op' && tk.v === '(') {
        const inner = parseExpr();
        const close = next();
        if (!close || close.v !== ')') throw new CalcError('かっこを確認してください');
        return { v: inner.v };
      }
      throw new CalcError('式を確認してください');
    }
    const result = parseExpr();
    if (pos !== tokens.length) throw new CalcError('式を確認してください');
    if (!Number.isFinite(result.v)) throw new CalcError('この値は計算できません');
    return result.v;
  }

  /* ---------- Tool calculations ---------- */
  function roundYen(x, mode) {
    if (mode === 'floor') return Math.floor(x);
    if (mode === 'ceil') return Math.ceil(x);
    return Math.round(x); // 四捨五入
  }
  /* direction: 'in' 税抜→税込, 'out' 税込→税抜. Tax amount rounded per mode. */
  function calcTax(amount, ratePercent, direction, rounding) {
    if (!(amount >= 0) || !(ratePercent >= 0)) throw new CalcError('金額と税率を確認してください');
    const rate = ratePercent / 100;
    let base, tax, total;
    if (direction === 'in') {
      base = amount;
      tax = roundYen(amount * rate, rounding);
      total = base + tax;
    } else {
      total = amount;
      tax = roundYen(amount * rate / (1 + rate), rounding);
      base = total - tax;
    }
    return { base, tax, total, ratePercent };
  }
  function taxKey(valueRat, ratePercent, direction) {
    const rate = ratFromString(String(ratePercent));
    const factor = R.div(R.add(rat(100n), rate), rat(100n));
    return direction === 'in' ? R.mul(valueRat, factor) : R.div(valueRat, factor);
  }

  /* Round a rational to an integer yen amount. mode: floor/round/ceil.
     'round' is 四捨五入 (half away from zero). Exact, no float error. */
  function roundRatToInt(a, mode) {
    const neg = a.n < 0n;
    const n = neg ? -a.n : a.n;
    let q = n / a.d;
    const rem = n % a.d;
    if (rem !== 0n) {
      if (mode === 'ceil') { if (!neg) q += 1n; }
      else if (mode === 'floor') { if (neg) q += 1n; }
      else if (rem * 2n >= a.d) q += 1n; // 四捨五入
    }
    return rat(neg ? -q : q);
  }
  /* 税込/税抜 key with yen rounding of the tax amount (exact rational). */
  function taxKeyRounded(valueRat, ratePercent, direction, rounding) {
    const rate = R.div(ratFromString(String(ratePercent)), rat(100n));
    if (direction === 'in') {
      const tax = roundRatToInt(R.mul(valueRat, rate), rounding);
      return R.add(valueRat, tax);
    }
    const tax = roundRatToInt(
      R.div(R.mul(valueRat, rate), R.add(rat(1n), rate)), rounding);
    return R.sub(valueRat, tax);
  }

  /* Exact fraction string for non-terminating rationals (1/3, -2/3).
     Returns null for integers and terminating decimals (0.5, 2.25). */
  function fractionString(a) {
    if (a.d === 1n) return null;
    let d = a.d;
    while (d % 2n === 0n) d /= 2n;
    while (d % 5n === 0n) d /= 5n;
    if (d === 1n) return null; // terminating decimal
    const neg = a.n < 0n;
    return (neg ? '-' : '') + groupInt(String(neg ? -a.n : a.n)) + '/' + groupInt(String(a.d));
  }

  /* Normalize pasted Japanese text into a safe expression.
     １，９８０＋１０％ → "1980+10%", "200円+税" → {expr:"200",action:"tax-in"},
     "2,178円 税抜" → {expr:"2178",action:"tax-out"}.
     Throws CalcError on unsafe/unknown characters. */
  function normalizePaste(text) {
    let s = String(text == null ? '' : text);
    s = s.replace(/[０-９．，＋－−×÷％（）＝]/g, (c) =>
      '０１２３４５６７８９．，＋－−×÷％（）＝'.indexOf(c) >= 0
        ? '0123456789.,+-−×÷%()='['０１２３４５６７８９．，＋－−×÷％（）＝'.indexOf(c)] : c);
    s = s.replace(/−/g, '-').replace(/×/g, '*').replace(/÷/g, '/');
    s = s.replace(/[\s　]/g, '');
    let action = null;
    if (/(\+税|税込)$/.test(s)) { action = 'tax-in'; s = s.replace(/(\+税|税込)$/, ''); }
    else if (/税抜$/.test(s)) { action = 'tax-out'; s = s.replace(/税抜$/, ''); }
    s = s.replace(/円/g, '').replace(/,/g, '');
    s = s.replace(/^=/, '').replace(/=$/, '');
    if (!s) throw new CalcError('貼り付けた内容を確認してください');
    // Only digits, operators, parentheses, %, ., and known identifiers.
    const rest = s.replace(/Ans|sin|cos|tan|asin|acos|atan|log|ln|sqrt|pi|e/g, '');
    if (!/^[0-9.+\-*/^%()!]*$/.test(rest)) {
      throw new CalcError('貼り付けた内容を確認してください');
    }
    return { expr: s, action };
  }

  /* Multi-item consumption tax: items = [{amount （税抜）, rate}], grouped
     by rate; tax per rate group rounded once with the chosen mode. */
  function multiItemTax(items, rounding) {
    const groups = new Map();
    for (const it of items) {
      const amount = Number(it.amount), rate = Number(it.rate);
      if (!Number.isFinite(amount) || amount < 0 || !Number.isFinite(rate) || rate < 0) {
        throw new CalcError('金額と税率を確認してください');
      }
      if (!groups.has(rate)) groups.set(rate, 0);
      groups.set(rate, groups.get(rate) + amount);
    }
    const byRate = [...groups.entries()].sort((a, b) => b[0] - a[0]).map(([rate, base]) => {
      const tax = roundYen(base * rate / 100, rounding);
      return { rate, base, tax, total: base + tax };
    });
    return {
      byRate,
      base: byRate.reduce((s, g) => s + g.base, 0),
      tax: byRate.reduce((s, g) => s + g.tax, 0),
      total: byRate.reduce((s, g) => s + g.total, 0),
    };
  }

  /* Sum of history result strings (exact rational; commas ignored). */
  function historyTotal(results) {
    let sum = rat(0n);
    for (const r of results) {
      try { sum = R.add(sum, ratFromString(String(r).replace(/,/g, ''))); } catch (e) { /* skip */ }
    }
    return formatRational(sum);
  }

  /* mode: 'ratio' AはBの何% / 'of' BのA% / 'change' A→Bの増減率 */
  function percentCalc(mode, a, b) {
    if (mode === 'ratio') {
      if (b === 0) throw new CalcError('0では割れません');
      return { value: a / b * 100, formula: a + ' ÷ ' + b + ' × 100' };
    }
    if (mode === 'of') return { value: b * a / 100, formula: b + ' × ' + a + ' ÷ 100' };
    if (mode === 'change') {
      if (a === 0) throw new CalcError('0では割れません');
      return { value: (b - a) / a * 100, formula: '(' + b + ' − ' + a + ') ÷ ' + a + ' × 100' };
    }
    /* 'original': a = 増減率（%, signed), b = 増減後の値 → 元の値.
       e.g. 20%増えて120 → 120 ÷ 1.2 = 100 (not 120 − 20%). */
    if (mode === 'original') {
      const factor = 1 + a / 100;
      if (factor === 0) throw new CalcError('この増減率では計算できません');
      return { value: b / factor, formula: b + ' ÷ (1 + ' + a + ' ÷ 100)' };
    }
    throw new CalcError('式を確認してください');
  }

  /* type: 'percent' %オフ / 'wari' 割引き (2割 = 20%) */
  function discountCalc(price, value, type) {
    const pct = type === 'wari' ? value * 10 : value;
    const saved = price * pct / 100;
    return { final: price - saved, saved, percent: pct };
  }

  /* ---------- Dates ---------- */
  function parseDate(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s));
    if (!m) throw new CalcError('日付を確認してください');
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) {
      throw new CalcError('日付を確認してください');
    }
    return d;
  }
  function fmtDate(d) {
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
  }
  const DAY = 86400000;
  function daysCalc(startStr, endStr) {
    const start = parseDate(startStr), end = parseDate(endStr);
    const diff = Math.round((end - start) / DAY);
    const lo = diff >= 0 ? start : end, hi = diff >= 0 ? end : start;
    let weekdays = 0;
    for (let t = lo.getTime(); t <= hi.getTime(); t += DAY) {
      const dow = new Date(t).getUTCDay();
      if (dow !== 0 && dow !== 6) weekdays++;
    }
    const abs = Math.abs(diff);
    return { diff, inclusive: abs + 1, weeks: Math.floor(abs / 7), restDays: abs % 7, weekdaysExclWeekend: weekdays };
  }
  /* Leap-day rule: Feb 29 birthday is treated as Mar 1 in non-leap years. */
  function birthdayInYear(birth, year) {
    const m = birth.getUTCMonth(), d = birth.getUTCDate();
    if (m === 1 && d === 29) {
      const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
      return leap ? new Date(Date.UTC(year, 1, 29)) : new Date(Date.UTC(year, 2, 1));
    }
    return new Date(Date.UTC(year, m, d));
  }
  function addMonthsClamped(date, months) {
    const y = date.getUTCFullYear(), m = date.getUTCMonth() + months, d = date.getUTCDate();
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m, Math.min(d, last)));
  }
  function ageCalc(birthStr, todayStr) {
    const birth = parseDate(birthStr), today = parseDate(todayStr);
    if (today < birth) throw new CalcError('生年月日を確認してください');
    let years = today.getUTCFullYear() - birth.getUTCFullYear();
    let lastBirthday = birthdayInYear(birth, today.getUTCFullYear());
    if (lastBirthday > today) {
      years--;
      lastBirthday = birthdayInYear(birth, today.getUTCFullYear() - 1);
    }
    if (years === 0) lastBirthday = birth;
    let months = 0;
    while (months < 11 && addMonthsClamped(lastBirthday, months + 1) <= today) months++;
    const days = Math.round((today - addMonthsClamped(lastBirthday, months)) / DAY);
    let nextBirthday = birthdayInYear(birth, today.getUTCFullYear());
    if (nextBirthday <= today) nextBirthday = birthdayInYear(birth, today.getUTCFullYear() + 1);
    return {
      years, months, days,
      daysLived: Math.round((today - birth) / DAY),
      nextBirthday: fmtDate(nextBirthday),
      daysToNextBirthday: Math.round((nextBirthday - today) / DAY),
    };
  }

  const api = {
    CalcError, rat, ratFromString, R, formatRational, formatFloat,
    evaluateExpression, evaluateScientific, calcTax, taxKey, taxKeyRounded,
    roundRatToInt, fractionString, normalizePaste, multiItemTax, historyTotal,
    percentCalc, discountCalc, daysCalc, ageCalc, parseDate, fmtDate,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.CalcEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
