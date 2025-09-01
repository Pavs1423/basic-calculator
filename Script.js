/* script.js - Enhanced Basic Calculator
   - Decimal.js used for arithmetic precision
   - History panel (localStorage, last 10)
   - Theme toggle persisted in localStorage
   - Micro-interaction ripple animations
   - Exposes window.calc API for testing: evaluateExpression(str)
*/

(() => {
  // Ensure Decimal is available
  if (typeof Decimal === 'undefined') {
    console.error('Decimal.js not found. Please include decimal.js before script.js');
  } else {
    // Set high precision
    Decimal.set({ precision: 60, rounding: Decimal.ROUND_HALF_UP });
  }

  // UI refs
  const displayExpression = document.querySelector('[data-expression]');
  const displayCurrent = document.querySelector('[data-current]');
  const buttons = document.querySelector('.buttons');
  const historyPanel = document.getElementById('historyPanel');
  const historyList = document.getElementById('historyList');
  const openHistoryBtn = document.getElementById('openHistory');
  const clearHistoryBtn = document.getElementById('clearHistoryBtn');
  const themeToggle = document.getElementById('themeToggle');

  // State
  let expression = '';
  let memory = new Decimal(0);
  const MAX_LENGTH = 240;
  const HISTORY_KEY = 'calc_history_v1';
  const THEME_KEY = 'calc_theme_v1';
  const MAX_HISTORY = 10;

  // ---------- UI helpers ----------
  function updateDisplay(currentOverride) {
    displayExpression.textContent = expression;
    displayCurrent.textContent = (typeof currentOverride !== 'undefined') ? currentOverride : (expression === '' ? '0' : expression);
  }

  // ripple effect
  function createRipple(target, ev) {
    // create an element and animate
    const rect = target.getBoundingClientRect();
    const ripple = document.createElement('span');
    ripple.className = 'ripple-effect';
    const size = Math.max(rect.width, rect.height) * 0.9;
    ripple.style.width = ripple.style.height = size + 'px';
    // position center at click
    const x = (ev.clientX || ev.touches?.[0]?.clientX) - rect.left - size / 2;
    const y = (ev.clientY || ev.touches?.[0]?.clientY) - rect.top - size / 2;
    ripple.style.left = x + 'px';
    ripple.style.top = y + 'px';
    target.appendChild(ripple);
    ripple.addEventListener('animationend', () => ripple.remove());
  }

  // ---------- Persistence: history & theme ----------
  function loadHistory() {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      if (!raw) return [];
      return JSON.parse(raw);
    } catch { return []; }
  }
  function saveHistory(arr) {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(arr.slice(0, MAX_HISTORY)));
  }
  function addToHistory(expr, result) {
    const hist = loadHistory();
    const entry = { expr, result, ts: Date.now() };
    hist.unshift(entry);
    // dedupe identical top entry
    if (hist.length > 1 && hist[1].expr === expr) hist.splice(1,1);
    saveHistory(hist.slice(0, MAX_HISTORY));
    renderHistory();
  }
  function clearHistory() {
    localStorage.removeItem(HISTORY_KEY);
    renderHistory();
  }
  function renderHistory() {
    const hist = loadHistory();
    historyList.innerHTML = '';
    if (!hist.length) {
      const li = document.createElement('li');
      li.textContent = 'No history yet';
      li.setAttribute('aria-hidden','true');
      historyList.appendChild(li);
      return;
    }
    hist.forEach((h, idx) => {
      const li = document.createElement('li');
      const time = new Date(h.ts).toLocaleString();
      li.innerHTML = `<div class="hist-expr">${escapeHtml(h.expr)}</div><div class="hist-res">${escapeHtml(String(h.result))} <span class="muted">• ${time}</span></div>`;
      li.addEventListener('click', () => {
        expression = h.expr;
        updateDisplay();
        closeHistory();
      });
      historyList.appendChild(li);
    });
  }

  function escapeHtml(s) {
    return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  }

  // Theme persistence
  function loadTheme() {
    try {
      const t = localStorage.getItem(THEME_KEY);
      if (t) document.documentElement.setAttribute('data-theme', t);
    } catch {}
  }
  function toggleTheme() {
    const cur = document.documentElement.getAttribute('data-theme');
    const next = (cur === 'dark') ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem(THEME_KEY, next);
  }

  // Initialize theme
  (function initTheme() {
    loadTheme();
    // If no theme saved, prefer system dark
    if (!localStorage.getItem(THEME_KEY)) {
      const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      document.documentElement.setAttribute('data-theme', prefersDark ? 'dark' : 'light');
    }
  })();

  // ---------- Tokenize + Shunting-yard + RPN evaluator using Decimal ----------
  function sanitizeForEval(str) {
    return str.replace(/×/g, '*').replace(/÷/g, '/').replace(/[^\d+\-*/().% ]/g, '');
  }

  function tokenize(expr) {
    const tokens = [];
    let i = 0;
    const len = expr.length;
    while (i < len) {
      const ch = expr[i];
      if (ch === ' ') { i++; continue; }
      // numbers (with decimal)
      if (/\d|\./.test(ch) || ((ch === '-' ) && (i === 0 || /[+\-*/(]/.test(expr[i-1])) && /\d|\./.test(expr[i+1] || ''))) {
        let num = '';
        if (ch === '-' && expr[i+1] === '(') {
          tokens.push('0');
          tokens.push('-');
          i++;
          continue;
        }
        if (ch === '-') { num += '-'; i++; }
        while (i < len && /[\d.]/.test(expr[i])) num += expr[i++];
        tokens.push(num);
        continue;
      }
      if (ch === '(' || ch === ')') { tokens.push(ch); i++; continue; }
      if (ch === '%') { tokens.push('%'); i++; continue; }
      if (/[+\-*/]/.test(ch)) { tokens.push(ch); i++; continue; }
      i++;
    }
    return tokens;
  }

  function toRPN(tokens) {
    const output = [];
    const ops = [];
    const precedence = { '+':1, '-':1, '*':2, '/':2, '%':3 };
    const isOperator = tok => ['+','-','*','/','%'].includes(tok);

    tokens.forEach(tok => {
      if (/^-?\d+(\.\d+)?$/.test(tok)) output.push(tok);
      else if (isOperator(tok)) {
        if (tok === '%') { output.push(tok); return; }
        while (ops.length > 0 && isOperator(ops[ops.length - 1]) && precedence[ops[ops.length - 1]] >= precedence[tok]) {
          output.push(ops.pop());
        }
        ops.push(tok);
      } else if (tok === '(') ops.push(tok);
      else if (tok === ')') {
        while (ops.length && ops[ops.length - 1] !== '(') output.push(ops.pop());
        ops.pop();
      }
    });

    while (ops.length) output.push(ops.pop());
    return output;
  }

  function evalRPN(rpn) {
    const stack = [];
    for (let tok of rpn) {
      if (/^-?\d+(\.\d+)?$/.test(tok)) {
        stack.push(new Decimal(tok));
      } else if (tok === '%') {
        if (!stack.length) throw new Error('Invalid % usage');
        const a = stack.pop();
        stack.push(a.dividedBy(100));
      } else if (['+','-','*','/'].includes(tok)) {
        if (stack.length < 2) throw new Error('Invalid expression');
        const b = stack.pop();
        const a = stack.pop();
        let res;
        switch (tok) {
          case '+': res = a.plus(b); break;
          case '-': res = a.minus(b); break;
          case '*': res = a.times(b); break;
          case '/':
            if (b.isZero()) throw new Error('DIV0');
            res = a.dividedBy(b);
            break;
        }
        stack.push(res);
      } else {
        throw new Error('Unknown token: ' + tok);
      }
    }
    if (stack.length !== 1) throw new Error('Invalid expression');
    return stack[0];
  }

  function formatResultDecimal(dec) {
    if (!dec.isFinite()) throw new Error('DIV0');
    // Show up to 12 significant digits, but keep full precision for large/small numbers using toString()
    // Remove trailing zeros after decimal
    const s = dec.toSignificantDigits(18).toString(); // human-friendly
    return s;
  }

  // Public evaluation function (exposed for tests)
  function evaluateExpressionString(rawExpr) {
    if (rawExpr.trim() === '') return new Decimal(0);
    if (rawExpr.length > MAX_LENGTH) throw new Error('TOO_LONG');
    const expr = sanitizeForEval(rawExpr);
    const tokens = tokenize(expr);
    const rpn = toRPN(tokens);
    const dec = evalRPN(rpn);
    return dec;
  }

  // Attach to window.calc so tests can call it
  window.calc = window.calc || {};
  window.calc.evaluateExpression = (s) => {
    const dec = evaluateExpressionString(s);
    return formatResultDecimal(dec);
  };
  window.calc.evaluateExpressionDecimal = evaluateExpressionString; // returns Decimal instance

  // ---------- Actions (UI-linked) ----------
  function actionClear() { expression = ''; updateDisplay(); }
  function actionBackspace() { expression = expression.slice(0, -1); updateDisplay(); }
  function actionDecimal() {
    const lastNumberMatch = expression.match(/(-?\d+(\.\d*)?)$/);
    if (lastNumberMatch && lastNumberMatch[0].includes('.')) return;
    if (!lastNumberMatch) expression += '0.';
    else expression += '.';
    updateDisplay();
  }
  function actionNegate() {
    const m = expression.match(/(-?\d+(\.\d*)?)$/);
    if (!m) { expression = '-' + expression; updateDisplay(); return; }
    const num = m[0];
    const start = m.index;
    const toggled = num.startsWith('-') ? num.slice(1) : '-' + num;
    expression = expression.slice(0, start) + toggled;
    updateDisplay();
  }
  function actionPercent() {
    const m = expression.match(/(-?\d+(\.\d*)?)$/);
    if (!m) return;
    const num = m[0];
    const start = m.index;
    const valDec = new Decimal(num).dividedBy(100);
    expression = expression.slice(0, start) + valDec.toString();
    updateDisplay();
  }
  function actionSqrt() {
    try {
      const val = evaluateExpressionString(expression || '0');
      if (val.isNegative()) { updateDisplay('Error: sqrt of negative'); return; }
      const out = val.sqrt();
      expression = formatResultDecimal(out);
      updateDisplay();
      addToHistory('√(' + (expression || '0') + ')', expression);
    } catch (e) {
      updateDisplay('Error');
    }
  }
  function actionParen(paren) { expression += paren; updateDisplay(); }

  function actionMemory(cmd) {
    try {
      if (cmd === 'MC') { memory = new Decimal(0); }
      else if (cmd === 'MR') { expression += memory.toString(); updateDisplay(); }
      else if (cmd === 'M+') { const v = evaluateExpressionString(expression || '0'); memory = memory.plus(v); }
      else if (cmd === 'M-') { const v = evaluateExpressionString(expression || '0'); memory = memory.minus(v); }
      updateDisplay();
    } catch (e) {
      updateDisplay('Error');
    }
  }

  function actionEquals() {
    try {
      const dec = evaluateExpressionString(expression);
      const out = formatResultDecimal(dec);
      addToHistory(expression, out);
      expression = out;
      updateDisplay();
    } catch (e) {
      if (e.message === 'DIV0') updateDisplay('Error: Division by zero');
      else if (e.message === 'TOO_LONG') updateDisplay('Error: Input too long');
      else updateDisplay('Error');
    }
  }

  function appendNumber(digit) {
    // avoid multiple leading zeros
    const lastNum = expression.match(/(-?\d+(\.\d*)?)$/);
    if (lastNum && lastNum[0] === '0' && digit === '0') {
      if (!lastNum[0].includes('.')) return;
    }
    expression += digit;
    if (expression.length > MAX_LENGTH) {
      updateDisplay('Error: Too long');
      expression = expression.slice(0, MAX_LENGTH);
      return;
    }
    updateDisplay();
  }

  function appendOperator(op) {
    if (expression === '') { if (op === '-') { expression = '-'; updateDisplay(); } return; }
    if (/[+\-*/]$/.test(expression)) expression = expression.slice(0, -1) + op;
    else expression += op;
    updateDisplay();
  }

  // ---------- Button handling (delegation) ----------
  buttons.addEventListener('click', (ev) => {
    const btn = ev.target.closest('button');
    if (!btn) return;
    // ripple visual
    createRipple(btn, ev);
    if (btn.dataset.number) appendNumber(btn.dataset.number);
    else if (btn.dataset.operator) appendOperator(btn.dataset.operator);
    else if (btn.dataset.action) {
      const a = btn.dataset.action;
      if (a === 'clear') actionClear();
      else if (a === 'backspace') actionBackspace();
      else if (a === 'decimal') actionDecimal();
      else if (a === 'negate') actionNegate();
      else if (a === 'percent') actionPercent();
      else if (a === 'sqrt') actionSqrt();
      else if (a === 'equals') actionEquals();
      else if (a === 'paren') actionParen(btn.dataset.paren);
      else if (a === 'clearHistory') { clearHistory(); }
    } else if (btn.dataset.memory) {
      actionMemory(btn.dataset.memory);
    }
  });

  // Also support touch to get ripple from touches
  buttons.addEventListener('touchstart', (ev) => {
    const btn = ev.target.closest('button');
    if (!btn) return;
    createRipple(btn, ev);
  }, {passive:true});

  // ---------- Keyboard support ----------
  window.addEventListener('keydown', (ev) => {
    if (/^[0-9]$/.test(ev.key)) { appendNumber(ev.key); ev.preventDefault(); return; }
    if (ev.key === '.') { actionDecimal(); ev.preventDefault(); return; }
    if (['+', '-', '*', '/'].includes(ev.key)) { appendOperator(ev.key); ev.preventDefault(); return; }
    if (ev.key === 'Enter' || ev.key === '=') { actionEquals(); ev.preventDefault(); return; }
    if (ev.key === 'Backspace') { actionBackspace(); ev.preventDefault(); return; }
    if (ev.key === 'Escape') { actionClear(); ev.preventDefault(); return; }
    if (ev.key === '%') { actionPercent(); ev.preventDefault(); return; }
    if (ev.key === '(' || ev.key === ')') { actionParen(ev.key); ev.preventDefault(); return; }
    if (ev.key.toLowerCase() === 's') { actionSqrt(); ev.preventDefault(); return; }
  });

  // ---------- History panel toggles ----------
  function openHistory() {
    historyPanel.setAttribute('aria-hidden','false');
    openHistoryBtn.setAttribute('aria-expanded','true');
    renderHistory();
  }
  function closeHistory() {
    historyPanel.setAttribute('aria-hidden','true');
    openHistoryBtn.setAttribute('aria-expanded','false');
  }
  openHistoryBtn.addEventListener('click', () => {
    const expanded = openHistoryBtn.getAttribute('aria-expanded') === 'true';
    if (expanded) closeHistory(); else openHistory();
  });
  clearHistoryBtn.addEventListener('click', clearHistory);

  // Theme toggle
  themeToggle.addEventListener('click', toggleTheme);

  // ---------- Init ----------
  updateDisplay();
  renderHistory();

  // Expose some functions for debug/testing
  window.calc.__internal = {
    addToHistory,
    loadHistory,
    clearHistory,
    getExpression: () => expression
  };
})();
