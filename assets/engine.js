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
  function evaluateScientificNode(input, degMode, ansFloat, memFloat) {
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
        case 'tan': {
          /* tan is undefined at odd multiples of 90deg / pi/2. Float tan()
             returns a huge finite number there, which looks like a wrong
             exact answer, so reject it as a domain error. */
          const q = degMode ? x / 90 : x / (Math.PI / 2);
          const nearestOdd = 2 * Math.round((q - 1) / 2) + 1;
          if (Math.abs(q - nearestOdd) < 1e-9) throw new CalcError('この値は計算できません');
          r = Math.tan(toRad(x)); break;
        }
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
        delete left.exact;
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
      if (!single) { delete left.percentRaw; delete left.exact; }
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
          let exact = 1n; for (let i = 2n; i <= BigInt(node.v); i++) exact *= i;
          node = { v: Number(exact), exact: groupInt(String(exact)) };
        }
      }
      return node;
    }
    function parseUnary() {
      if (peek() && peek().t === 'op' && peek().v === '-') {
        next(); const n = parseUnary();
        return { v: -n.v, exact: n.exact ? '-' + n.exact : undefined };
      }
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
    return result;
  }
  /* Float value plus exact integer string when the whole expression is a
     single factorial (100! shown exactly, not 9.33e+157). */
  function evaluateScientificDetailed(input, degMode, ansFloat, memFloat) {
    const r = evaluateScientificNode(input, degMode, ansFloat, memFloat);
    return { value: r.v, exact: r.exact || null };
  }
  function evaluateScientific(input, degMode, ansFloat, memFloat) {
    return evaluateScientificNode(input, degMode, ansFloat, memFloat).v;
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
    if (!Number.isFinite(price) || price < 0 || !Number.isFinite(pct) || pct < 0 || pct > 100) {
      throw new CalcError('金額と割引率を確認してください');
    }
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
    const sign = diff < 0 ? -1 : 1;
    return {
      diff, inclusive: sign * (abs + 1), weeks: Math.floor(abs / 7), restDays: abs % 7,
      weekdaysExclWeekend: sign * weekdays,
    };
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


  /* ---------- New tools (v5): time / gasoline / hourly / body / split ---------- */
  function durationSeconds(h, m, s) {
    const parts = [h, m, s].map(Number);
    if (parts.some((v) => !Number.isFinite(v) || v < 0)) {
      throw new CalcError('時間を入力してください');
    }
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  function splitDuration(totalSeconds) {
    const sign = totalSeconds < 0 ? -1 : 1;
    let rest = Math.abs(Math.round(totalSeconds));
    const hours = Math.floor(rest / 3600); rest -= hours * 3600;
    const minutes = Math.floor(rest / 60);
    const seconds = rest - minutes * 60;
    return { sign, hours, minutes, seconds, totalSeconds };
  }
  function formatDuration(totalSeconds) {
    const d = splitDuration(totalSeconds);
    const body = d.hours + '時間' + d.minutes + '分' + (d.seconds ? d.seconds + '秒' : '');
    return (d.sign < 0 ? '−' : '') + body;
  }
  /* op: 'add' | 'sub' — durations given as [h, m, s] */
  function timeCalc(a, b, op) {
    const sa = durationSeconds(a[0], a[1], a[2]);
    const sb = durationSeconds(b[0], b[1], b[2]);
    const total = op === 'sub' ? sa - sb : sa + sb;
    return { totalSeconds: total, text: formatDuration(total), decimalHours: total / 3600, totalMinutes: total / 60 };
  }
  /* unit: 'h' | 'm' | 's' */
  function timeConvert(value, unit) {
    if (!Number.isFinite(value) || value < 0) throw new CalcError('時間を入力してください');
    const seconds = unit === 'h' ? value * 3600 : unit === 'm' ? value * 60 : value;
    return { hours: seconds / 3600, minutes: seconds / 60, seconds, text: formatDuration(seconds) };
  }
  /* start/end "HH:MM"; end <= start means next day. breakMinutes >= 0. */
  function workTimeCalc(start, end, breakMinutes) {
    const parse = (t) => {
      const m = /^(\d{1,2}):(\d{2})$/.exec(String(t));
      if (!m || +m[1] > 23 || +m[2] > 59) throw new CalcError('時刻を確認してください');
      return +m[1] * 60 + +m[2];
    };
    if (!Number.isFinite(breakMinutes) || breakMinutes < 0) throw new CalcError('休憩時間を確認してください');
    let span = parse(end) - parse(start);
    const nextDay = span <= 0;
    if (nextDay) span += 24 * 60;
    const work = span - breakMinutes;
    if (work < 0) throw new CalcError('休憩時間が長すぎます');
    return {
      workMinutes: work, text: formatDuration(work * 60),
      decimalHours: work / 60, nextDay,
    };
  }

  function gasolineCalc(distanceKm, kmPerLiter, pricePerLiter) {
    if (!Number.isFinite(distanceKm) || distanceKm < 0 ||
        !Number.isFinite(kmPerLiter) || kmPerLiter <= 0 ||
        !Number.isFinite(pricePerLiter) || pricePerLiter < 0) {
      throw new CalcError('距離・燃費・価格を確認してください');
    }
    const liters = distanceKm / kmPerLiter;
    const cost = liters * pricePerLiter;
    return { liters, cost, perKm: distanceKm ? cost / distanceKm : 0 };
  }
  function fuelEfficiencyCalc(distanceKm, liters) {
    if (!Number.isFinite(distanceKm) || distanceKm < 0 ||
        !Number.isFinite(liters) || liters <= 0) {
      throw new CalcError('距離と給油量を確認してください');
    }
    return { kmPerLiter: distanceKm / liters };
  }

  function hourlyCalc(hourlyYen, hours, minutes) {
    if (!Number.isFinite(hourlyYen) || hourlyYen < 0 ||
        !Number.isFinite(hours) || hours < 0 ||
        !Number.isFinite(minutes) || minutes < 0) {
      throw new CalcError('時給と時間を確認してください');
    }
    const totalMinutes = hours * 60 + minutes;
    return { pay: hourlyYen * totalMinutes / 60, totalMinutes, decimalHours: totalMinutes / 60 };
  }
  function hourlyReverseCalc(hourlyYen, targetYen) {
    if (!Number.isFinite(hourlyYen) || hourlyYen <= 0 ||
        !Number.isFinite(targetYen) || targetYen < 0) {
      throw new CalcError('時給と目標金額を確認してください');
    }
    const totalMinutes = targetYen / hourlyYen * 60;
    return {
      totalMinutes, decimalHours: totalMinutes / 60,
      text: formatDuration(totalMinutes * 60),
    };
  }

  function bmiCalc(heightCm, weightKg) {
    if (!Number.isFinite(heightCm) || heightCm <= 0 ||
        !Number.isFinite(weightKg) || weightKg <= 0) {
      throw new CalcError('身長と体重を確認してください');
    }
    const m = heightCm / 100;
    return { bmi: weightKg / (m * m) };
  }
  /* US Navy method (circumferences in cm). Estimate only. */
  function bodyFatCalc(sex, heightCm, neckCm, waistCm, hipCm) {
    const vals = [heightCm, neckCm, waistCm].map(Number);
    if (vals.some((v) => !Number.isFinite(v) || v <= 0)) {
      throw new CalcError('測定値を確認してください');
    }
    let denom;
    if (sex === 'female') {
      if (!Number.isFinite(hipCm) || hipCm <= 0 || waistCm + hipCm - neckCm <= 0) {
        throw new CalcError('測定値を確認してください');
      }
      denom = 1.29579 - 0.35004 * Math.log10(waistCm + hipCm - neckCm) +
        0.22100 * Math.log10(heightCm);
    } else {
      if (waistCm - neckCm <= 0) throw new CalcError('測定値を確認してください');
      denom = 1.0324 - 0.19077 * Math.log10(waistCm - neckCm) +
        0.15456 * Math.log10(heightCm);
    }
    const percent = 495 / denom - 450;
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
      throw new CalcError('測定値を確認してください');
    }
    return { percent };
  }

  /* Split a bill. Others pay a unit-rounded-up share; the organizer pays
     the remainder so the parts always sum to the total exactly.
     organizerExtra: yen the organizer pays extra (negative = less). */
  function warikanCalc(totalYen, people, unit, organizerExtra) {
    if (!Number.isFinite(totalYen) || totalYen < 0 ||
        !Number.isInteger(people) || people < 1 ||
        ![1, 10, 100, 500, 1000].includes(unit) ||
        !Number.isFinite(organizerExtra)) {
      throw new CalcError('金額と人数を確認してください');
    }
    if (people === 1) return { perPerson: totalYen, organizer: totalYen, people };
    const shareBase = (totalYen - organizerExtra) / people;
    if (shareBase < 0) throw new CalcError('金額と人数を確認してください');
    const perPerson = Math.ceil(shareBase / unit) * unit;
    const organizer = totalYen - perPerson * (people - 1);
    if (organizer < 0) throw new CalcError('端数の単位が大きすぎます');
    return { perPerson, organizer, people };
  }

  /* ---------- v6 unique batch: 漢数字 / お釣り / 学年 / 音声 / 履歴検索 ---------- */
  const KANJI_DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  const DAIJI_DIGITS = ['零', '壱', '弐', '参', '肆', '伍', '陸', '漆', '捌', '玖'];
  const KANJI_SMALL = ['', '十', '百', '千'];
  const DAIJI_SMALL = ['', '拾', '佰', '仟'];
  const KANJI_BIG = ['', '万', '億', '兆', '京'];
  const DAIJI_BIG = ['', '萬', '億', '兆', '京'];

  function kansujiGroup(group, digits, small, omitOne) {
    let out = '';
    for (let pos = 3; pos >= 0; pos--) {
      const d = Math.floor(group / Math.pow(10, pos)) % 10;
      if (!d) continue;
      if (!(omitOne && d === 1 && pos > 0)) out += digits[d];
      out += small[pos];
    }
    return out;
  }
  function kansujiInteger(absBigInt, digits, small, big, omitOne) {
    if (absBigInt === 0n) return digits[0];
    const groups = [];
    let rest = absBigInt;
    while (rest > 0n) { groups.push(Number(rest % 10000n)); rest /= 10000n; }
    if (groups.length > big.length) throw new CalcError('大きな数は漢数字で表示できません');
    let out = '';
    for (let i = groups.length - 1; i >= 0; i--) {
      if (!groups[i]) continue;
      out += kansujiGroup(groups[i], digits, small, omitOne) + big[i];
    }
    return out;
  }
  /* Result text (e.g. "1,234.5", "-7") -> {kanji, daiji, receipt}.
     receipt is the 領収書 form 金〇〇円也, only for non-negative integers.
     Decimals are read digit-by-digit after 点. */
  function kansujiText(input) {
    const s = String(input == null ? '' : input).replace(/,/g, '').trim();
    if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(s)) throw new CalcError('漢数字で表示できません');
    const neg = s.startsWith('-');
    const body = s.replace(/^[+-]/, '');
    const [intPart, fracPart = ''] = body.split('.');
    const intVal = BigInt(intPart || '0');
    const frac = fracPart.replace(/0+$/, '');
    function build(digits, small, big, omitOne) {
      let out = kansujiInteger(intVal, digits, small, big, omitOne);
      if (frac) out += '点' + frac.split('').map((c) => digits[Number(c)]).join('');
      return (neg && (intVal !== 0n || frac) ? 'マイナス' : '') + out;
    }
    const kanji = build(KANJI_DIGITS, KANJI_SMALL, KANJI_BIG, true);
    const daiji = build(DAIJI_DIGITS, DAIJI_SMALL, DAIJI_BIG, false);
    const receipt = (!neg && !frac)
      ? '金' + kansujiInteger(intVal, DAIJI_DIGITS, DAIJI_SMALL, DAIJI_BIG, false) + '円也'
      : null;
    return { kanji, daiji, receipt };
  }

  /* お釣り: fewest bills/coins (Japanese denominations). Integer yen only. */
  function otsuriCalc(totalYen, paidYen) {
    if (!Number.isFinite(totalYen) || !Number.isFinite(paidYen) ||
        totalYen < 0 || paidYen < 0) {
      throw new CalcError('金額を確認してください');
    }
    if (!Number.isInteger(totalYen) || !Number.isInteger(paidYen)) {
      throw new CalcError('金額は1円単位で入力してください');
    }
    if (paidYen < totalYen) throw new CalcError('お預かり金額が不足しています');
    let change = paidYen - totalYen;
    const breakdown = [];
    for (const denom of [10000, 5000, 1000, 500, 100, 50, 10, 5, 1]) {
      const count = Math.floor(change / denom);
      if (count) breakdown.push({ denom, count });
      change -= denom * count;
    }
    return { change: paidYen - totalYen, breakdown };
  }

  /* 学年・入学/卒業年. Cohort rule: born Apr 2 – next Apr 1 enter together;
     Apr 1 births (早生まれ) enter with the older cohort. */
  function schoolYears(birthStr, todayStr) {
    const birth = parseDate(birthStr);
    const today = parseDate(todayStr);
    const m = birth.getUTCMonth() + 1, d = birth.getUTCDate();
    const elementaryEntry = birth.getUTCFullYear() +
      ((m < 4 || (m === 4 && d === 1)) ? 6 : 7);
    const schoolYear = today.getUTCMonth() + 1 >= 4
      ? today.getUTCFullYear() : today.getUTCFullYear() - 1;
    const n = schoolYear - elementaryEntry + 1;
    let current;
    if (n < 1) current = '未就学（入学前）';
    else if (n <= 6) current = '小学' + n + '年生';
    else if (n <= 9) current = '中学' + (n - 6) + '年生';
    else if (n <= 12) current = '高校' + (n - 9) + '年生';
    else if (n <= 16) current = '大学' + (n - 12) + '年生';
    else current = '大学卒業後';
    return {
      elementaryEntry,
      elementaryGrad: elementaryEntry + 6,
      juniorEntry: elementaryEntry + 6,
      juniorGrad: elementaryEntry + 9,
      highEntry: elementaryEntry + 9,
      highGrad: elementaryEntry + 12,
      universityEntry: elementaryEntry + 12,
      universityGrad: elementaryEntry + 16,
      current,
    };
  }

  /* History search: match expression, result or memo (case-insensitive). */
  function filterHistory(list, query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return list.slice();
    return list.filter((h) =>
      [h.expr, h.result, h.memo].some((v) =>
        String(v || '').toLowerCase().includes(q)));
  }

  /* ---------- 音声入力 parser (ja-JP transcript -> expression) ---------- */
  const VOICE_WORDS = [
    ['いち', 1], ['に', 2], ['さん', 3], ['よん', 4], ['し', 4], ['ご', 5],
    ['ろく', 6], ['なな', 7], ['しち', 7], ['はち', 8], ['きゅう', 9], ['く', 9],
    ['れい', 0], ['ゼロ', 0],
  ];
  const VOICE_SMALL = [
    ['じゅう', 10], ['ひゃく', 100], ['びゃく', 100], ['ぴゃく', 100],
    ['せん', 1000], ['ぜん', 1000],
  ];
  const VOICE_BIG = [['まん', 10000], ['おく', 100000000], ['ちょう', 1000000000000]];
  const KANJI_NUM = { 零: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  const KANJI_SMALL_V = { 十: 10, 百: 100, 千: 1000 };
  const KANJI_BIG_V = { 万: 10000, 億: 100000000, 兆: 1000000000000 };

  function japaneseNumberValue(tokens) {
    /* tokens: [{v, kind: 'digit'|'small'|'big'}] -> number */
    let total = 0, section = 0, pending = null;
    for (const t of tokens) {
      if (t.kind === 'digit') {
        if (pending !== null) throw new CalcError('聞き取れませんでした');
        pending = t.v;
      } else if (t.kind === 'small') {
        section += (pending === null ? 1 : pending) * t.v;
        pending = null;
      } else {
        section += pending === null ? 0 : pending;
        if (section === 0) section = 1;
        total += section * t.v;
        section = 0; pending = null;
      }
    }
    return total + section + (pending === null ? 0 : pending);
  }
  function scanJapaneseNumber(s, start) {
    const tokens = [];
    let i = start;
    let decimalDigits = null;
    while (i < s.length) {
      const rest = s.slice(i);
      if (rest.startsWith('てん') || rest.startsWith('点')) {
        if (decimalDigits !== null) break;
        decimalDigits = '';
        i += rest.startsWith('てん') ? 2 : 1;
        continue;
      }
      let matched = null;
      const wordLists = [
        [VOICE_BIG, 'big'], [VOICE_SMALL, 'small'], [VOICE_WORDS, 'digit'],
      ];
      for (const [list, kind] of wordLists) {
        for (const [word, v] of list) {
          if (rest.startsWith(word) && (!matched || word.length > matched.word.length)) {
            matched = { word, v, kind };
          }
        }
      }
      const c = s[i];
      if (!matched && c in KANJI_NUM) matched = { word: c, v: KANJI_NUM[c], kind: 'digit' };
      if (!matched && c in KANJI_SMALL_V) matched = { word: c, v: KANJI_SMALL_V[c], kind: 'small' };
      if (!matched && c in KANJI_BIG_V) matched = { word: c, v: KANJI_BIG_V[c], kind: 'big' };
      if (!matched) break;
      if (decimalDigits !== null) {
        if (matched.kind !== 'digit') break;
        decimalDigits += String(matched.v);
      } else {
        tokens.push(matched);
      }
      i += matched.word.length;
    }
    if (!tokens.length && decimalDigits === null) return null;
    const intVal = tokens.length ? japaneseNumberValue(tokens) : 0;
    const text = decimalDigits ? intVal + '.' + decimalDigits : String(intVal);
    return { text, next: i };
  }
  /* "さんじゅうごかけるじゅうに" -> "35*12", "200円たす10パーセント" -> "200+10%" */
  function parseVoiceExpression(transcript) {
    let s = String(transcript == null ? '' : transcript)
      .replace(/[０-９．]/g, (c) => '0123456789.'['０１２３４５６７８９．'.indexOf(c)])
      .replace(/[\s　]/g, '');
    const ops = [
      ['開きかっこ', '('], ['閉じかっこ', ')'], ['かっこ', '('],
      ['パーセント', '%'], ['パーセンテージ', '%'],
      ['たす', '+'], ['足す', '+'], ['プラス', '+'], ['＋', '+'],
      ['ひく', '-'], ['引く', '-'], ['マイナス', '-'], ['−', '-'], ['－', '-'],
      ['かける', '*'], ['掛ける', '*'], ['×', '*'],
      ['わる', '/'], ['割る', '/'], ['÷', '/'],
      ['イコール', ''], ['は', ''], ['円', ''], ['＝', ''], ['=', ''],
    ];
    /* Replace operators with sentinels first so number scanning cannot
       swallow operator words (e.g. し in たして is not used; かける etc.). */
    const sentinel = [];
    for (const [word, sym] of ops) {
      s = s.split(word).join('\u0001' + sentinel.push(sym) + '\u0002');
    }
    let out = '';
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === '\u0001') {
        const end = s.indexOf('\u0002', i);
        out += sentinel[Number(s.slice(i + 1, end)) - 1];
        i = end + 1;
      } else if (/[0-9.+\-*/%()]/.test(c)) {
        out += c; i++;
      } else {
        const scanned = scanJapaneseNumber(s, i);
        if (!scanned) throw new CalcError('聞き取れませんでした');
        out += scanned.text;
        i = scanned.next;
      }
    }
    if (!out) throw new CalcError('聞き取れませんでした');
    return out;
  }


  const api = {
    CalcError, rat, ratFromString, R, formatRational, formatFloat,
    evaluateExpression, evaluateScientific, calcTax, taxKey, taxKeyRounded,
    roundRatToInt, fractionString, normalizePaste, multiItemTax, historyTotal,
    percentCalc, discountCalc, daysCalc, ageCalc, parseDate, fmtDate,
    evaluateScientificDetailed, timeCalc, timeConvert, workTimeCalc,
    formatDuration, gasolineCalc, fuelEfficiencyCalc, hourlyCalc,
    hourlyReverseCalc, bmiCalc, bodyFatCalc, warikanCalc,
    kansujiText, otsuriCalc, schoolYears, filterHistory, parseVoiceExpression,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.CalcEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
