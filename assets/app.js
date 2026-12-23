/* 電卓・計算サイト — UI: theme, calculator, history, form tools, PWA. */
(function () {
  'use strict';
  var E = window.CalcEngine;

  /* ---------- Theme ---------- */
  var themeBtn = document.querySelector('.theme-btn');
  function applyTheme(t, persist) {
    document.documentElement.setAttribute('data-theme', t);
    if (themeBtn) themeBtn.textContent = t === 'dark' ? 'ライト' : 'ダーク';
    if (persist) { try { localStorage.setItem('dentaku-theme', t); } catch (e) {} }
  }
  var savedTheme = null;
  try { savedTheme = localStorage.getItem('dentaku-theme'); } catch (e) {}
  /* Saved choice wins; first visit follows the device setting
     (dark teal identity remains the default when there is none). */
  var systemTheme = 'dark';
  try {
    if (window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches) systemTheme = 'light';
  } catch (e) {}
  applyTheme(savedTheme || systemTheme, false);
  if (themeBtn) themeBtn.addEventListener('click', function () {
    applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark', true);
  });

  /* ---------- Settings (persisted) ---------- */
  var SET_KEY = 'dentaku-settings-v1';
  var settings = { showExpr: true, large: false, fraction: true, autoRead: false, kansuji: false, taxRate: 10, taxRounding: 'floor' };
  try {
    var savedSettings = JSON.parse(localStorage.getItem(SET_KEY));
    if (savedSettings) for (var k in settings) if (k in savedSettings) settings[k] = savedSettings[k];
  } catch (e) {}
  function saveSettings() {
    try { localStorage.setItem(SET_KEY, JSON.stringify(settings)); } catch (e) {}
  }

  /* ---------- Toast / copy / download ---------- */
  var toastEl = document.createElement('div');
  toastEl.className = 'toast';
  toastEl.setAttribute('role', 'status');
  document.body.appendChild(toastEl);
  var toastTimer = null;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 1800);
  }
  function copyText(text, msg) {
    function done() { toast(msg || 'コピーしました'); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallback(); });
    } else fallback();
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { toast('コピーできませんでした'); }
      document.body.removeChild(ta);
    }
  }
  function download(name, text, type) {
    var blob = new Blob([text], { type: type });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  /* ---------- Speech （読み上げ) ---------- */
  function speak(text) {
    if (!('speechSynthesis' in window)) { toast('このブラウザでは読み上げできません'); return; }
    try {
      speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(String(text).replace(/,/g, '').replace(/-/g, 'マイナス'));
      u.lang = 'ja-JP';
      speechSynthesis.speak(u);
    } catch (e) { toast('読み上げできませんでした'); }
  }

  /* ---------- History (localStorage only, with memo per entry) ---------- */
  var HIST_KEY = 'dentaku-history-v1';
  function loadHistory() {
    try { return JSON.parse(localStorage.getItem(HIST_KEY)) || []; } catch (e) { return []; }
  }
  function saveHistory(list) {
    try { localStorage.setItem(HIST_KEY, JSON.stringify(list.slice(0, 200))); } catch (e) {}
  }
  var history = loadHistory();
  var historyEl = document.querySelector('.history');
  var onReuse = null;    // replace current expression
  var onAppend = null;   // append result to current expression
  var undoSnapshot = null;
  var historyQuery = '';

  function histLine(h) {
    return (h.memo ? h.memo + '：' : '') + h.expr + ' = ' + h.result;
  }
  function setUndo(snapshot) {
    undoSnapshot = snapshot;
    if (!historyEl) return;
    var btn = historyEl.querySelector('[data-hist="undo"]');
    if (btn) btn.hidden = !snapshot;
  }
  function renderHistory() {
    if (!historyEl) return;
    var ul = historyEl.querySelector('ul');
    var totalEl = historyEl.querySelector('.history-total');
    ul.innerHTML = '';
    var visible = E.filterHistory(history, historyQuery);
    var countEl = historyEl.querySelector('[data-hist-count]');
    if (countEl) countEl.textContent = history.length
      ? visible.length + ' / ' + history.length + '件' : '';
    if (!history.length) {
      ul.innerHTML = '<li class="empty">まだ履歴がありません</li>';
      if (totalEl) totalEl.hidden = true;
      return;
    }
    if (!visible.length) {
      ul.innerHTML = '<li class="empty">検索に合う履歴がありません</li>';
    }
    if (totalEl) {
      totalEl.hidden = false;
      totalEl.textContent = '答えの合計：' + E.historyTotal(history.map(function (h) { return h.result; }));
    }
    visible.forEach(function (item) {
      var li = document.createElement('li');
      li.className = 'hist-item';

      var main = document.createElement('div');
      main.className = 'hist-main';
      var entry = document.createElement('div');
      entry.className = 'entry-text';
      entry.appendChild(document.createTextNode(item.expr + ' = '));
      var b = document.createElement('b'); b.textContent = item.result;
      entry.appendChild(b);
      main.appendChild(entry);

      var memo = document.createElement('input');
      memo.className = 'memo-input';
      memo.type = 'text';
      memo.placeholder = 'メモ（何の数字か）';
      memo.value = item.memo || '';
      memo.setAttribute('aria-label', 'この履歴のメモ');
      memo.addEventListener('change', function () {
        item.memo = memo.value.trim();
        saveHistory(history);
        toast('メモを保存しました');
      });
      main.appendChild(memo);
      li.appendChild(main);

      var actions = document.createElement('div');
      actions.className = 'hist-actions';
      function actBtn(label, title, fn) {
        var btn = document.createElement('button');
        btn.className = 'icon-btn'; btn.type = 'button';
        btn.textContent = label; btn.title = title;
        btn.addEventListener('click', fn);
        actions.appendChild(btn);
        return btn;
      }
      actBtn('式を読み込む', 'この式を電卓に読み込む', function () { if (onReuse) onReuse(item); });
      actBtn('答えを追加', '今の式にこの答えを足す（今の式は消えません）', function () { if (onAppend) onAppend(item); });
      actBtn('コピー', '式と答えをコピー', function () { copyText(histLine(item)); });
      actBtn('答えだけコピー', '答えだけをコピー', function () { copyText(item.result); });
      actBtn('削除', 'この履歴を削除', function () {
        setUndo(history.slice());
        history.splice(history.indexOf(item), 1); saveHistory(history); renderHistory();
        toast('削除しました（元に戻せます）');
      });
      li.appendChild(actions);
      ul.appendChild(li);
    });
  }
  function addHistory(expr, result) {
    history.unshift({ expr: expr, result: result, memo: '' });
    saveHistory(history); renderHistory();
  }
  if (historyEl) {
    renderHistory();
    var searchInput = historyEl.querySelector('[data-hist-search]');
    if (searchInput) searchInput.addEventListener('input', function () {
      historyQuery = searchInput.value;
      renderHistory();
    });
    var searchClear = historyEl.querySelector('[data-hist-search-clear]');
    if (searchClear) searchClear.addEventListener('click', function () {
      historyQuery = '';
      if (searchInput) searchInput.value = '';
      renderHistory();
    });
    historyEl.querySelector('[data-hist="clear"]').addEventListener('click', function () {
      if (!history.length) { toast('履歴がありません'); return; }
      setUndo(history.slice());
      history = []; saveHistory(history); renderHistory();
      toast('履歴を消しました（元に戻せます）');
    });
    historyEl.querySelector('[data-hist="undo"]').addEventListener('click', function () {
      if (!undoSnapshot) return;
      history = undoSnapshot; setUndo(null);
      saveHistory(history); renderHistory();
      toast('元に戻しました');
    });
    historyEl.querySelector('[data-hist="copyall"]').addEventListener('click', function () {
      if (!history.length) { toast('履歴がありません'); return; }
      copyText(history.map(histLine).join('\n'), '履歴をすべてコピーしました');
    });
    historyEl.querySelector('[data-hist="txt"]').addEventListener('click', function () {
      if (!history.length) { toast('履歴がありません'); return; }
      download('keisan-history.txt', history.map(histLine).join('\n'), 'text/plain;charset=utf-8');
    });
    historyEl.querySelector('[data-hist="csv"]').addEventListener('click', function () {
      if (!history.length) { toast('履歴がありません'); return; }
      var esc = function (s) { return '"' + String(s == null ? '' : s).replace(/"/g, '""') + '"'; };
      download('keisan-history.csv',
        'メモ,式,答え\n' + history.map(function (h) {
          return esc(h.memo) + ',' + esc(h.expr) + ',' + esc(h.result);
        }).join('\n'),
        'text/csv;charset=utf-8');
    });
  }

  /* ---------- Calculator ---------- */
  var calcEl = document.querySelector('.calc');
  if (calcEl) initCalculator(calcEl);

  function initCalculator(root) {
    var scientific = root.getAttribute('data-mode') === 'scientific';
    var exprEl = root.querySelector('.expr');
    var previewEl = root.querySelector('.preview');
    var resultEl = root.querySelector('.result');
    var fractionEl = root.querySelector('.fraction');
    var kansujiEl = root.querySelector('.kansuji');
    var receiptBtn = root.querySelector('[data-receipt]');
    var lastReceipt = null;
    var expr = '';
    var ans = null;        // rational (basic) or float (scientific)
    var memory = null;
    var taxRate = settings.taxRate || 10;
    var taxRounding = settings.taxRounding || 'floor';
    var degMode = true;
    var justEvaluated = false;
    var lastLabel = '';
    var ROUNDING_LABEL = { floor: '切り捨て', round: '四捨五入', ceil: '切り上げ' };

    var exactText = null; /* exact integer string for a lone factorial (100!) */
    function evaluate(s) {
      if (scientific) {
        var detailed = E.evaluateScientificDetailed(s, degMode, ans, memory);
        exactText = detailed.exact;
        return detailed.value;
      }
      exactText = null;
      return E.evaluateExpression(s, ans, memory);
    }
    function format(v) {
      if (scientific && exactText && v === ans) return exactText;
      return scientific ? E.formatFloat(v) : E.formatRational(v);
    }
    function formatValue(v) { /* format a freshly evaluated value */
      if (scientific && exactText) return exactText;
      return scientific ? E.formatFloat(v) : E.formatRational(v);
    }
    function displayExpr(s) {
      return s.replace(/\*/g, '×').replace(/\//g, '÷').replace(/-/g, '−')
        .replace(/sqrt\(/g, '√(').replace(/\bpi\b/g, 'π');
    }
    function showResult(text, isError) {
      resultEl.textContent = text;
      lastReceipt = null;
      if (kansujiEl) {
        var k = null;
        if (!isError && settings.kansuji) {
          try { k = E.kansujiText(text); } catch (e) { k = null; }
        }
        kansujiEl.hidden = !k;
        kansujiEl.textContent = k ? '漢数字：' + k.kanji + '（大字：' + k.daiji + '）' : '';
        if (k) lastReceipt = k.receipt;
      }
      if (receiptBtn) receiptBtn.hidden = !lastReceipt;
      resultEl.className = 'result' + (isError ? ' error' :
        text.length > 22 ? ' xlong' : text.length > 14 ? ' long' : '');
    }
    function showFraction(value) {
      if (!fractionEl) return;
      var f = (!scientific && settings.fraction && value) ? E.fractionString(value) : null;
      fractionEl.hidden = !f;
      fractionEl.textContent = f ? '分数：' + f : '';
    }
    function render() {
      exprEl.textContent = justEvaluated && lastLabel ? lastLabel : displayExpr(expr);
      exprEl.style.display = settings.showExpr ? '' : 'none';
      root.classList.toggle('large-display', !!settings.large);
      if (!expr) {
        showResult('0'); showFraction(null);
        if (previewEl) previewEl.textContent = '';
        return;
      }
      if (justEvaluated && ans !== null) {
        showResult(format(ans)); showFraction(ans);
        if (previewEl) previewEl.textContent = '';
        return;
      }
      try {
        var v = evaluate(expr);
        showResult(formatValue(v));
        showFraction(v);
        if (previewEl) previewEl.textContent = '途中結果：' + formatValue(v);
      } catch (e) {
        /* Incomplete expression while typing: keep it calm, show the
           friendly message in the preview line instead of an error. */
        if (previewEl) previewEl.textContent = e.message;
        showFraction(null);
        var seg = expr.match(/(\d+\.?\d*|\.\d+)%?$/);
        showResult(seg ? seg[1] : '0');
      }
    }
    function commit(labelOverride) {
      if (!expr) return;
      try {
        var value = evaluate(expr);
        var label = labelOverride || displayExpr(expr);
        ans = value;
        var shown = formatValue(value);
        lastLabel = label + ' =';
        justEvaluated = true;
        expr = 'Ans';
        addHistory(label, shown);
        render();
        if (settings.autoRead) speak(shown);
      } catch (e) {
        exprEl.textContent = displayExpr(expr);
        if (previewEl) previewEl.textContent = '';
        showResult(e.message, true);
      }
    }
    function currentValue() {
      if (justEvaluated && ans !== null) return ans;
      return evaluate(expr);
    }
    function applyTax(direction) {
      try {
        var before = currentValue();
        var value;
        if (scientific) {
          var raw = direction === 'in' ? before * (1 + taxRate / 100) : before / (1 + taxRate / 100);
          var taxAmt = direction === 'in' ? raw - before : before - raw;
          var roundedTax = taxRounding === 'floor' ? Math.floor(taxAmt)
            : taxRounding === 'ceil' ? Math.ceil(taxAmt) : Math.round(taxAmt);
          value = direction === 'in' ? before + roundedTax : before - roundedTax;
        } else {
          value = E.taxKeyRounded(before, taxRate, direction, taxRounding);
        }
        var label = format(before) + (direction === 'in' ? ' 税込' : ' 税抜') +
          '（' + taxRate + '%・' + ROUNDING_LABEL[taxRounding] + '）';
        ans = value;
        lastLabel = label + ' =';
        justEvaluated = true;
        expr = 'Ans';
        addHistory(label, format(value));
        render();
        if (settings.autoRead) speak(format(value));
      } catch (e) { showResult(e.message, true); }
    }
    function insert(text, kind) {
      if (justEvaluated) {
        if (kind === 'op' || kind === 'postfix') expr = 'Ans';
        else expr = '';
        justEvaluated = false;
        lastLabel = '';
      }
      expr += text;
      render();
    }
    function backspace() {
      if (justEvaluated) { expr = ''; justEvaluated = false; lastLabel = ''; render(); return; }
      if (/(sin\(|cos\(|tan\(|asin\(|acos\(|atan\(|log\(|ln\(|sqrt\(|Ans)$/.test(expr)) {
        expr = expr.replace(/(sin\(|cos\(|tan\(|asin\(|acos\(|atan\(|log\(|ln\(|sqrt\(|Ans)$/, '');
      } else {
        expr = expr.slice(0, -1);
      }
      render();
    }
    function clearEntry() {
      if (justEvaluated) { expr = ''; justEvaluated = false; lastLabel = ''; render(); return; }
      expr = expr.replace(/(\d+\.?\d*|\.\d+|Ans|M|pi|e)$/, '');
      render();
    }
    function toggleSign() {
      if (justEvaluated) { expr = '-Ans'; justEvaluated = false; lastLabel = ''; render(); return; }
      var m = expr.match(/(\d+\.?\d*|\.\d+)$/);
      if (!m) { expr += '-'; render(); return; }
      var start = expr.length - m[0].length;
      var before = expr.slice(0, start);
      if (before.endsWith('-') && (before.length === 1 || /[+\-*/(]$/.test(before.slice(0, -1)))) {
        expr = before.slice(0, -1) + m[0];
      } else {
        expr = before + '-' + m[0];
      }
      render();
    }

    root.querySelectorAll('[data-key]').forEach(function (btn) {
      btn.addEventListener('click', function () { handleKey(btn.getAttribute('data-key')); });
    });
    function handleKey(key) {
      if (/^[0-9.]$/.test(key) || key === '00') insert(key, 'value');
      else if (key === '+' || key === '-' || key === '*' || key === '/' || key === '^') insert(key, 'op');
      else if (key === '(') insert('(', 'value');
      else if (key === ')') insert(')', 'postfix');
      else if (key === '%' || key === '!' || key === '^2') insert(key, 'postfix');
      else if (key === 'eq') commit();
      else if (key === 'ac') { expr = ''; justEvaluated = false; lastLabel = ''; render(); }
      else if (key === 'c') clearEntry();
      else if (key === 'back') backspace();
      else if (key === 'neg') toggleSign();
      else if (key === 'tax-in') applyTax('in');
      else if (key === 'tax-out') applyTax('out');
      else if (key === 'mc') { memory = null; toast('メモリーを消しました'); }
      else if (key === 'mr') {
        if (memory === null) { toast('メモリーが空です'); return; }
        insert('M', 'value');
      } else if (key === 'm+' || key === 'm-') {
        try {
          var v = currentValue();
          if (memory === null) memory = scientific ? 0 : E.rat(0n);
          memory = scientific
            ? memory + (key === 'm+' ? v : -v)
            : (key === 'm+' ? E.R.add(memory, v) : E.R.sub(memory, v));
          toast('メモリーに保存しました');
        } catch (e) { showResult(e.message, true); }
      } else if (key.indexOf('fn:') === 0) insert(key.slice(3) + '(', 'value');
      else if (key === 'pow10') insert('10^(', 'value');
      else if (key === 'pi' || key === 'e' || key === 'Ans') insert(key, 'value');
    }

    /* Tax rate / rounding / DEG-RAD segmented controls */
    function syncSeg(attr, value) {
      root.querySelectorAll('[' + attr + ']').forEach(function (b) {
        b.setAttribute('aria-pressed', b.getAttribute(attr) === String(value) ? 'true' : 'false');
      });
    }
    syncSeg('data-tax-rate', taxRate);
    syncSeg('data-tax-rounding', taxRounding);
    root.querySelectorAll('[data-tax-rate]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        taxRate = Number(btn.getAttribute('data-tax-rate'));
        settings.taxRate = taxRate; saveSettings();
        syncSeg('data-tax-rate', taxRate);
      });
    });
    root.querySelectorAll('[data-tax-rounding]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        taxRounding = btn.getAttribute('data-tax-rounding');
        settings.taxRounding = taxRounding; saveSettings();
        syncSeg('data-tax-rounding', taxRounding);
      });
    });
    root.querySelectorAll('[data-angle]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        degMode = btn.getAttribute('data-angle') === 'deg';
        syncSeg('data-angle', degMode ? 'deg' : 'rad');
        render();
      });
    });

    /* Settings toggles */
    root.querySelectorAll('[data-setting]').forEach(function (btn) {
      var name = btn.getAttribute('data-setting');
      btn.setAttribute('aria-pressed', settings[name] ? 'true' : 'false');
      btn.addEventListener('click', function () {
        settings[name] = !settings[name];
        btn.setAttribute('aria-pressed', settings[name] ? 'true' : 'false');
        saveSettings();
        render();
      });
    });

    var copyBtn = root.querySelector('[data-copy-result]');
    if (copyBtn) copyBtn.addEventListener('click', function () { copyText(resultEl.textContent); });

    var speakBtn = root.querySelector('[data-speak]');
    if (speakBtn) speakBtn.addEventListener('click', function () { speak(resultEl.textContent); });

    var shareBtn = root.querySelector('[data-share]');
    if (shareBtn) shareBtn.addEventListener('click', function () {
      var toShare = justEvaluated && lastLabel
        ? lastLabel.replace(/ =$/, '').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-')
        : expr;
      if (!toShare || /税込|税抜/.test(toShare)) { toast('共有できる式がありません'); return; }
      var url = location.origin + location.pathname + '?expr=' + encodeURIComponent(toShare);
      copyText(url, '共有リンクをコピーしました');
    });

    if (receiptBtn) receiptBtn.addEventListener('click', function () {
      if (lastReceipt) copyText(lastReceipt, '領収書の金額をコピーしました');
    });

    /* Voice input (ja-JP). Unsupported browsers get a clear fallback. */
    var voiceBtn = root.querySelector('[data-voice]');
    if (voiceBtn) {
      var SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SpeechRec) {
        voiceBtn.disabled = true;
        voiceBtn.textContent = '音声入力（未対応）';
        voiceBtn.title = 'このブラウザでは音声入力に対応していません';
      } else {
        voiceBtn.addEventListener('click', function () {
          try {
            var rec = new SpeechRec();
            rec.lang = 'ja-JP';
            rec.interimResults = false;
            rec.maxAlternatives = 1;
            voiceBtn.textContent = '聞いています…';
            rec.onresult = function (ev) {
              var transcript = ev.results[0][0].transcript;
              try {
                expr = E.parseVoiceExpression(transcript);
                justEvaluated = false; lastLabel = '';
                render();
                toast('「' + transcript + '」と聞き取りました');
              } catch (e) { toast(e.message); }
            };
            rec.onerror = function () { toast('音声入力できませんでした'); };
            rec.onend = function () { voiceBtn.textContent = '音声入力'; };
            rec.start();
          } catch (e) {
            voiceBtn.textContent = '音声入力';
            toast('音声入力できませんでした');
          }
        });
      }
    }

    /* Result card PNG (generated locally on a canvas; no upload). */
    var cardBtn = root.querySelector('[data-card]');
    if (cardBtn) cardBtn.addEventListener('click', function () {
      try {
        var canvas = document.createElement('canvas');
        canvas.width = 800; canvas.height = 500;
        var ctx = canvas.getContext('2d');
        ctx.fillStyle = '#0a2e33'; ctx.fillRect(0, 0, 800, 500);
        ctx.fillStyle = '#61d095'; ctx.fillRect(0, 0, 800, 14);
        ctx.fillStyle = '#a5d0d4';
        ctx.font = '28px sans-serif'; ctx.textAlign = 'center';
        var exprText = justEvaluated && lastLabel ? lastLabel : displayExpr(expr);
        ctx.fillText(exprText || '電卓', 400, 130, 720);
        ctx.fillStyle = '#e6f4f4';
        var resultText = resultEl.textContent;
        ctx.font = 'bold ' + (resultText.length > 14 ? 52 : 84) + 'px sans-serif';
        ctx.fillText(resultText, 400, 260, 720);
        try {
          var k2 = E.kansujiText(resultText);
          ctx.fillStyle = '#a5d0d4'; ctx.font = '30px sans-serif';
          ctx.fillText(k2.kanji, 400, 340, 720);
        } catch (e) {}
        ctx.fillStyle = '#61d095'; ctx.font = '26px sans-serif';
        ctx.fillText('電卓・計算サイト', 400, 440);
        var a = document.createElement('a');
        a.href = canvas.toDataURL('image/png');
        a.download = 'keisan-result.png';
        document.body.appendChild(a); a.click(); a.remove();
        toast('結果カードを保存しました');
      } catch (e) { toast('画像を作れませんでした'); }
    });

    onReuse = function (item) {
      expr = /Ans|M(?![a-z])|税込|税抜/.test(item.expr) ? item.result.replace(/,/g, '') : item.expr
        .replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/√\(/g, 'sqrt(').replace(/π/g, 'pi');
      justEvaluated = false; lastLabel = '';
      render();
      root.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    onAppend = function (item) {
      var value = item.result.replace(/,/g, '');
      if (justEvaluated) { expr = 'Ans+' + value; }
      else if (!expr) { expr = value; }
      else if (/[+\-*/(]$/.test(expr)) { expr += value; }
      else { expr += '+' + value; }
      justEvaluated = false; lastLabel = '';
      render();
      root.scrollIntoView({ behavior: 'smooth', block: 'start' });
      toast('答えを追加しました');
    };

    /* Paste: full-width digits, commas, 円, 税込/税抜 suffix */
    document.addEventListener('paste', function (ev) {
      var tag = (ev.target && ev.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      var text = ev.clipboardData && ev.clipboardData.getData('text');
      if (!text) return;
      ev.preventDefault();
      try {
        var parsed = E.normalizePaste(text);
        expr = parsed.expr;
        justEvaluated = false; lastLabel = '';
        render();
        if (parsed.action) applyTax(parsed.action === 'tax-in' ? 'in' : 'out');
        else toast('貼り付けました');
      } catch (e) { toast(e.message); }
    });

    document.addEventListener('keydown', function (ev) {
      var tag = (ev.target && ev.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      var k = ev.key;
      if (/^[0-9.]$/.test(k)) handleKey(k);
      else if (k === '+' || k === '-' || k === '*' || k === '/' || k === '(' || k === ')' || k === '%') handleKey(k);
      else if (k === 'Enter' || k === '=') { ev.preventDefault(); commit(); }
      else if (k === 'Backspace') { ev.preventDefault(); backspace(); }
      else if (k === 'Escape') handleKey('ac');
      else if (k === 'x' || k === 'X') handleKey('*');
    });

    /* Shared expression via ?expr= (sanitized by normalizePaste) */
    try {
      var shared = new URLSearchParams(location.search).get('expr');
      if (shared) {
        var parsedShared = E.normalizePaste(shared);
        expr = parsedShared.expr;
      }
    } catch (e) { expr = ''; }

    render();
  }

  /* ---------- Form tools ---------- */
  function num(id) {
    var el = document.getElementById(id);
    if (!el || el.value === '') return null;
    var v = Number(el.value);
    return Number.isFinite(v) ? v : null;
  }
  function setAnswerIn(scope, main, sub, isError) {
    var box = scope.querySelector('.answer');
    if (!box) return;
    box.className = 'answer' + (isError ? ' error' : '');
    box.querySelector('.main').textContent = main;
    var subEl = box.querySelector('.sub');
    if (subEl) subEl.textContent = sub || '';
  }
  function setRowsIn(scope, rows) {
    var ul = scope.querySelector('.result-rows');
    if (!ul) return;
    ul.innerHTML = '';
    rows.forEach(function (r) {
      var li = document.createElement('li');
      var s = document.createElement('span'); s.textContent = r[0];
      var b = document.createElement('b'); b.textContent = r[1];
      li.appendChild(s); li.appendChild(b); ul.appendChild(li);
    });
  }
  function todayLocal() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
  }
  function segValue(scope, attr) {
    var el = scope.querySelector('[' + attr + '][aria-pressed="true"]');
    return el ? el.getAttribute(attr) : null;
  }
  function initSeg(scope, attr, onChange) {
    scope.querySelectorAll('[' + attr + ']').forEach(function (btn) {
      btn.addEventListener('click', function () {
        scope.querySelectorAll('[' + attr + ']').forEach(function (b) {
          b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
        });
        onChange();
      });
    });
  }
  function watch(ids, fn) {
    ids.forEach(function (id) {
      var el = document.getElementById(id);
      if (el) { el.addEventListener('input', fn); el.addEventListener('change', fn); }
    });
    fn();
  }
  var yen = function (v) { return E.formatFloat(v) + '円'; };

  document.querySelectorAll('[data-tool]').forEach(function (tool) {
    var kind = tool.getAttribute('data-tool');

    if (kind === 'shohizei') {
      var updateTax = function () {
        var amount = num('amount');
        var rateSel = segValue(tool, 'data-rate');
        document.getElementById('custom-rate-field').style.display = rateSel === 'custom' ? '' : 'none';
        var rate = rateSel === 'custom' ? num('custom-rate') : Number(rateSel);
        if (amount === null || rate === null) { setAnswerIn(tool, '金額を入力してください', ''); setRowsIn(tool, []); return; }
        try {
          var r = E.calcTax(amount, rate, segValue(tool, 'data-direction'),
            document.getElementById('rounding').value);
          setAnswerIn(tool, '税込 ' + yen(r.total), '消費税率 ' + rate + '%');
          setRowsIn(tool, [['税抜金額', yen(r.base)], ['消費税額', yen(r.tax)], ['税込金額', yen(r.total)]]);
        } catch (e) { setAnswerIn(tool, e.message, '', true); setRowsIn(tool, []); }
      };
      initSeg(tool, 'data-direction', updateTax);
      initSeg(tool, 'data-rate', updateTax);
      watch(['amount', 'custom-rate', 'rounding'], updateTax);
    }

    if (kind === 'shohizei-items') {
      var rowsEl = document.getElementById('item-rows');
      function addItemRow(name, amount, rate) {
        var row = document.createElement('div');
        row.className = 'item-row';
        row.innerHTML =
          '<input type="text" class="item-name" placeholder="品目名（任意）" aria-label="品目名">' +
          '<input type="number" class="item-amount" inputmode="decimal" min="0" placeholder="税抜金額（円）" aria-label="税抜金額">' +
          '<select class="item-rate" aria-label="税率">' +
          '<option value="10">10%</option><option value="8">8%</option></select>' +
          '<button type="button" class="icon-btn item-remove">削除</button>';
        if (name) row.querySelector('.item-name').value = name;
        if (amount !== undefined && amount !== null) row.querySelector('.item-amount').value = amount;
        if (rate) row.querySelector('.item-rate').value = String(rate);
        row.querySelector('.item-remove').addEventListener('click', function () {
          row.remove(); updateItems();
        });
        row.querySelectorAll('input,select').forEach(function (el) {
          el.addEventListener('input', updateItems);
          el.addEventListener('change', updateItems);
        });
        rowsEl.appendChild(row);
      }
      function updateItems() {
        var items = [];
        rowsEl.querySelectorAll('.item-row').forEach(function (row) {
          var v = row.querySelector('.item-amount').value;
          if (v === '') return;
          items.push({ amount: Number(v), rate: Number(row.querySelector('.item-rate').value) });
        });
        if (!items.length) { setAnswerIn(tool, '品目を入力してください', ''); setRowsIn(tool, []); return; }
        try {
          var r = E.multiItemTax(items, document.getElementById('items-rounding').value);
          setAnswerIn(tool, '合計（税込） ' + yen(r.total),
            '税抜 ' + yen(r.base) + ' ＋ 消費税 ' + yen(r.tax));
          var rows = [];
          r.byRate.forEach(function (g) {
            rows.push([g.rate + '%対象 小計（税抜）', yen(g.base)]);
            rows.push([g.rate + '% 消費税額', yen(g.tax)]);
            rows.push([g.rate + '%対象 合計（税込）', yen(g.total)]);
          });
          rows.push(['合計（税込）', yen(r.total)]);
          setRowsIn(tool, rows);
        } catch (e) { setAnswerIn(tool, e.message, '', true); setRowsIn(tool, []); }
      }
      document.getElementById('add-item').addEventListener('click', function () { addItemRow(); });
      document.getElementById('items-rounding').addEventListener('change', updateItems);
      addItemRow('', 1000, 10);
      addItemRow('', 1000, 8);
      updateItems();
      var copyItems = tool.querySelector('[data-copy-items]');
      if (copyItems) copyItems.addEventListener('click', function () {
        copyText(tool.querySelector('.answer .main').textContent);
      });
    }

    if (kind === 'nissu') {
      var startEl = document.getElementById('start'), endEl = document.getElementById('end');
      if (!startEl.value) startEl.value = todayLocal();
      if (!endEl.value) {
        var d = new Date(); d.setDate(d.getDate() + 30);
        endEl.value = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' +
          String(d.getDate()).padStart(2, '0');
      }
      watch(['start', 'end'], function () {
        if (!startEl.value || !endEl.value) { setAnswerIn(tool, '日付を選んでください', ''); setRowsIn(tool, []); return; }
        try {
          var r = E.daysCalc(startEl.value, endEl.value);
          setAnswerIn(tool, E.formatFloat(r.diff) + '日',
            r.diff < 0 ? '終了日が開始日より前です（' + r.weeks + '週と' + r.restDays + '日前）'
                       : r.weeks + '週と' + r.restDays + '日');
          setRowsIn(tool, [
            ['日数（終了日 − 開始日）', E.formatFloat(r.diff) + '日'],
            ['両端を含む日数', E.formatFloat(r.inclusive) + '日'],
            ['土日を除く日数（両端を含む）', E.formatFloat(r.weekdaysExclWeekend) + '日'],
          ]);
        } catch (e) { setAnswerIn(tool, e.message, '', true); setRowsIn(tool, []); }
      });
    }

    if (kind === 'percent') {
      var labels = {
        ratio: ['A', 'B', 'AはBの何%ですか'],
        of: ['A（%）', 'B', 'BのA%はいくつですか'],
        change: ['前の値 A', '後の値 B', 'AからBへの増減率'],
        original: ['増減率 A（%）', '増減後の値 B', 'A%増減してBになった、元の値はいくつですか'],
      };
      var updatePct = function () {
        var mode = segValue(tool, 'data-mode');
        document.getElementById('label-a').textContent = labels[mode][0];
        document.getElementById('label-b').textContent = labels[mode][1];
        document.getElementById('mode-desc').textContent = labels[mode][2];
        var a = num('a'), b = num('b');
        if (a === null || b === null) { setAnswerIn(tool, '数字を入力してください', ''); return; }
        try {
          var r = E.percentCalc(mode, a, b);
          setAnswerIn(tool, E.formatFloat(r.value) + (mode === 'ratio' || mode === 'change' ? '%' : ''),
            '計算式：' + r.formula + ' ＝ ' + E.formatFloat(r.value));
        } catch (e) { setAnswerIn(tool, e.message, '', true); }
      };
      initSeg(tool, 'data-mode', updatePct);
      watch(['a', 'b'], updatePct);
    }

    if (kind === 'nenrei') {
      var baseEl = document.getElementById('base');
      if (!baseEl.value) baseEl.value = todayLocal();
      watch(['birth', 'base'], function () {
        var birth = document.getElementById('birth').value;
        if (!birth || !baseEl.value) { setAnswerIn(tool, '生年月日を選んでください', ''); setRowsIn(tool, []); return; }
        try {
          var r = E.ageCalc(birth, baseEl.value);
          setAnswerIn(tool, '満' + r.years + '歳' + r.months + 'か月' + r.days + '日', '');
          var school = E.schoolYears(birth, baseEl.value);
          var schoolUl = tool.querySelector('[data-school-rows]');
          if (schoolUl) {
            schoolUl.innerHTML = '';
            [
              ['現在の学年（目安）', school.current],
              ['小学校', school.elementaryEntry + '年4月入学〜' + school.elementaryGrad + '年3月卒業'],
              ['中学校', school.juniorEntry + '年4月入学〜' + school.juniorGrad + '年3月卒業'],
              ['高校', school.highEntry + '年4月入学〜' + school.highGrad + '年3月卒業'],
              ['大学（4年制・目安）', school.universityEntry + '年4月入学〜' + school.universityGrad + '年3月卒業'],
            ].forEach(function (row) {
              var li = document.createElement('li');
              var sp = document.createElement('span'); sp.textContent = row[0];
              var bb = document.createElement('b'); bb.textContent = row[1];
              li.appendChild(sp); li.appendChild(bb); schoolUl.appendChild(li);
            });
          }
          setRowsIn(tool, [
            ['生まれてからの日数', E.formatFloat(r.daysLived) + '日'],
            ['次の誕生日', r.nextBirthday.replace(/-/g, '/')],
            ['次の誕生日まで', 'あと' + E.formatFloat(r.daysToNextBirthday) + '日'],
          ]);
        } catch (e) { setAnswerIn(tool, e.message, '', true); setRowsIn(tool, []); }
      });
    }

    if (kind === 'waribiki') {
      var updateWaribiki = function () {
        var price = num('price'), value = num('value');
        var type = segValue(tool, 'data-type');
        document.getElementById('value-label').textContent = type === 'wari' ? '何割引き' : '何%オフ';
        if (price === null || value === null) { setAnswerIn(tool, '金額を入力してください', ''); setRowsIn(tool, []); return; }
        try {
          var r = E.discountCalc(price, value, type);
          setAnswerIn(tool, yen(r.final), E.formatFloat(r.percent) + '%引き');
          setRowsIn(tool, [['元の金額', yen(price)], ['安くなる金額', yen(r.saved)], ['割引後の金額', yen(r.final)]]);
        } catch (e) { setAnswerIn(tool, e.message, '', true); setRowsIn(tool, []); }
      };
      initSeg(tool, 'data-type', updateWaribiki);
      watch(['price', 'value'], updateWaribiki);
    }


    if (kind === 'jikan') {
      var updateJikan = function () {
        var a = [num('a-h'), num('a-m'), num('a-s')];
        var b = [num('b-h'), num('b-m'), num('b-s')];
        if (a.concat(b).some(function (v) { return v === null; })) {
          setAnswerIn(tool, '時間を入力してください', ''); setRowsIn(tool, []); return;
        }
        try {
          var r = E.timeCalc(a, b, segValue(tool, 'data-op'));
          setAnswerIn(tool, r.text, '合計 ' + E.formatFloat(r.totalMinutes) + '分');
          setRowsIn(tool, [
            ['合計（分）', E.formatFloat(r.totalMinutes) + '分'],
            ['合計（時間・小数）', E.formatFloat(r.decimalHours) + '時間'],
            ['合計（秒）', E.formatFloat(r.totalSeconds) + '秒'],
          ]);
        } catch (e) { setAnswerIn(tool, e.message, '', true); setRowsIn(tool, []); }
      };
      initSeg(tool, 'data-op', updateJikan);
      watch(['a-h', 'a-m', 'a-s', 'b-h', 'b-m', 'b-s'], updateJikan);
    }

    if (kind === 'jikan-convert') {
      var updateConvert = function () {
        var v = num('conv-value');
        if (v === null) { setAnswerIn(tool, '数字を入力してください', ''); setRowsIn(tool, []); return; }
        try {
          var r = E.timeConvert(v, segValue(tool, 'data-unit'));
          setAnswerIn(tool, r.text, '');
          setRowsIn(tool, [
            ['時間', E.formatFloat(r.hours) + '時間'],
            ['分', E.formatFloat(r.minutes) + '分'],
            ['秒', E.formatFloat(r.seconds) + '秒'],
          ]);
        } catch (e) { setAnswerIn(tool, e.message, '', true); setRowsIn(tool, []); }
      };
      initSeg(tool, 'data-unit', updateConvert);
      watch(['conv-value'], updateConvert);
    }

    if (kind === 'jikan-work') {
      watch(['work-start', 'work-end', 'break-min'], function () {
        var start = document.getElementById('work-start').value;
        var end = document.getElementById('work-end').value;
        var brk = num('break-min');
        if (!start || !end || brk === null) {
          setAnswerIn(tool, '時刻と休憩を入力してください', ''); setRowsIn(tool, []); return;
        }
        try {
          var r = E.workTimeCalc(start, end, brk);
          setAnswerIn(tool, r.text, r.nextDay ? '終了は翌日として計算しました' : '');
          setRowsIn(tool, [
            ['勤務時間（分）', E.formatFloat(r.workMinutes) + '分'],
            ['勤務時間（時間・小数）', E.formatFloat(r.decimalHours) + '時間'],
          ]);
        } catch (e) { setAnswerIn(tool, e.message, '', true); setRowsIn(tool, []); }
      });
    }

    if (kind === 'gasoline') {
      watch(['distance', 'efficiency', 'gas-price'], function () {
        var d = num('distance'), eff = num('efficiency'), price = num('gas-price');
        if (d === null || eff === null || price === null) {
          setAnswerIn(tool, '数字を入力してください', ''); setRowsIn(tool, []); return;
        }
        try {
          var r = E.gasolineCalc(d, eff, price);
          setAnswerIn(tool, 'ガソリン代 ' + yen(Math.round(r.cost)), '');
          setRowsIn(tool, [
            ['必要なガソリン', E.formatFloat(r.liters) + 'L'],
            ['ガソリン代', yen(r.cost)],
            ['1kmあたり', yen(r.perKm)],
          ]);
        } catch (e) { setAnswerIn(tool, e.message, '', true); setRowsIn(tool, []); }
      });
    }

    if (kind === 'gasoline-efficiency') {
      watch(['eff-distance', 'eff-liters'], function () {
        var d = num('eff-distance'), l = num('eff-liters');
        if (d === null || l === null) { setAnswerIn(tool, '数字を入力してください', ''); return; }
        try {
          var r = E.fuelEfficiencyCalc(d, l);
          setAnswerIn(tool, '燃費 ' + E.formatFloat(r.kmPerLiter) + 'km/L', '');
        } catch (e) { setAnswerIn(tool, e.message, '', true); }
      });
    }

    if (kind === 'jikyu') {
      watch(['hourly', 'work-h', 'work-m'], function () {
        var h = num('hourly'), wh = num('work-h'), wm = num('work-m');
        if (h === null || wh === null || wm === null) {
          setAnswerIn(tool, '数字を入力してください', ''); setRowsIn(tool, []); return;
        }
        try {
          var r = E.hourlyCalc(h, wh, wm);
          setAnswerIn(tool, yen(r.pay), E.formatFloat(r.decimalHours) + '時間分');
          setRowsIn(tool, [
            ['労働時間（分）', E.formatFloat(r.totalMinutes) + '分'],
            ['労働時間（時間・小数）', E.formatFloat(r.decimalHours) + '時間'],
          ]);
        } catch (e) { setAnswerIn(tool, e.message, '', true); setRowsIn(tool, []); }
      });
    }

    if (kind === 'jikyu-reverse') {
      watch(['rev-hourly', 'target'], function () {
        var h = num('rev-hourly'), t = num('target');
        if (h === null || t === null) { setAnswerIn(tool, '数字を入力してください', ''); return; }
        try {
          var r = E.hourlyReverseCalc(h, t);
          setAnswerIn(tool, r.text, E.formatFloat(r.decimalHours) + '時間');
        } catch (e) { setAnswerIn(tool, e.message, '', true); }
      });
    }

    if (kind === 'taishibou') {
      var updateBody = function () {
        var sex = segValue(tool, 'data-sex');
        document.getElementById('hip-field').style.display = sex === 'female' ? '' : 'none';
        var height = num('height'), weight = num('weight'), neck = num('neck'),
            waist = num('waist'), hip = num('hip');
        if (height === null || neck === null || waist === null ||
            (sex === 'female' && hip === null)) {
          setAnswerIn(tool, '測定値を入力してください', ''); setRowsIn(tool, []); return;
        }
        try {
          var r = E.bodyFatCalc(sex, height, neck, waist, hip);
          var rows = [['体脂肪率（推定値）', E.formatFloat(r.percent) + '%']];
          if (weight !== null) {
            try { rows.push(['BMI', E.formatFloat(E.bmiCalc(height, weight).bmi)]); } catch (e) {}
          }
          setAnswerIn(tool, '体脂肪率 約' + E.formatFloat(r.percent) + '%', '米国海軍式による推定値です');
          setRowsIn(tool, rows);
        } catch (e) { setAnswerIn(tool, e.message, '', true); setRowsIn(tool, []); }
      };
      initSeg(tool, 'data-sex', updateBody);
      watch(['height', 'weight', 'neck', 'waist', 'hip'], updateBody);
    }

    if (kind === 'warikan') {
      watch(['total', 'people', 'unit', 'extra'], function () {
        var total = num('total'), people = num('people'),
            unit = Number(document.getElementById('unit').value), extra = num('extra');
        if (total === null || people === null || extra === null) {
          setAnswerIn(tool, '金額と人数を入力してください', ''); setRowsIn(tool, []); return;
        }
        try {
          var r = E.warikanCalc(total, people, unit, extra);
          setAnswerIn(tool, '1人あたり ' + yen(r.perPerson),
            people > 1 ? '幹事は ' + yen(r.organizer) : '');
          setRowsIn(tool, [
            ['1人あたり（幹事以外）', yen(r.perPerson)],
            ['幹事', yen(r.organizer)],
            ['合計', yen(total)],
          ]);
        } catch (e) { setAnswerIn(tool, e.message, '', true); setRowsIn(tool, []); }
      });
    }

    if (kind === 'otsuri') {
      var lastOtsuriLine = '';
      watch(['otsuri-total', 'otsuri-paid'], function () {
        var total = num('otsuri-total'), paid = num('otsuri-paid');
        if (total === null || paid === null) {
          setAnswerIn(tool, '金額を入力してください', ''); setRowsIn(tool, []);
          lastOtsuriLine = ''; return;
        }
        try {
          var r = E.otsuriCalc(total, paid);
          lastOtsuriLine = E.formatFloat(r.change) + '円のお返しです';
          setAnswerIn(tool, 'お釣り ' + yen(r.change), lastOtsuriLine);
          var rows = r.breakdown.map(function (b) {
            return [E.formatFloat(b.denom) + '円' + (b.denom >= 1000 ? '札' : '玉'),
              b.count + (b.denom >= 1000 ? '枚' : '枚')];
          });
          if (!rows.length) rows = [['お釣り', 'なし（ちょうどです）']];
          rows.push(['合計', yen(total)], ['お預かり', yen(paid)]);
          setRowsIn(tool, rows);
        } catch (e) {
          setAnswerIn(tool, e.message, '', true); setRowsIn(tool, []);
          lastOtsuriLine = '';
        }
      });
      var copyOtsuri = tool.querySelector('[data-copy-otsuri]');
      if (copyOtsuri) copyOtsuri.addEventListener('click', function () {
        if (lastOtsuriLine) copyText(lastOtsuriLine, '声かけ文をコピーしました');
        else toast('先に金額を入力してください');
      });
    }

    var copyAnswer = tool.querySelector('[data-copy-answer]');
    if (copyAnswer) copyAnswer.addEventListener('click', function () {
      copyText(tool.querySelector('.answer .main').textContent);
    });
  });

  /* ---------- PWA: offline cache (https / localhost only) ---------- */
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    try {
      var inSubdir = /\/(keisanki|shohizei|kansu|nissu|percent|nenrei|waribiki|jikan|gasoline|jikyu|taishibou|warikan|otsuri)\//.test(location.pathname);
      navigator.serviceWorker.register(inSubdir ? '../sw.js' : 'sw.js').catch(function () {});
    } catch (e) {}
  }
})();
