// The maths engine behind the calculator, the equation and graph objects, and Astra's Solve, Verify
// and Graph commands. It runs the same on the device and on the server, and never calls a model.
//
// Input is parsed by mathjs and then checked against an allow-list of node types, operators and
// functions, so nothing but arithmetic, named functions and variables can run. Exact answers use
// fractions and polynomials (BigInt), and every answer is checked by putting it back into the
// original: "exact" when that check is done with fractions, "numeric" when it is done with
// floating point to a stated tolerance, never "verified" when it was not checked at all.
import {
  create, parseDependencies, derivativeDependencies, simplifyDependencies, fractionDependencies, addDependencies,
  subtractDependencies, multiplyDependencies, divideDependencies, powDependencies, unaryMinusDependencies,
  unaryPlusDependencies, factorialDependencies, modDependencies,
} from 'mathjs';

const m = create({
  parseDependencies, derivativeDependencies, simplifyDependencies, fractionDependencies, addDependencies, subtractDependencies,
  multiplyDependencies, divideDependencies, powDependencies, unaryMinusDependencies, unaryPlusDependencies, factorialDependencies, modDependencies,
});
const { OperatorNode, SymbolNode, ConstantNode, FunctionNode, ParenthesisNode } = m;
const F = (a, b) => (b === undefined ? m.fraction(a) : m.fraction(a, b));

export { CM } from './units.js';
export const MAX_INPUT = 600;
const MAX_NODES = 400;
const GREEK = ['alpha', 'beta', 'gamma', 'delta', 'theta', 'lambda', 'mu', 'phi', 'omega', 'sigma', 'tau', 'rho'];
const CONSTANTS = new Set(['pi', 'e']);
const GREEK_CHARS = { 'α': 'alpha', 'β': 'beta', 'γ': 'gamma', 'δ': 'delta', 'θ': 'theta', 'λ': 'lambda', 'μ': 'mu', 'φ': 'phi', 'ω': 'omega', 'σ': 'sigma', 'τ': 'tau', 'ρ': 'rho', 'π': 'pi' };

// Functions people may use, with how many arguments, and what they mean. log is base 10 and ln is
// natural, as on a school calculator.
const FUNCS = {
  sin: 1, cos: 1, tan: 1, sec: 1, csc: 1, cot: 1, asin: 1, acos: 1, atan: 1, sinh: 1, cosh: 1, tanh: 1,
  sqrt: 1, cbrt: 1, root: 2, abs: 1, exp: 1, ln: 1, log: 1, floor: 1, ceil: 1, round: 1, sign: 1,
  min: [2, 8], max: [2, 8], gcd: 2, lcm: 2, nCr: 2, nPr: 2, deg: 1,
};
const FN_NAMES = Object.keys(FUNCS).sort((a, b) => b.length - a.length);
const OPS = new Set(['add', 'subtract', 'multiply', 'divide', 'pow', 'unaryMinus', 'unaryPlus', 'factorial', 'mod']);

export class MathError extends Error {}
const fail = (msg) => { throw new MathError(msg); };

// ---------- reading what people type ----------
const SUP = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-' };
export function normalise(text) {
  // Superscripts first: NFKC would turn 5² into 52.
  let s = String(text ?? '').slice(0, MAX_INPUT).replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, (x) => `^(${[...x].map((c) => SUP[c]).join('')})`).normalize('NFKC');
  s = s.replace(/[×·∙⋅]/g, '*').replace(/÷/g, '/').replace(/[−–—]/g, '-').replace(/\*\*/g, '^')
    .replace(/≤/g, '<=').replace(/≥/g, '>=').replace(/≠/g, '!=').replace(/[αβγδθλμφωστρπ]/g, (c) => ` ${GREEK_CHARS[c]} `)
    .replace(/∛\s*/g, 'cbrt ').replace(/√\s*/g, 'sqrt ');
  // 30° → deg(30); also after a closing bracket: (x+10)° → deg(x+10).
  s = s.replace(/(\d+(?:\.\d+)?|[A-Za-z]\w*)\s*°/g, 'deg($1)');
  // A function name followed by a plain argument: sin 30 → sin(30), sqrt 2x stays sqrt(2)x.
  const names = FN_NAMES.join('|');
  s = s.replace(new RegExp(`\\b(${names})\\s*(\\^\\(?-?\\d+\\)?)?\\s+(?=[0-9A-Za-z.])((?:\\d+(?:\\.\\d+)?|[A-Za-z]\\w*))`, 'g'), (_, f, p, a) => (p ? `${f}(${a})${p}` : `${f}(${a})`));
  s = s.replace(new RegExp(`\\b(${names})(\\d+(?:\\.\\d+)?)`, 'g'), '$1($2)');
  // |x - 2| → abs(x - 2), when the bars pair up.
  if ((s.match(/\|/g) || []).length === 2) s = s.replace(/\|([^|]+)\|/, 'abs($1)');
  return s.replace(/\s+/g, ' ').trim();
}

// Splits "a = b", "a <= b", "a = b = c" at the top level (not inside brackets).
const RELS = ['<=', '>=', '!=', '=', '<', '>'];
function splitRelations(s) {
  const parts = [];
  const rels = [];
  let depth = 0, from = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (depth === 0) {
      const r = RELS.find((x) => s.startsWith(x, i));
      if (r) {
        if (r === '=' && s[i + 1] === '=') { parts.push(s.slice(from, i)); rels.push('='); from = i + 2; i++; continue; }
        parts.push(s.slice(from, i)); rels.push(r); from = i + r.length; i += r.length - 1;
      }
    }
  }
  parts.push(s.slice(from));
  return { parts: parts.map((p) => p.trim()), rels };
}

// Splits a list of equations at ; or newlines, and at commas outside brackets.
export function splitList(text) {
  const out = [];
  let depth = 0, cur = '';
  for (const c of String(text)) {
    if (c === '(' || c === '[') depth++;
    if (c === ')' || c === ']') depth--;
    if ((c === ';' || c === '\n' || (c === ',' && depth === 0))) { if (cur.trim()) out.push(cur.trim()); cur = ''; } else cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

// Parses one expression and rebuilds it from allowed parts only.
export function parseExpression(text, { ans } = {}) {
  const s = normalise(text);
  if (!s) fail('Type an expression.');
  let node;
  try { node = m.parse(s); } catch (e) { fail(`Could not read “${s}”: ${String(e.message).replace(/\s*\(char \d+\)/, '')}.`); }
  let count = 0;
  const clean = (n) => {
    if (++count > MAX_NODES) fail('That expression is too long.');
    switch (n.type) {
      case 'ConstantNode':
        if (typeof n.value !== 'number' || !Number.isFinite(n.value)) fail('Only numbers can be used as values.');
        return new ConstantNode(n.value);
      case 'ParenthesisNode': return new ParenthesisNode(clean(n.content));
      case 'SymbolNode': return symbol(n.name, ans);
      case 'OperatorNode':
        if (!OPS.has(n.fn)) fail(`“${n.op}” is not supported here.`);
        return new OperatorNode(n.op, n.fn, n.args.map(clean), n.implicit);
      case 'FunctionNode': {
        const name = n.fn?.name;
        const want = FUNCS[name];
        if (want === undefined) {
          // x(x+1) means x times (x+1).
          if (name && /^[A-Za-z]$/.test(name) && n.args.length === 1) return new OperatorNode('*', 'multiply', [symbol(name, ans), new ParenthesisNode(clean(n.args[0]))], true);
          fail(name ? `“${name}” is not a function this calculator knows.` : 'That is not supported here.');
        }
        const [lo, hi] = Array.isArray(want) ? want : [want, want];
        if (n.args.length < lo || n.args.length > hi) fail(`${name} takes ${lo === hi ? lo : `${lo} to ${hi}`} value${hi === 1 ? '' : 's'}.`);
        return new FunctionNode(new SymbolNode(name), n.args.map(clean));
      }
      default: fail('That is not supported here.');
    }
    return null;
  };
  return clean(node);
}

function symbol(name, ans) {
  if (CONSTANTS.has(name) || GREEK.includes(name) || /^[A-Za-z]$/.test(name)) return new SymbolNode(name);
  if (name === 'Ans') { if (ans == null) fail('There is no previous answer yet.'); return new SymbolNode('Ans'); }
  if (FUNCS[name] !== undefined) fail(`${name} needs a value in brackets, for example ${name}(30).`);
  if (/^[A-Za-z]+$/.test(name) && name.length <= 6) {
    // xy means x times y.
    return [...name].map((c) => new SymbolNode(c)).reduce((a, b) => new OperatorNode('*', 'multiply', [a, b], true));
  }
  fail(`“${name}” is not something this calculator knows.`);
  return null;
}

export function variablesOf(node) {
  const set = new Set();
  node.traverse((n, path, parent) => {
    if (n.type === 'SymbolNode' && !(parent?.type === 'FunctionNode' && path === 'fn') && !CONSTANTS.has(n.name) && n.name !== 'Ans') set.add(n.name);
  });
  return [...set].sort((a, b) => (a === 'x' ? -1 : b === 'x' ? 1 : a.localeCompare(b)));
}

// ---------- numbers ----------
const RAD = Math.PI / 180;
const snap = (v, x) => (Math.abs(v) < 1e-14 && Math.abs(x) > 1e-3 ? 0 : v);
// Degrees: whole multiples of 90° are exact, so sin 180° is 0 and tan 90° is undefined.
function trigDeg(fn, x) {
  const r = ((x % 360) + 360) % 360;
  if (Number.isFinite(r) && Math.abs(r - Math.round(r / 90) * 90) < 1e-12) {
    const q = Math.round(r / 90) % 4;
    const sin = [0, 1, 0, -1][q], cos = [1, 0, -1, 0][q];
    if (fn === 'sin') return sin;
    if (fn === 'cos') return cos;
    return cos === 0 ? NaN : sin / cos;
  }
  return Math[fn](x * RAD);
}
const factorial = (n) => {
  if (!Number.isInteger(n) || n < 0 || n > 170) return NaN;
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
};
const gcdN = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; };

function scopeFor(angle, vars = {}, ans) {
  const deg = angle === 'deg';
  const t = (fn) => (x) => (deg ? trigDeg(fn, x) : snap(Math[fn](x), x));
  const inv = (fn) => (x) => (deg ? Math[fn](x) / RAD : Math[fn](x));
  const sin = t('sin'), cos = t('cos'), tan = t('tan');
  const s = {
    pi: Math.PI, e: Math.E, Ans: ans,
    sin, cos, tan, sec: (x) => 1 / cos(x), csc: (x) => 1 / sin(x), cot: (x) => cos(x) / sin(x),
    asin: inv('asin'), acos: inv('acos'), atan: inv('atan'), sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
    sqrt: (x) => (x < 0 ? NaN : Math.sqrt(x)), cbrt: Math.cbrt, abs: Math.abs, exp: Math.exp,
    root: (x, n) => (Number.isInteger(n) && n % 2 === 1 && x < 0 ? -Math.pow(-x, 1 / n) : x < 0 ? NaN : Math.pow(x, 1 / n)),
    ln: (x) => (x <= 0 ? NaN : Math.log(x)), log: (x) => (x <= 0 ? NaN : Math.log10(x)),
    floor: Math.floor, ceil: Math.ceil, round: Math.round, sign: Math.sign, min: Math.min, max: Math.max,
    gcd: (a, b) => (Number.isInteger(a) && Number.isInteger(b) ? gcdN(a, b) : NaN),
    lcm: (a, b) => (Number.isInteger(a) && Number.isInteger(b) && a && b ? Math.abs(a * b) / gcdN(a, b) : NaN),
    nCr: (n, r) => (Number.isInteger(n) && Number.isInteger(r) && r >= 0 && n >= r ? Math.round(factorial(n) / (factorial(r) * factorial(n - r))) : NaN),
    nPr: (n, r) => (Number.isInteger(n) && Number.isInteger(r) && r >= 0 && n >= r ? Math.round(factorial(n) / factorial(n - r)) : NaN),
    deg: (x) => (deg ? x : x * RAD),
  };
  for (const [k, v] of Object.entries(vars)) s[k] = v;
  return s;
}

// Real-valued evaluation: anything complex, infinite or undefined becomes NaN.
export function evaluate(node, vars = {}, { angle = 'rad', ans } = {}) {
  const missing = variablesOf(node).filter((v) => !(v in vars));
  if (missing.length) fail(`${missing.join(', ')} ${missing.length === 1 ? 'has' : 'have'} no value.`);
  return evalCompiled(compileNode(node), vars, angle, ans);
}
function compileNode(node) {
  // Factorials outside 0…170 and powers that would be complex are NaN, never a complex number.
  const c = node.transform((n) => (n.type === 'OperatorNode' && n.fn === 'factorial' ? new FunctionNode(new SymbolNode('fact'), n.args) : n)).compile();
  return c;
}
function evalCompiled(compiled, vars, angle, ans) {
  const scope = scopeFor(angle, vars, ans);
  scope.fact = factorial;
  let v;
  try { v = compiled.evaluate(scope); } catch { return NaN; }
  if (typeof v !== 'number') return NaN;
  return Number.isFinite(v) ? v : NaN;
}

// ---------- exact values ----------
const bigFact = (n) => { let r = 1n; for (let i = 2n; i <= n; i++) r *= i; return r; };
const fracOfNumber = (v) => {
  if (!Number.isFinite(v)) return null;
  if (Number.isInteger(v) && !Number.isSafeInteger(v)) return null;
  const s = String(v);
  return /e/i.test(s) ? null : F(s);
};
const isInt = (f) => f.d === 1n;
// The exact value of an expression made only of rational arithmetic, or null.
export function exactValue(node, vars = {}) {
  const go = (n) => {
    switch (n.type) {
      case 'ConstantNode': return fracOfNumber(n.value);
      case 'ParenthesisNode': return go(n.content);
      case 'SymbolNode': return vars[n.name] && typeof vars[n.name] === 'object' ? vars[n.name] : null;
      case 'OperatorNode': {
        const a = n.args.map(go);
        if (a.some((x) => x === null)) return null;
        switch (n.fn) {
          case 'add': return a[0].add(a[1]);
          case 'subtract': return a[0].sub(a[1]);
          case 'multiply': return a[0].mul(a[1]);
          case 'divide': if (a[1].n === 0n) fail('Division by zero.'); return a[0].div(a[1]);
          case 'unaryMinus': return a[0].neg();
          case 'unaryPlus': return a[0];
          case 'pow': {
            if (!isInt(a[1]) || a[1].abs().compare(64) > 0) return null;
            if (a[0].n === 0n && a[1].s < 0n) fail('Division by zero.');
            if (`${a[0].n}${a[0].d}`.length * Number(a[1].n) > 4000) return null; // too long to be useful
            return a[0].pow(a[1]);
          }
          case 'factorial': return isInt(a[0]) && a[0].s >= 0n && a[0].n <= 60n ? F(bigFact(a[0].n), 1n) : null;
          case 'mod': return isInt(a[0]) && isInt(a[1]) && a[1].n !== 0n ? a[0].mod(a[1]) : null;
          default: return null;
        }
      }
      case 'FunctionNode': {
        const a = n.args.map(go);
        if (a.some((x) => x === null)) return null;
        const name = n.fn.name;
        if (name === 'abs') return a[0].abs();
        if (name === 'sqrt' || name === 'cbrt') {
          if (a[0].s < 0n && name === 'sqrt') return null;
          const r = a[0].pow(F(1, name === 'sqrt' ? 2 : 3));
          return r || null;
        }
        if ((name === 'nCr' || name === 'nPr') && a.every(isInt) && a[1].s >= 0n && a[0].compare(a[1]) >= 0 && a[0].n <= 200n) {
          const nn = a[0].n * a[0].s, r = a[1].n;
          return F(name === 'nCr' ? bigFact(nn) / (bigFact(r) * bigFact(nn - r)) : bigFact(nn) / bigFact(nn - r), 1n);
        }
        if ((name === 'gcd' || name === 'lcm') && a.every(isInt)) {
          let x = a[0].n, y = a[1].n;
          const p = x * y;
          while (y) [x, y] = [y, x % y];
          return name === 'gcd' ? F(x, 1n) : x ? F(p / x, 1n) : F(0);
        }
        if (['floor', 'ceil', 'round'].includes(name)) return F(a[0][name]().valueOf());
        if (name === 'min' || name === 'max') return a.reduce((x, y) => ((name === 'min' ? x.compare(y) <= 0 : x.compare(y) >= 0) ? x : y));
        return null;
      }
      default: return null;
    }
  };
  try { return go(node); } catch (e) { if (e instanceof MathError) throw e; return null; }
}

// ---------- formatting ----------
export function formatNumber(v, digits = 10) {
  if (!Number.isFinite(v)) return 'undefined';
  if (v === 0) return '0';
  const a = Math.abs(v);
  if (a >= 1e10 || a < 1e-6) {
    const [mant, exp] = v.toExponential(digits - 1).split('e');
    return `${trim(mant)} × 10^${Number(exp)}`;
  }
  return trim(Number(v.toPrecision(digits)).toString());
}
const trim = (s) => (s.includes('.') && !s.includes('e') ? s.replace(/0+$/, '').replace(/\.$/, '') : s);
const numTex = (v) => formatNumber(v).replace(/ × 10\^(-?\d+)/, ' \\times 10^{$1}');
export const fracText = (f) => (isInt(f) ? `${f.s < 0n ? '-' : ''}${f.n}` : `${f.s < 0n ? '-' : ''}${f.n}/${f.d}`);
export const fracTex = (f) => (isInt(f) ? `${f.s < 0n ? '-' : ''}${f.n}` : `${f.s < 0n ? '-' : ''}\\frac{${f.n}}{${f.d}}`);
// Is a rounded decimal the value itself (apart from floating-point noise)?
const sameAsShown = (v) => { const shown = Number(Number(v.toPrecision(10))); return Math.abs(shown - v) <= 1e-13 * Math.max(1, Math.abs(v)); };

// ---------- TeX ----------
const TEX_FN = {
  ln: (a) => `\\ln\\left(${a[0]}\\right)`, log: (a) => `\\log\\left(${a[0]}\\right)`, cbrt: (a) => `\\sqrt[3]{${a[0]}}`,
  root: (a) => `\\sqrt[${a[1]}]{${a[0]}}`, abs: (a) => `\\left|${a[0]}\\right|`, nCr: (a) => `\\binom{${a[0]}}{${a[1]}}`,
  nPr: (a) => `{}^{${a[0]}}P_{${a[1]}}`, deg: (a) => `${a[0]}^{\\circ}`, sec: (a) => `\\sec\\left(${a[0]}\\right)`,
  csc: (a) => `\\csc\\left(${a[0]}\\right)`, cot: (a) => `\\cot\\left(${a[0]}\\right)`, floor: (a) => `\\lfloor ${a[0]}\\rfloor`,
  ceil: (a) => `\\lceil ${a[0]}\\rceil`, gcd: (a) => `\\gcd\\left(${a.join(',')}\\right)`, lcm: (a) => `\\operatorname{lcm}\\left(${a.join(',')}\\right)`,
};
const TEX_REL = { '=': '=', '<': '<', '>': '>', '<=': '\\le', '>=': '\\ge', '!=': '\\ne' };
const GREEK_NAMES = new Set(['pi', ...Object.values(GREEK_CHARS)]);
export function nodeTex(node) {
  const handler = (n, options) => {
    if (n.type === 'FunctionNode' && TEX_FN[n.fn.name]) return TEX_FN[n.fn.name](n.args.map((a) => a.toTex(options)));
    if (n.type === 'SymbolNode') {
      if (n.name === 'Ans') return '\\text{Ans}';
      if (GREEK_NAMES.has(n.name)) return `\\${n.name} `;
      return n.name.length === 1 ? n.name : undefined;
    }
    // A fraction bar and a raised power group by themselves; their brackets are not drawn.
    const bare = (a) => (a.type === 'ParenthesisNode' ? a.content : a).toTex(options);
    if (n.type === 'OperatorNode' && n.fn === 'divide') return `\\frac{${bare(n.args[0])}}{${bare(n.args[1])}}`;
    if (n.type === 'OperatorNode' && n.fn === 'pow') return `{${n.args[0].toTex(options)}}^{${bare(n.args[1])}}`;
    return undefined;
  };
  return node.toTex({ parenthesis: 'keep', implicit: 'hide', handler }).replace(/~/g, '').replace(/\{\s+/g, '{').replace(/^\s+/, '');
}
export function nodeText(node) {
  return node.toString({ parenthesis: 'keep', implicit: 'hide' }).replace(/ ([/^]) /g, '$1').replace(/(\d) (?=[A-Za-z(])/g, '$1').replace(/\) \(/g, ')(').replace(/deg\(([^()]+)\)/g, '$1°');
}

// TeX for anything people type: an expression, an equation or relation chain, or several lines.
export function toTex(text) {
  const lines = String(text ?? '').split(/\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return '';
  const one = (line) => {
    const { parts, rels } = splitRelations(normalise(line));
    return parts.map((p, i) => (p ? nodeTex(parseExpression(p, { ans: 0 })) : '') + (rels[i] ? ` ${TEX_REL[rels[i]]} ` : '')).join('');
  };
  const tex = lines.map(one);
  return tex.length === 1 ? tex[0] : `\\begin{gathered}${tex.join('\\\\')}\\end{gathered}`;
}

// ---------- calculator ----------
export function calculate(text, { angle = 'rad', ans } = {}) {
  const s = normalise(text);
  const { parts, rels } = splitRelations(s);
  if (rels.length) fail('That is an equation. Use Solve or Verify for equations.');
  const node = parseExpression(parts[0], { ans });
  const vars = variablesOf(node);
  if (vars.length) fail(`${vars.join(', ')} ${vars.length === 1 ? 'has' : 'have'} no value. Use Solve to find ${vars.length === 1 ? 'it' : 'them'}.`);
  const usesAns = s.includes('Ans');
  const exact = usesAns ? null : exactValue(node);
  const value = exact ? exact.valueOf() : evaluate(node, {}, { angle, ans });
  if (!Number.isFinite(value)) fail(undefinedReason(node, angle));
  const tex = nodeTex(node);
  if (exact) {
    const dec = formatNumber(value);
    const decimals = /\d\.\d/.test(s);
    let shown, shownTex;
    if (isInt(exact)) { shown = fracText(exact); shownTex = fracTex(exact); } else if (isTerminating(exact) && sameAsShown(value)) {
      shown = decimals ? dec : `${fracText(exact)} = ${dec}`;
      shownTex = decimals ? dec : `${fracTex(exact)} = ${dec}`;
    } else { shown = `${fracText(exact)} ≈ ${dec}`; shownTex = `${fracTex(exact)} \\approx ${numTex(value)}`; }
    return { ok: true, value, exact: fracText(exact), approx: false, display: shown, text: `${nodeText(node)} = ${shown}`, tex: `${tex} = ${shownTex}` };
  }
  const approx = !sameAsShown(value);
  const shown = formatNumber(value);
  return { ok: true, value, exact: null, approx, display: shown, text: `${nodeText(node)} ${approx ? '≈' : '='} ${shown}`, tex: `${tex} ${approx ? '\\approx' : '='} ${numTex(value)}` };
}
const isTerminating = (f) => { let d = f.d; for (const p of [2n, 5n]) while (d % p === 0n) d /= p; return d === 1n; };
function undefinedReason(node, angle) {
  let why = 'The answer is not a real number, or is undefined.';
  let big = false;
  node.traverse((n) => {
    if (n.type === 'OperatorNode' && (n.fn === 'pow' || n.fn === 'factorial')) big = true;
    if (n.type === 'OperatorNode' && n.fn === 'divide') why = 'The answer is undefined (division by zero, or a value outside a function’s domain).';
    if (n.type === 'FunctionNode' && n.fn.name === 'tan' && angle === 'deg') why = 'The answer is undefined (tan of 90° plus a multiple of 180° has no value).';
    if (n.type === 'FunctionNode' && n.fn.name === 'sqrt') why = 'The answer is not a real number (square root of a negative number?).';
  });
  if (big && why.startsWith('The answer is not a real number, or')) why = 'The answer is too large to work out here, or is not a real number.';
  return why;
}

// ---------- polynomials ----------
// A polynomial is a Map from a monomial key ("x^2*y") to { c: Fraction, e: {x:2, y:1} }.
const monoKey = (e) => Object.keys(e).filter((k) => e[k]).sort().map((k) => (e[k] === 1 ? k : `${k}^${e[k]}`)).join('*');
const P = {
  c: (f) => (f.n === 0n ? new Map() : new Map([['', { c: f, e: {} }]])),
  v: (x) => new Map([[x, { c: F(1), e: { [x]: 1 } }]]),
  add(a, b, sign = 1) {
    const r = new Map([...a].map(([k, t]) => [k, { ...t }]));
    for (const [k, t] of b) {
      const c = sign > 0 ? t.c : t.c.neg();
      const cur = r.get(k);
      if (cur) { const s = cur.c.add(c); if (s.n === 0n) r.delete(k); else r.set(k, { c: s, e: cur.e }); } else r.set(k, { c, e: t.e });
    }
    return r;
  },
  mul(a, b) {
    const r = new Map();
    if (P.deg(a) + P.deg(b) > 64) fail('The powers in that expression are too high.');
    for (const s of a.values()) for (const t of b.values()) {
      const e = { ...s.e };
      for (const [k, n] of Object.entries(t.e)) e[k] = (e[k] || 0) + n;
      const key = monoKey(e), c = s.c.mul(t.c), cur = r.get(key);
      const sum = cur ? cur.c.add(c) : c;
      if (sum.n === 0n) r.delete(key); else r.set(key, { c: sum, e });
      if (r.size > 2000) fail('That expands to too many terms.');
    }
    return r;
  },
  pow(a, n) { let r = P.c(F(1)); for (let i = 0; i < n; i++) r = P.mul(r, a); return r; },
  isConst: (a) => a.size === 0 || (a.size === 1 && a.has('')),
  constOf: (a) => a.get('')?.c || F(0),
  deg(a, x) { let d = 0; for (const [, t] of a) d = Math.max(d, x ? t.e[x] || 0 : Object.values(t.e).reduce((s, n) => s + n, 0)); return d; },
  vars(a) { const s = new Set(); for (const [, t] of a) for (const k of Object.keys(t.e)) s.add(k); return [...s].sort(); },
  // Coefficients of x^0..x^n, each a polynomial in the other variables.
  coeffs(a, x) {
    const out = Array.from({ length: P.deg(a, x) + 1 }, () => new Map());
    for (const [, t] of a) {
      const k = t.e[x] || 0;
      const e = { ...t.e }; delete e[x];
      out[k] = P.add(out[k], new Map([[monoKey(e), { c: t.c, e }]]));
    }
    return out;
  },
};
// The polynomial an expression is, or null if it is not one.
export function toPoly(node) {
  const go = (n) => {
    switch (n.type) {
      case 'ConstantNode': { const f = fracOfNumber(n.value); return f && P.c(f); }
      case 'ParenthesisNode': return go(n.content);
      case 'SymbolNode': return CONSTANTS.has(n.name) || n.name === 'Ans' ? null : P.v(n.name);
      case 'OperatorNode': {
        if (n.fn === 'pow') {
          const b = go(n.args[0]);
          const e = exactValue(n.args[1]);
          if (!b || !e || !isInt(e) || e.s < 0n || e.n > 12n) {
            const v = b && e && P.isConst(b) ? exactValue(n) : null;
            return v && P.c(v);
          }
          return P.pow(b, Number(e.n));
        }
        const a = n.args.map(go);
        if (a.some((x) => !x)) return null;
        if (n.fn === 'add') return P.add(a[0], a[1]);
        if (n.fn === 'subtract') return P.add(a[0], a[1], -1);
        if (n.fn === 'multiply') return P.mul(a[0], a[1]);
        if (n.fn === 'unaryMinus') return P.add(new Map(), a[0], -1);
        if (n.fn === 'unaryPlus') return a[0];
        if (n.fn === 'divide') {
          if (!P.isConst(a[1])) return null;
          const d = P.constOf(a[1]);
          if (d.n === 0n) fail('Division by zero.');
          return P.mul(a[0], P.c(F(1).div(d)));
        }
        if (n.fn === 'factorial' || n.fn === 'mod') { const v = exactValue(n); return v && P.c(v); }
        return null;
      }
      case 'FunctionNode': { const v = exactValue(n); return v && P.c(v); }
      default: return null;
    }
  };
  return go(node);
}
// The same for a fraction of polynomials: { num, den }.
export function toRational(node) {
  const one = P.c(F(1));
  const go = (n) => {
    const p = toPoly(n);
    if (p) return { num: p, den: one };
    if (n.type === 'ParenthesisNode') return go(n.content);
    if (n.type !== 'OperatorNode') return null;
    const a = go(n.args[0]);
    if (!a) return null;
    if (n.fn === 'unaryMinus') return { num: P.add(new Map(), a.num, -1), den: a.den };
    if (n.fn === 'unaryPlus') return a;
    if (n.fn === 'pow') {
      const e = exactValue(n.args[1]);
      if (!e || !isInt(e) || e.n > 12n) return null;
      const k = Number(e.n);
      const up = P.pow(a.num, k), down = P.pow(a.den, k);
      return e.s < 0n ? (up.size ? { num: down, den: up } : null) : { num: up, den: down };
    }
    const b = go(n.args[1]);
    if (!b) return null;
    if (n.fn === 'add' || n.fn === 'subtract') {
      const same = P.add(a.den, b.den, -1).size === 0;
      return same ? { num: P.add(a.num, b.num, n.fn === 'add' ? 1 : -1), den: a.den }
        : { num: P.add(P.mul(a.num, b.den), P.mul(b.num, a.den), n.fn === 'add' ? 1 : -1), den: P.mul(a.den, b.den) };
    }
    if (n.fn === 'multiply') return { num: P.mul(a.num, b.num), den: P.mul(a.den, b.den) };
    if (n.fn === 'divide') { if (!b.num.size) fail('Division by zero.'); return { num: P.mul(a.num, b.den), den: P.mul(a.den, b.num) }; }
    return null;
  };
  return go(node);
}
const sup = (n) => (n === 1 ? '' : `^${n}`);
const texSup = (n) => (n === 1 ? '' : `^{${n}}`);
function polyStrings(a, order = null) {
  const terms = [...a.values()].sort((s, t) => {
    const ds = Object.values(s.e).reduce((x, y) => x + y, 0), dt = Object.values(t.e).reduce((x, y) => x + y, 0);
    if (order) { const d = (t.e[order] || 0) - (s.e[order] || 0); if (d) return d; }
    return dt - ds || Number(s.c.s < 0n) - Number(t.c.s < 0n) || monoKey(s.e).localeCompare(monoKey(t.e));
  });
  if (!terms.length) return { text: '0', tex: '0' };
  let text = '', tex = '';
  terms.forEach((t, i) => {
    const neg = t.c.s < 0n;
    const c = t.c.abs();
    const vars = Object.keys(t.e).sort();
    const one = c.n === 1n && c.d === 1n && vars.length;
    const cText = one ? '' : fracText(c);
    const cTex = one ? '' : fracTex(c);
    const vText = vars.map((k) => `${k}${sup(t.e[k])}`).join(vars.some((k) => k.length > 1) ? '*' : '');
    const vTex = vars.map((k) => `${GREEK.includes(k) ? `\\${k}` : k}${texSup(t.e[k])}`).join('');
    const join = (x, y) => (x && y && !isInt(c) ? `(${x})${y}` : x + y);
    text += `${i ? (neg ? ' - ' : ' + ') : neg ? '-' : ''}${join(cText, vText)}`;
    tex += `${i ? (neg ? ' - ' : ' + ') : neg ? '-' : ''}${cTex}${vTex}`;
  });
  return { text, tex };
}

// ---------- integers and surds ----------
const babs = (x) => (x < 0n ? -x : x);
const bgcd = (a, b) => { a = babs(a); b = babs(b); while (b) [a, b] = [b, a % b]; return a; };
const blcm = (a, b) => (a && b ? babs(a * b) / bgcd(a, b) : 0n);
// Integer coefficients with no common factor and a positive leading one.
function integerCoeffs(fs) {
  const L = fs.reduce((l, f) => blcm(l, f.d), 1n);
  let ints = fs.map((f) => (f.s < 0n ? -1n : 1n) * f.n * (L / f.d));
  const g = ints.reduce((x, y) => bgcd(x, y), 0n) || 1n;
  ints = ints.map((x) => x / g);
  if (ints[ints.length - 1] < 0n) ints = ints.map((x) => -x);
  return ints;
}
function squareFactor(n) { // n = k² · r
  let k = 1n, r = n;
  for (let p = 2n; p * p <= r && p < 100000n; p++) while (r % (p * p) === 0n) { r /= p * p; k *= p; }
  return { k, r };
}
const isqrt = (n) => { if (n < 2n) return n; let x = BigInt(Math.floor(Math.sqrt(Number(n)))); while (x * x > n) x--; while ((x + 1n) * (x + 1n) <= n) x++; return x; };
function divisors(n) {
  n = babs(n);
  if (n === 0n || n > 10n ** 12n) return null;
  const out = [];
  for (let i = 1n; i * i <= n; i++) if (n % i === 0n) { out.push(i); if (i * i !== n) out.push(n / i); }
  return out;
}
// Exact roots with fractions: Horner evaluation and synthetic division.
const horner = (cs, x) => cs.reduceRight((acc, c) => acc.mul(x).add(c), F(0));
// Is the polynomial exactly zero at p + q√r?
function surdZero(cs, { p, q, r }) {
  let a = F(0), b = F(0);
  for (let i = cs.length - 1; i >= 0; i--) [a, b] = [a.mul(p).add(b.mul(q).mul(r)).add(cs[i]), a.mul(q).add(b.mul(p))];
  return a.n === 0n && b.n === 0n;
}
function deflate(cs, r) { // cs low→high
  const n = cs.length - 1;
  const q = new Array(n);
  let carry = F(0);
  for (let i = n; i >= 1; i--) { carry = carry.mul(r).add(cs[i]); q[i - 1] = carry; }
  return q;
}

// Real roots of a polynomial with float coefficients (Durand–Kerner, then Newton).
function numericRoots(cs) {
  const c = cs.map(Number);
  const n = c.length - 1;
  const lead = c[n];
  const a = c.map((x) => x / lead);
  let z = Array.from({ length: n }, (_, k) => [Math.cos((2 * Math.PI * k) / n + 0.4) * 0.9 + 0.1, Math.sin((2 * Math.PI * k) / n + 0.4) * 0.9]);
  const mul = ([a1, b1], [a2, b2]) => [a1 * a2 - b1 * b2, a1 * b2 + b1 * a2];
  const div = ([a1, b1], [a2, b2]) => { const d = a2 * a2 + b2 * b2 || 1e-300; return [(a1 * a2 + b1 * b2) / d, (b1 * a2 - a1 * b2) / d]; };
  const pval = (x) => { let r = [1, 0]; for (let i = n - 1; i >= 0; i--) { r = mul(r, x); r[0] += a[i]; } return r; };
  const R = 1 + Math.max(...a.slice(0, n).map(Math.abs));
  z = z.map(([x, y]) => [x * R, y * R]);
  for (let it = 0; it < 500; it++) {
    let moved = 0;
    z = z.map((zi, i) => {
      let den = [1, 0];
      z.forEach((zj, j) => { if (i !== j) den = mul(den, [zi[0] - zj[0], zi[1] - zj[1]]); });
      const d = div(pval(zi), den);
      moved = Math.max(moved, Math.hypot(...d));
      return [zi[0] - d[0], zi[1] - d[1]];
    });
    if (moved < 1e-14 * R) break;
  }
  const f = (x) => a.reduceRight((acc, k) => acc * x + k, 0);
  const df = (x) => a.slice(1).map((k, i) => k * (i + 1)).reduceRight((acc, k) => acc * x + k, 0);
  const real = z.filter(([x, y]) => Math.abs(y) < 1e-7 * Math.max(1, Math.abs(x))).map(([x]) => {
    for (let i = 0; i < 30; i++) { const d = df(x); if (!d) break; const s = f(x) / d; x -= s; if (Math.abs(s) < 1e-15 * Math.max(1, Math.abs(x))) break; }
    return x;
  }).sort((p, q) => p - q);
  return real.filter((x, i) => i === 0 || Math.abs(x - real[i - 1]) > 1e-9 * Math.max(1, Math.abs(x)));
}

// ---------- checking an answer ----------
const TOL = 1e-9;
const close = (a, b) => Math.abs(a - b) <= TOL * Math.max(1, Math.abs(a), Math.abs(b));
// Puts values into both sides of an equation and says how that was checked.
function check(eq, assign, angle) {
  const exactVars = {};
  let allExact = true;
  for (const [k, v] of Object.entries(assign)) { if (v && typeof v === 'object' && 'n' in v) exactVars[k] = v; else allExact = false; }
  if (allExact) {
    let l = null, r = null;
    try { l = exactValue(eq.lhs, exactVars); r = exactValue(eq.rhs, exactVars); } catch { l = r = null; }
    if (l && r) return { ok: l.equals(r), method: 'exact', left: fracText(l), right: fracText(r) };
  }
  const nums = Object.fromEntries(Object.entries(assign).map(([k, v]) => [k, typeof v === 'number' ? v : v.valueOf()]));
  const l = evaluate(eq.lhs, nums, { angle }), r = evaluate(eq.rhs, nums, { angle });
  if (!Number.isFinite(l) || !Number.isFinite(r)) return { ok: false, method: 'numeric', undefined: true, left: formatNumber(l), right: formatNumber(r) };
  return { ok: close(l, r), method: 'numeric', left: formatNumber(l), right: formatNumber(r), residual: Math.abs(l - r) };
}

function parseEquation(text, opts = {}) {
  const { parts, rels } = splitRelations(normalise(text));
  if (rels.length > 1) fail('Write one equation at a time, or one per line.');
  if (rels.length && rels[0] !== '=') fail('Solve works on equations; inequalities are not solved yet.');
  if (parts.some((p) => !p)) fail('Something is missing on one side of the equation.');
  const lhs = parseExpression(parts[0], opts);
  const rhs = rels.length ? parseExpression(parts[1], opts) : new ConstantNode(0);
  return { lhs, rhs, text: `${nodeText(lhs)} = ${nodeText(rhs)}`, tex: `${nodeTex(lhs)} = ${nodeTex(rhs)}`, implied: !rels.length };
}

// ---------- solving ----------
const brackets = (t) => (/^[A-Za-z0-9^]+$/.test(t) && !/^\d+[A-Za-z]/.test(t) ? t : `(${t})`);
const texVar = (v) => (GREEK.includes(v) ? `\\${v}` : v);
export function solve(text, { angle = 'rad', variable, range } = {}) {
  const list = splitList(text).filter((s) => s.trim());
  if (!list.length) fail('Type an equation to solve.');
  if (list.length > 1) return solveSystem(list, { angle });
  const eq = parseEquation(list[0]);
  const vars = [...new Set([...variablesOf(eq.lhs), ...variablesOf(eq.rhs)])];
  if (!vars.length) fail('There is no unknown to solve for. Use Verify to check a statement.');
  const x = variable && vars.includes(variable) ? variable : vars.includes('x') ? 'x' : vars[0];
  const out = { ok: true, kind: 'equation', variable: x, equation: eq.text, equationTex: eq.tex, solutions: [], steps: [], notes: [] };
  if (eq.implied) out.notes.push(`There was no “=”, so this solves ${nodeText(eq.lhs)} = 0.`);
  const L = toRational(eq.lhs), R = toRational(eq.rhs);
  const poly = L && R ? P.add(P.mul(L.num, R.den), P.mul(R.num, L.den), -1) : null;
  if (poly) {
    // Letters underneath: multiply through, then drop any answer that makes a bottom line zero.
    const dens = [L.den, R.den].filter((d) => !P.isConst(d));
    if (dens.length) out.steps.push({ text: `Multiply both sides by ${dens.map((d) => `(${polyStrings(d, x).text})`).join('')}.`, tex: `\\times ${dens.map((d) => `\\left(${polyStrings(d, x).tex}\\right)`).join('')}` });
    if (vars.length > 1) return solveLiteral(out, eq, poly, x, vars, dens);
    return solvePolynomial(out, eq, poly, x, angle, dens);
  }
  if (vars.length > 1) fail(`Only equations in one unknown can be solved this way. This one has ${vars.join(', ')}.`);
  return solveNumeric(out, eq, x, angle, range);
}

function finish(out, eq, angle) {
  for (const s of out.solutions) {
    s.check = check(eq, { [out.variable]: s.exactValue ?? s.value }, angle);
    // A root like (1+√5)/2 is put into the polynomial with exact arithmetic in p + q√r.
    if (s.surdCheck !== undefined) { s.check = { ...s.check, ok: s.check.ok && s.surdCheck, method: 'exact' }; delete s.surdCheck; }
  }
  out.verified = out.solutions.length > 0 && out.solutions.every((s) => s.check.ok);
  out.text = out.solutions.length ? out.solutions.map((s) => s.text).join(' or ') : out.status === 'all' ? `Every value of ${out.variable} works.` : out.status === 'no-real' ? 'No real solutions.' : 'No solutions.';
  out.tex = out.solutions.length ? out.solutions.map((s) => s.tex).join(' \\quad\\text{or}\\quad ') : `\\text{${out.text}}`;
  return out;
}

function solvePolynomial(out, eq, poly, x, angle, dens = []) {
  const deg = P.deg(poly, x);
  const cs = P.coeffs(poly, x).map(P.constOf);
  const std = polyStrings(poly, x);
  out.steps.push({ text: `Bring every term to one side: ${std.text} = 0`, tex: `${std.tex} = 0` });
  if (deg === 0) {
    out.status = cs[0].n === 0n ? 'all' : 'none';
    out.steps.push({ text: out.status === 'all' ? 'Both sides are always equal.' : 'The two sides can never be equal.', tex: out.status === 'all' ? '0 = 0' : `${fracTex(cs[0])} \\ne 0` });
    return finish(out, eq, angle);
  }
  if (deg > 8) fail('Polynomials above degree 8 are not solved here.');
  const roots = []; // { exact: Fraction } | { surd: {...} } | { value }
  let rest = cs.slice();
  // Roots at zero, then rational roots (p/q tests), each divided out exactly.
  while (rest.length > 1 && rest[0].n === 0n) { roots.push({ exact: F(0) }); rest = rest.slice(1); }
  if (roots.length && rest.length > 1) out.steps.push({ text: `Take out ${x}${roots.length > 1 ? `^${roots.length}` : ''}: ${x} = 0 is a solution.`, tex: `${texVar(x)} = 0` });
  if (rest.length - 1 >= 3) {
    const ints = integerCoeffs(rest);
    const ps = divisors(ints[0]), qs = divisors(ints[ints.length - 1]);
    if (ps && qs && ps.length * qs.length <= 20000) {
      const cands = [];
      for (const p of ps) for (const q of qs) for (const s of [1n, -1n]) cands.push(F(s * p, q));
      for (const r of cands) {
        while (rest.length - 1 >= 3 && horner(rest, r).n === 0n) {
          roots.push({ exact: r });
          rest = deflate(rest, r);
          out.steps.push({ text: `${x} = ${fracText(r)} makes it zero, so divide by (${x} ${r.s < 0n ? '+' : '-'} ${fracText(r.abs())}).`, tex: `${texVar(x)} = ${fracTex(r)}` });
        }
      }
    }
  }
  const d = rest.length - 1;
  if (d === 1) {
    const r = rest[0].neg().div(rest[1]);
    if (deg === 1) out.steps.push({ text: `${x} = ${fracText(rest[0].neg())} ÷ ${fracText(rest[1])}`, tex: `${texVar(x)} = \\frac{${fracTex(rest[0].neg())}}{${fracTex(rest[1])}}` });
    roots.push({ exact: r });
  } else if (d === 2) {
    const [C, B, A] = integerCoeffs(rest);
    const D = B * B - 4n * A * C;
    out.steps.push({ text: `a = ${A}, b = ${B}, c = ${C}`, tex: `a = ${A},\\; b = ${B},\\; c = ${C}` });
    out.steps.push({ text: `Discriminant D = b² - 4ac = ${D}`, tex: `D = b^2 - 4ac = ${D}` });
    if (D < 0n) {
      out.status = roots.length ? 'solved' : 'no-real';
      out.notes.push(`D is less than 0, so ${roots.length ? 'the rest has' : 'there are'} no real solutions.`);
    } else if (D === 0n) {
      roots.push({ exact: F(-B, 2n * A), double: true });
      out.steps.push({ text: `D = 0, so there is one repeated solution: ${x} = -b / 2a`, tex: `${texVar(x)} = \\frac{-b}{2a}` });
    } else {
      const { k, r } = squareFactor(D);
      out.steps.push({ text: `${x} = (-b ± √D) / 2a`, tex: `${texVar(x)} = \\frac{-b \\pm \\sqrt{D}}{2a}` });
      if (r === 1n) { roots.push({ exact: F(-B + k, 2n * A) }); roots.push({ exact: F(-B - k, 2n * A) }); } else {
        const g = bgcd(bgcd(B, k), 2n * A);
        const den = (2n * A) / g, b0 = -B / g, kk = k / g;
        for (const sgn of [1, -1]) {
          const value = (Number(-B) + sgn * Number(k) * Math.sqrt(Number(r))) / Number(2n * A);
          const surd = `${kk === 1n ? '' : kk}\\sqrt{${r}}`, surdT = `${kk === 1n ? '' : kk}√${r}`;
          const numTexS = b0 === 0n ? `${sgn < 0 ? '-' : ''}${surd}` : `${b0} ${sgn < 0 ? '-' : '+'} ${surd}`;
          const numTextS = b0 === 0n ? `${sgn < 0 ? '-' : ''}${surdT}` : `${b0} ${sgn < 0 ? '-' : '+'} ${surdT}`;
          roots.push({ value, surd: { p: F(-B, 2n * A), q: F(k * BigInt(sgn), 2n * A), r: F(r, 1n) }, surdTex: den === 1n ? numTexS : `\\frac{${numTexS}}{${den}}`, surdText: den === 1n ? numTextS : `(${numTextS})/${den}` });
        }
      }
    }
  } else if (d >= 3) {
    out.steps.push({ text: `No more rational roots; the rest (degree ${d}) is solved numerically.`, tex: `\\text{degree ${d}: numerical}` });
    for (const v of numericRoots(rest)) roots.push({ value: v, approx: true });
  }
  const seen = [];
  for (const r of roots) {
    const value = r.exact ? r.exact.valueOf() : r.value;
    if (seen.some((v) => Math.abs(v - value) <= 1e-12 * Math.max(1, Math.abs(v)))) continue;
    seen.push(value);
    const zeroBelow = dens.some((d) => { const c = P.coeffs(d, x).map(P.constOf); return r.exact ? horner(c, r.exact).n === 0n : r.surd ? surdZero(c, r.surd) : Math.abs(c.reduceRight((t, k) => t * value + k.valueOf(), 0)) < 1e-9; });
    if (zeroBelow) { out.notes.push(`${x} = ${r.exact ? fracText(r.exact) : r.surdText || formatNumber(value)} is left out: it makes a denominator zero.`); continue; }
    if (r.exact) out.solutions.push({ value, exactValue: r.exact, text: `${x} = ${fracText(r.exact)}`, tex: `${texVar(x)} = ${fracTex(r.exact)}`, approx: false, decimal: isInt(r.exact) ? null : formatNumber(value) });
    else if (r.surdTex) out.solutions.push({ value, surdCheck: surdZero(cs, r.surd), text: `${x} = ${r.surdText}`, tex: `${texVar(x)} = ${r.surdTex}`, approx: false, decimal: formatNumber(value) });
    else out.solutions.push({ value, text: `${x} ≈ ${formatNumber(value)}`, tex: `${texVar(x)} \\approx ${numTex(value)}`, approx: true });
  }
  out.solutions.sort((a, b) => a.value - b.value);
  out.status ||= out.solutions.length ? 'solved' : 'no-real';
  out.method = out.solutions.some((s) => s.approx) ? 'numeric' : 'exact';
  return finish(out, eq, angle);
}

// An equation in several letters, solved for one that appears to the first power: v = u + at, for a.
function solveLiteral(out, eq, poly, x, vars, dens = []) {
  const cs = P.coeffs(poly, x);
  if (cs.length !== 2) fail(`${x} must appear only to the first power to rearrange for it.`);
  let [B, A] = cs;
  // Keep the bottom line positive: (v - u)/t rather than (u - v)/(-t).
  if (/^-/.test(polyStrings(A).text)) { A = P.add(new Map(), A, -1); B = P.add(new Map(), B, -1); }
  if (!P.isConst(A) && /^-/.test(polyStrings(P.add(new Map(), B, -1)).text) && !/^-/.test(polyStrings(P.add(new Map(), A, -1)).text)) { A = P.add(new Map(), A, -1); B = P.add(new Map(), B, -1); }
  const num = polyStrings(P.add(new Map(), B, -1)), den = polyStrings(A);
  const denConst = P.isConst(A);
  out.kind = 'rearrange';
  out.others = vars.filter((v) => v !== x);
  if (denConst) {
    const r = P.mul(P.add(new Map(), B, -1), P.c(F(1).div(P.constOf(A))));
    const s = polyStrings(r);
    out.solutions.push({ text: `${x} = ${s.text}`, tex: `${texVar(x)} = ${s.tex}`, symbolic: true });
  } else {
    out.solutions.push({ text: `${x} = ${brackets(num.text)}/${brackets(den.text)}`, tex: `${texVar(x)} = \\frac{${num.tex}}{${den.tex}}`, symbolic: true });
    out.notes.push(`This holds when ${den.text} ≠ 0.`);
  }
  for (const d of dens) out.notes.push(`${polyStrings(d).text} must not be 0.`);
  out.steps.push({ text: `Collect the terms with ${x}: ${brackets(den.text)} × ${x} = ${num.text}`, tex: `\\left(${den.tex}\\right)${texVar(x)} = ${num.tex}` });
  // Check: put the rearranged form back into the original at several sets of values, with fractions.
  const form = parseExpression(out.solutions[0].text.slice(x.length + 3));
  let tested = 0, ok = true;
  for (let i = 0; i < 12 && tested < 5; i++) {
    const a = Object.fromEntries(out.others.map((v, j) => [v, F(((i * 5 + j * 7) % 11) + 2, (i % 3) + 1)]));
    try {
      const v = exactValue(form, a);
      const c = v && check(eq, { ...a, [x]: v }, 'rad');
      if (!c || c.undefined) continue;
      tested++;
      ok &&= c.ok;
    } catch { /* a denominator was zero for these values */ }
  }
  if (!ok || !tested) fail('The rearranged formula could not be checked, so it is not shown.');
  out.solutions[0].check = { ok, method: 'exact', note: `Put back into the original with ${tested} sets of values.` };
  out.verified = true;
  out.status = 'solved';
  out.method = 'exact';
  out.text = out.solutions[0].text;
  out.tex = out.solutions[0].tex;
  return out;
}

// Does the unknown sit inside a sine, cosine or tangent?
function usesAngle(node, x) {
  let yes = false;
  node.traverse((n) => { if (n.type === 'FunctionNode' && ['sin', 'cos', 'tan', 'sec', 'csc', 'cot'].includes(n.fn.name) && variablesOf(n).includes(x)) yes = true; });
  return yes;
}

function solveNumeric(out, eq, x, angle, range) {
  const isAngle = angle === 'deg' && [eq.lhs, eq.rhs].some((n) => usesAngle(n, x));
  const [a, b] = Array.isArray(range) && range.length === 2 && range.every(Number.isFinite) && range[0] < range[1] ? range : isAngle ? [-360, 360] : [-20, 20];
  const fl = compileNode(eq.lhs), fr = compileNode(eq.rhs);
  const f = (v) => { const l = evalCompiled(fl, { [x]: v }, angle), r = evalCompiled(fr, { [x]: v }, angle); return l - r; };
  const N = 4000;
  const xs = Array.from({ length: N + 1 }, (_, i) => a + ((b - a) * i) / N);
  const ys = xs.map(f);
  const found = [];
  for (let i = 0; i < N; i++) {
    let lo = xs[i], hi = xs[i + 1], flo = ys[i], fhi = ys[i + 1];
    if (!Number.isFinite(flo) || !Number.isFinite(fhi)) continue;
    if (flo === 0) { found.push(lo); continue; }
    if (flo * fhi > 0) continue;
    for (let k = 0; k < 200 && hi - lo > 1e-15 * Math.max(1, Math.abs(lo)); k++) {
      const mid = (lo + hi) / 2, fm = f(mid);
      if (!Number.isFinite(fm)) break;
      if (flo * fm <= 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; }
    }
    found.push(Math.abs(flo) < Math.abs(fhi) ? lo : hi);
  }
  if (Number.isFinite(ys[N]) && ys[N] === 0) found.push(b);
  const roots = [];
  for (const r of found) {
    // A sign change across a break (like tan at 90°) is not a solution.
    const c = check(eq, { [x]: r }, angle);
    if (!c.ok) continue;
    const snapped = Math.abs(r - Math.round(r)) < 1e-9 ? Math.round(r) : r;
    if (!roots.some((q) => Math.abs(q - snapped) < 1e-7 * Math.max(1, Math.abs(q)))) roots.push(snapped);
    if (roots.length >= 24) break;
  }
  out.method = 'numeric';
  out.range = [a, b];
  out.steps.push({ text: `Searched ${x} from ${formatNumber(a)} to ${formatNumber(b)}${isAngle ? ' degrees' : ''} for places where the two sides are equal.`, tex: `${formatNumber(a)} \\le ${texVar(x)} \\le ${formatNumber(b)}` });
  out.notes.push(`Found by numerical search between ${formatNumber(a)} and ${formatNumber(b)}${isAngle ? '°' : ''}; there may be other solutions outside this range, and a solution where the graph only touches zero can be missed.`);
  for (const v of roots) {
    const whole = Number.isInteger(v);
    out.solutions.push({ value: v, text: `${x} ${whole ? '=' : '≈'} ${formatNumber(v)}${isAngle ? '°' : ''}`, tex: `${texVar(x)} ${whole ? '=' : '\\approx'} ${numTex(v)}${isAngle ? '^{\\circ}' : ''}`, approx: !whole });
  }
  out.status = roots.length ? 'solved' : 'none';
  if (!roots.length) out.notes.push('No solution was found in that range.');
  return finish(out, eq, angle);
}

// Linear equations in several unknowns, solved exactly by elimination.
function solveSystem(list, { angle }) {
  if (list.length > 6) fail('Up to six equations can be solved together.');
  const eqs = list.map((t) => parseEquation(t));
  const polys = eqs.map((e) => { const l = toPoly(e.lhs), r = toPoly(e.rhs); return l && r ? P.add(l, r, -1) : null; });
  if (polys.some((p) => !p || P.deg(p) > 1)) fail('Only linear equations (no powers or products of unknowns) can be solved together.');
  const vars = [...new Set(polys.flatMap(P.vars))].sort((a, b) => a.localeCompare(b));
  if (!vars.length) fail('There is no unknown to solve for.');
  // Rows: a1 x1 + … + an xn = b
  const rows = polys.map((p) => [...vars.map((v) => p.get(v)?.c || F(0)), P.constOf(p).neg()]);
  const n = vars.length;
  const pivots = [];
  let r = 0;
  for (let c = 0; c < n && r < rows.length; c++) {
    const pr = rows.findIndex((row, i) => i >= r && row[c].n !== 0n);
    if (pr < 0) continue;
    [rows[r], rows[pr]] = [rows[pr], rows[r]];
    const pv = rows[r][c];
    rows[r] = rows[r].map((v) => v.div(pv));
    for (let i = 0; i < rows.length; i++) if (i !== r && rows[i][c].n !== 0n) { const k = rows[i][c]; rows[i] = rows[i].map((v, j) => v.sub(k.mul(rows[r][j]))); }
    pivots.push(c);
    r++;
  }
  const out = { ok: true, kind: 'system', variables: vars, equations: eqs.map((e) => e.text), equationTex: eqs.map((e) => e.tex), solutions: [], steps: [], notes: [], method: 'exact' };
  out.steps.push({ text: `${eqs.length} linear equations in ${vars.join(', ')}, solved by elimination with exact fractions.`, tex: `\\text{${eqs.length} equations, ${n} unknowns}` });
  if (rows.some((row) => row.slice(0, n).every((v) => v.n === 0n) && row[n].n !== 0n)) {
    out.status = 'none';
    out.text = 'No solution: the equations contradict each other.';
    if (n === 2 && eqs.length === 2) out.notes.push('The two lines are parallel and never meet (inconsistent).');
    out.tex = '\\text{No solution}';
    out.verified = false;
    return out;
  }
  if (pivots.length < n) {
    out.status = 'many';
    const free = vars.filter((_, i) => !pivots.includes(i));
    for (let i = 0; i < pivots.length; i++) {
      const row = rows[i];
      let expr = P.c(row[n]);
      vars.forEach((v, j) => { if (!pivots.includes(j) && row[j].n !== 0n) expr = P.add(expr, P.mul(P.c(row[j]), P.v(v)), -1); });
      const s = polyStrings(expr);
      out.solutions.push({ text: `${vars[pivots[i]]} = ${s.text}`, tex: `${texVar(vars[pivots[i]])} = ${s.tex}`, symbolic: true });
    }
    out.notes.push(`Infinitely many solutions: ${free.join(', ')} can be any value${n === 2 && eqs.length === 2 ? ' (the two equations describe the same line)' : ''}.`);
    out.text = out.solutions.map((s) => s.text).join(', ');
    out.tex = out.solutions.map((s) => s.tex).join(',\\; ');
    out.verified = false;
    return out;
  }
  const assign = Object.fromEntries(vars.map((v, i) => [v, rows[pivots.indexOf(i)][n]]));
  for (const v of vars) {
    const f = assign[v];
    out.solutions.push({ variable: v, value: f.valueOf(), exactValue: f, text: `${v} = ${fracText(f)}`, tex: `${texVar(v)} = ${fracTex(f)}`, approx: false });
  }
  const checks = eqs.map((e) => check(e, assign, angle));
  out.checks = checks;
  out.verified = checks.every((c) => c.ok);
  for (const s of out.solutions) s.check = { ok: out.verified, method: 'exact' };
  out.status = 'solved';
  if (n === 2 && eqs.length === 2) out.notes.push('The two lines meet at one point (consistent).');
  out.text = out.solutions.map((s) => s.text).join(', ');
  out.tex = out.solutions.map((s) => s.tex).join(',\\; ');
  return out;
}

// ---------- verifying ----------
function sampleCheck(lhs, rhs, vars, angle) {
  const fl = compileNode(lhs), fr = compileNode(rhs);
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  let tested = 0;
  for (let i = 0; i < 400 && tested < 40; i++) {
    const positive = i >= 200;
    const assign = Object.fromEntries(vars.map((v) => [v, Math.round((positive ? rnd() * 5 + 0.05 : rnd() * 10 - 5) * 1000) / 1000]));
    const l = evalCompiled(fl, assign, angle), r = evalCompiled(fr, assign, angle);
    if (!Number.isFinite(l) || !Number.isFinite(r)) continue;
    tested++;
    if (!close(l, r)) return { ok: false, tested, counterexample: { assign, left: formatNumber(l), right: formatNumber(r) } };
  }
  return { ok: tested > 0 ? true : null, tested };
}
const assignText = (a) => Object.entries(a).map(([k, v]) => `${k} = ${typeof v === 'object' ? fracText(v) : formatNumber(v)}`).join(', ');

const valueNode = (v) => (typeof v === 'number' ? new ConstantNode(v)
  : new ParenthesisNode(new OperatorNode('/', 'divide', [new ConstantNode(Number(v.n) * (v.s < 0n ? -1 : 1)), new ConstantNode(Number(v.d))])));

// Is "a = b" (or a chain a = b = c) true? With letters: an identity for every value?
function verifyRelation(line, angle, given) {
  const { parts, rels } = splitRelations(normalise(line));
  if (!rels.length) fail('Verify needs a statement with “=”, “<” or “>”, for example 2/3 + 1/6 = 5/6.');
  const nodes = parts.map((p) => { if (!p) fail('Something is missing on one side.'); return parseExpression(p); });
  const checks = [];
  for (let i = 0; i < rels.length; i++) {
    const lhs = nodes[i], rhs = nodes[i + 1], rel = rels[i];
    const stmt = `${nodeText(lhs)} ${rel === '!=' ? '≠' : rel === '<=' ? '≤' : rel === '>=' ? '≥' : rel} ${nodeText(rhs)}`;
    const vars = [...new Set([...variablesOf(lhs), ...variablesOf(rhs)])].filter((v) => !(given && v in given));
    if (!vars.length) {
      const g = given || {};
      if (rel === '=' || rel === '!=') {
        const c = check({ lhs, rhs }, g, angle);
        const holds = rel === '=' ? c.ok : !c.ok;
        checks.push({ statement: stmt, verdict: holds ? 'true' : 'false', method: c.method, detail: c.undefined ? 'One side is undefined.' : `Left side ${c.method === 'exact' ? '=' : '≈'} ${c.left}; right side ${c.method === 'exact' ? '=' : '≈'} ${c.right}.` });
      } else {
        const ex = Object.values(g).every((v) => typeof v === 'object');
        const el = ex ? exactValue(lhs, g) : null, er = ex ? exactValue(rhs, g) : null;
        const nums = Object.fromEntries(Object.entries(g).map(([k, v]) => [k, v.valueOf()]));
        const l = el ? el.valueOf() : evaluate(lhs, nums, { angle }), r = er ? er.valueOf() : evaluate(rhs, nums, { angle });
        const cmp = el && er ? el.compare(er) : (close(l, r) ? 0 : Math.sign(l - r));
        const holds = { '<': cmp < 0, '>': cmp > 0, '<=': cmp <= 0, '>=': cmp >= 0 }[rel];
        checks.push({ statement: stmt, verdict: holds ? 'true' : 'false', method: el && er ? 'exact' : 'numeric', detail: `Left side is ${el ? fracText(el) : formatNumber(l)}; right side is ${er ? fracText(er) : formatNumber(r)}.` });
      }
      continue;
    }
    if (rel !== '=') { checks.push({ statement: stmt, verdict: 'unknown', method: 'none', detail: 'Inequalities with letters are not checked yet.' }); continue; }
    const subst = (n) => (given ? n.transform((q) => (q.type === 'SymbolNode' && given[q.name] ? valueNode(given[q.name]) : q)) : n);
    const L = toRational(subst(lhs)), R = toRational(subst(rhs));
    if (L && R) {
      const diff = P.add(P.mul(L.num, R.den), P.mul(R.num, L.den), -1);
      const whole = P.isConst(L.den) && P.isConst(R.den);
      if (diff.size === 0) { checks.push({ statement: stmt, verdict: 'true', method: 'exact', identity: true, detail: whole ? 'True for every value: both sides expand to the same polynomial.' : 'True for every value where no denominator is zero: both sides multiply out to the same polynomial.' }); continue; }
      // Find a small whole-number case where the sides differ.
      let ce = null;
      const grid = [0, 1, 2, -1, 3];
      const combos = (k) => (k === 0 ? [[]] : combos(k - 1).flatMap((c) => grid.map((g) => [...c, g])));
      for (const c of combos(Math.min(vars.length, 4))) {
        const a = Object.fromEntries(vars.map((v, j) => [v, F(c[j] ?? 0)]));
        const cc = check({ lhs: subst(lhs), rhs: subst(rhs) }, a, angle);
        if (!cc.ok && !cc.undefined) { ce = { assign: a, left: cc.left, right: cc.right }; break; }
      }
      checks.push({ statement: stmt, verdict: 'false', method: 'exact', detail: `Not true for every value${whole ? `: the sides differ by ${polyStrings(diff).text}` : ''}.${ce ? ` For example, at ${assignText(ce.assign)} the left side is ${ce.left} and the right side is ${ce.right}.` : ''}`, difference: polyStrings(diff).text });
      continue;
    }
    const s = sampleCheck(subst(lhs), subst(rhs), vars, angle);
    if (s.ok === null) checks.push({ statement: stmt, verdict: 'unknown', method: 'numeric', detail: 'Could not find values where both sides are defined.' });
    else if (s.ok) checks.push({ statement: stmt, verdict: 'true', method: 'numeric', identity: true, detail: `Equal at all ${s.tested} values tested (to 9 significant figures). This is strong evidence, not a proof.` });
    else checks.push({ statement: stmt, verdict: 'false', method: 'numeric', detail: `Not true for every value: at ${assignText(s.counterexample.assign)} the left side is ${s.counterexample.left} and the right side is ${s.counterexample.right}.` });
  }
  return checks;
}

// Several lines of working: does each line keep the same solutions as the first?
function verifySteps(lines, angle) {
  const eqs = lines.map((l) => parseEquation(l));
  const vars = [...new Set(eqs.flatMap((e) => [...variablesOf(e.lhs), ...variablesOf(e.rhs)]))];
  if (vars.length !== 1) return null;
  const sets = lines.map((l) => { try { return solve(l, { angle, variable: vars[0] }); } catch { return null; } });
  if (sets.some((s) => !s || s.method === 'numeric')) return null;
  const key = (s) => (s.status === 'all' ? 'all' : s.solutions.map((x) => x.value.toPrecision(12)).join('|'));
  const first = key(sets[0]);
  // A wrong line is the one that changes the answer from the line above it. Lines that follow
  // correctly from a wrong one carry the slip forward, as a teacher would mark them.
  const checks = sets.map((s, i) => {
    const row = { statement: eqs[i].text, line: i + 1, method: 'exact' };
    if (i === 0) return { ...row, verdict: 'true', detail: `Solutions: ${s.text}` };
    if (key(s) === first) return { ...row, verdict: 'true', detail: 'Same solutions as line 1.' };
    if (key(s) === key(sets[i - 1])) return { ...row, verdict: 'false', carried: true, detail: 'Follows from the line above, but carries its slip forward.' };
    return { ...row, verdict: 'false', detail: `This line changes the answer: it gives ${s.text}, but line ${i} gives ${sets[i - 1].text}.` };
  });
  return { checks, variable: vars[0], solutions: sets[0].text };
}

export function verify(text, { angle = 'rad' } = {}) {
  const raw = String(text ?? '').trim();
  if (!raw) fail('Type something to check, for example (a+b)^2 = a^2 + 2ab + b^2.');
  // "… when x = 2" / "… at x = 2, y = 3"
  const g = /^(.*?)(?:\s+|;\s*)(?:when|where|at|for|if|given|with)\s+(.+)$/is.exec(raw);
  let given = null, body = raw;
  if (g) {
    given = {};
    for (const part of splitList(g[2])) {
      const mm = /^\s*([A-Za-zα-ω])\s*=\s*(.+)$/.exec(part);
      if (!mm) fail(`Could not read the value “${part}”. Write it like x = 2.`);
      const node = parseExpression(mm[2]);
      const ex = exactValue(node);
      const v = ex || evaluate(node, {}, { angle });
      if (!ex && !Number.isFinite(v)) fail(`${mm[1]} has no real value.`);
      given[normalise(mm[1])] = ex || v;
    }
    body = g[1];
  }
  const lines = body.split(/\n|;/).map((l) => l.trim()).filter(Boolean);
  let checks, kind = 'statement', extra = {};
  if (!given && lines.length > 1 && lines.every((l) => splitRelations(normalise(l)).rels.length === 1 && splitRelations(normalise(l)).rels[0] === '=')) {
    const steps = verifySteps(lines, angle);
    if (steps) { checks = steps.checks; kind = 'steps'; extra = { variable: steps.variable, solutions: steps.solutions }; }
  }
  if (!checks) {
    checks = lines.flatMap((l) => verifyRelation(l, angle, given));
    if (given) {
      kind = 'substitution';
      for (const c of checks) c.detail = `With ${assignText(given)}: ${c.detail}`;
    }
  }
  const verdict = checks.some((c) => c.verdict === 'false') ? 'false' : checks.every((c) => c.verdict === 'true') ? 'true' : 'unknown';
  const method = checks.every((c) => c.method === 'exact') ? 'exact' : checks.some((c) => c.method === 'numeric') ? 'numeric' : 'mixed';
  const firstBad = checks.find((c) => c.verdict === 'false');
  const summary = verdict === 'true'
    ? (kind === 'steps' ? `Every line has the same solutions (${extra.solutions}).` : method === 'exact' ? 'True, checked exactly.' : 'True to 9 significant figures, checked numerically.')
    : verdict === 'false' ? (kind === 'steps' ? `Line ${firstBad.line} changes the answer.` : 'Not true.') : 'Could not be decided.';
  return { ok: true, kind, verdict, method, checks, summary, given: given && assignText(given), ...extra };
}

// ---------- derivatives, expanding and factorising ----------
const toMathjsSemantics = (node, angle) => node.transform((n) => {
  if (n.type !== 'FunctionNode') return n;
  const a = n.args.map((x) => toMathjsSemantics(x, angle));
  if (['sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'asin', 'acos', 'atan'].includes(n.fn.name) && angle === 'deg') fail('Derivatives of trigonometric functions are worked in radians. Switch to RAD.');
  if (n.fn.name === 'ln') return new FunctionNode(new SymbolNode('log'), a);
  if (n.fn.name === 'log') return new FunctionNode(new SymbolNode('log'), [a[0], new ConstantNode(10)]);
  if (n.fn.name === 'deg') return new OperatorNode('*', 'multiply', [a[0], new OperatorNode('/', 'divide', [new SymbolNode('pi'), new ConstantNode(180)])]);
  if (!['sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'sqrt', 'cbrt', 'abs', 'exp'].includes(n.fn.name)) fail(`The derivative of ${n.fn.name} is not worked out here.`);
  return new FunctionNode(n.fn, a);
});
const fromMathjsSemantics = (node) => node.transform((n) => {
  if (n.type === 'FunctionNode' && n.fn.name === 'log') {
    if (n.args.length === 1) return new FunctionNode(new SymbolNode('ln'), n.args.map(fromMathjsSemantics));
    if (n.args[1].type === 'ConstantNode' && n.args[1].value === 10) return new FunctionNode(new SymbolNode('log'), [fromMathjsSemantics(n.args[0])]);
  }
  return n;
});

export function differentiate(text, { variable, angle = 'rad' } = {}) {
  const node = parseExpression(String(text).replace(/^\s*(?:y|f\s*\(\s*x\s*\))\s*=\s*/, ''));
  const vars = variablesOf(node);
  const x = variable || (vars.includes('x') ? 'x' : vars[0]);
  if (!x) fail('There is no variable to differentiate by.');
  const poly = toPoly(node);
  let result, method;
  if (poly) {
    // Polynomials: exact, term by term.
    let d = new Map();
    for (const [, t] of poly) {
      const k = t.e[x] || 0;
      if (!k) continue;
      const e = { ...t.e };
      if (k === 1) delete e[x]; else e[x] = k - 1;
      d = P.add(d, new Map([[monoKey(e), { c: t.c.mul(F(k)), e }]]));
    }
    const s = polyStrings(d, x);
    result = { text: s.text, tex: s.tex };
    method = 'exact';
  } else {
    let dn;
    try { dn = m.simplify(m.simplify(m.derivative(toMathjsSemantics(node, angle), x)), ['n1/n2/n3 -> n1/(n2*n3)', 'n1*n2/n3 -> (n1*n2)/n3']); } catch (e) { if (e instanceof MathError) throw e; fail('This derivative could not be worked out.'); }
    dn = fromMathjsSemantics(dn);
    // Check against a numerical derivative at a few points.
    const f = compileNode(node), g = compileNode(dn);
    let tested = 0, bad = null;
    for (const at of [0.37, 1.21, 2.5, -0.83, 3.7, 0.11, 4.4]) {
      const h = 1e-5 * Math.max(1, Math.abs(at));
      const v = { [x]: at };
      const others = Object.fromEntries(vars.filter((k) => k !== x).map((k, i) => [k, 1.3 + i * 0.7]));
      const fd = (evalCompiled(f, { ...others, [x]: at + h }, 'rad') - evalCompiled(f, { ...others, [x]: at - h }, 'rad')) / (2 * h);
      const gd = evalCompiled(g, { ...others, ...v }, 'rad');
      if (!Number.isFinite(fd) || !Number.isFinite(gd)) continue;
      tested++;
      if (Math.abs(fd - gd) > 1e-4 * Math.max(1, Math.abs(gd))) bad = at;
    }
    if (bad !== null || !tested) fail('The derivative could not be checked, so it is not shown.');
    result = { text: nodeText(dn), tex: nodeTex(dn) };
    method = 'numeric';
  }
  return { ok: true, variable: x, expression: nodeText(node), text: `d/d${x} (${nodeText(node)}) = ${result.text}`, tex: `\\frac{d}{d${texVar(x)}}\\left(${nodeTex(node)}\\right) = ${result.tex}`, result: result.text, method, check: method === 'exact' ? 'Worked term by term with exact fractions.' : 'Matches a numerical derivative at several points.' };
}

export function expand(text) {
  const node = parseExpression(text);
  const p = toPoly(node);
  if (!p) fail('Only polynomials (no division by a letter, no functions) can be expanded.');
  const vars = variablesOf(node);
  const s = polyStrings(p, vars.includes('x') ? 'x' : vars[0]);
  return { ok: true, text: `${nodeText(node)} = ${s.text}`, tex: `${nodeTex(node)} = ${s.tex}`, result: s.text, method: 'exact' };
}

export function factorise(text) {
  const node = parseExpression(text);
  const p = toPoly(node);
  const vars = variablesOf(node);
  if (!p || vars.length !== 1) fail('Factorising works on polynomials in one letter.');
  const x = vars[0];
  let cs = P.coeffs(p, x).map(P.constOf);
  if (cs.length < 3) fail('There is nothing to factorise.');
  const factors = [];
  let power0 = 0;
  while (cs.length > 1 && cs[0].n === 0n) { power0++; cs = cs.slice(1); }
  const ints = integerCoeffs(cs);
  const ps = divisors(ints[0]), qs = divisors(ints[ints.length - 1]);
  if (ps && qs) {
    for (const pp of ps) for (const q of qs) for (const sg of [1n, -1n]) {
      const r = F(sg * pp, q);
      while (cs.length > 1 && horner(cs, r).n === 0n) { factors.push(r); cs = deflate(cs, r); }
    }
  }
  // (x - p/q) is written as (q·x - p)/q; the 1/q factors and the leading coefficient go in front.
  let k = F(1);
  const parts = [], partsTex = [];
  let back = power0 ? P.pow(P.v(x), power0) : P.c(F(1));
  if (power0) { parts.push(`${x}${power0 > 1 ? `^${power0}` : ''}`); partsTex.push(`${x}${power0 > 1 ? `^{${power0}}` : ''}`); }
  const counts = new Map();
  for (const r of factors) counts.set(fracText(r), { r, n: (counts.get(fracText(r))?.n || 0) + 1 });
  for (const { r, n } of counts.values()) {
    const q = r.d, pnum = r.n * r.s;
    k = k.div(F(q).pow(n));
    const body = `${q === 1n ? '' : q}${x} ${pnum < 0n ? '+' : '-'} ${babs(pnum)}`;
    parts.push(`${pnum === 0n ? x : `(${body})`}${n > 1 ? `^${n}` : ''}`);
    partsTex.push(`${pnum === 0n ? x : `\\left(${body}\\right)`}${n > 1 ? `^{${n}}` : ''}`);
    back = P.mul(back, P.pow(P.add(P.mul(P.c(F(q)), P.v(x)), P.c(F(pnum, 1n)), -1), n));
  }
  if (cs.length > 1) {
    const scaled = cs.map((c) => c.mul(k));
    const ints = integerCoeffs(scaled);
    k = scaled[scaled.length - 1].div(F(ints[ints.length - 1]));
    let rest = new Map();
    ints.forEach((c, i) => { if (c) rest = P.add(rest, P.mul(P.c(F(c, 1n)), P.pow(P.v(x), i))); });
    const s = polyStrings(rest, x);
    parts.push(`(${s.text})`);
    partsTex.push(`\\left(${s.tex}\\right)`);
    back = P.mul(back, rest);
  } else k = k.mul(cs[0]);
  if (!factors.length && !power0) fail(`${nodeText(node)} has no rational factors to take out.`);
  back = P.mul(back, P.c(k));
  // Check: multiplying the factors back out must give the original exactly.
  if (P.add(back, p, -1).size !== 0) fail('The factorised form did not multiply back to the original, so it is not shown.');
  const kText = k.equals(1) ? '' : k.equals(-1) ? '-' : isInt(k) ? fracText(k) : `(${fracText(k)})`;
  const kTex = k.equals(1) ? '' : k.equals(-1) ? '-' : fracTex(k);
  const result = `${kText}${parts.join('')}`;
  return { ok: true, text: `${nodeText(node)} = ${result}`, tex: `${nodeTex(node)} = ${kTex}${partsTex.join('')}`, result, method: 'exact', check: 'Multiplying the factors out gives the original exactly.' };
}

// ---------- graphs ----------
// "y = …", "f(x) = …" or just an expression in x; "x = 3" is a vertical line. Any other letter is a
// parameter: y = a x^2 + b has letters a and b, whose values come from params (1 when not given).
export function graphFunction(text, { angle = 'rad', params = {} } = {}) {
  const raw = normalise(text).replace(/^\s*(?:y|[a-z]\s*\(\s*x\s*\))\s*=\s*/i, '');
  const vline = /^\s*x\s*=\s*(.+)$/.exec(raw);
  if (!vline && splitRelations(raw).rels.length) fail('Graph a function of x, for example y = x^2 - 4.');
  const node = parseExpression(vline ? vline[1] : raw);
  const letters = variablesOf(node).filter((v) => v !== 'x');
  if (letters.length > 5) fail('A graph can have up to five letters besides x.');
  if (vline && variablesOf(node).includes('x')) fail('A vertical line needs a value, like x = 3.');
  const values = Object.fromEntries(letters.map((l) => [l, Number.isFinite(params[l]) ? params[l] : 1]));
  const label = `${vline ? 'x' : 'y'} = ${nodeText(node)}`, tex = `${vline ? 'x' : 'y'} = ${nodeTex(node)}`;
  const c = compileNode(node);
  if (vline) return { ok: true, kind: 'vline', at: evalCompiled(c, values, angle), letters, label, tex };
  // One scope is reused for every sample, so dragging a slider stays smooth.
  const scope = scopeFor(angle, values);
  scope.fact = factorial;
  const f = (x) => { scope.x = x; let v; try { v = c.evaluate(scope); } catch { return NaN; } return typeof v === 'number' && Number.isFinite(v) ? v : NaN; };
  return { ok: true, kind: 'fn', f, letters, label, tex };
}

// Where a graph crosses the axes and turns, inside the view. Found numerically.
export function graphFeatures(f, { x0, x1, y0, y1 }, limit = 12) {
  const N = 800, out = [];
  const xs = Array.from({ length: N + 1 }, (_, i) => x0 + ((x1 - x0) * i) / N), ys = xs.map(f);
  const tidy = (v, span) => { const r = Math.round(v * 1e6) / 1e6; return Math.abs(r) < span * 1e-7 ? 0 : r; };
  const put = (kind, x, y) => {
    if (y < y0 || y > y1 || out.length >= limit) return;
    if (out.some((p) => Math.abs(p.x - x) < (x1 - x0) * 1e-5 && Math.abs(p.y - y) < (y1 - y0) * 1e-5)) return;
    out.push({ kind, x: tidy(x, x1 - x0), y: tidy(y, y1 - y0) });
  };
  const flat = Math.max(...ys.filter(Number.isFinite)) - Math.min(...ys.filter(Number.isFinite)) < (y1 - y0) * 1e-9;
  if (flat) return x0 <= 0 && x1 >= 0 && Number.isFinite(f(0)) ? (put('intercept', 0, f(0)), out) : out;
  for (let i = 1; i < N; i++) {
    const [a, b, c] = [ys[i - 1], ys[i], ys[i + 1]];
    if (![a, b, c].every(Number.isFinite)) continue;
    if ((b > a && b >= c) || (b < a && b <= c)) {
      // Golden-section search between the neighbours.
      const s = b > a ? -1 : 1;
      let lo = xs[i - 1], hi = xs[i + 1];
      for (let k = 0; k < 80; k++) { const p = hi - (hi - lo) * 0.618, q = lo + (hi - lo) * 0.618; if (s * f(p) < s * f(q)) hi = q; else lo = p; }
      const x = (lo + hi) / 2, y = f(x);
      // A spike at a break is not a turning point.
      if (Number.isFinite(y) && Math.abs(y - b) < (y1 - y0) * 0.05) put(s < 0 ? 'max' : 'min', x, Math.abs(y) < (y1 - y0) * 1e-9 ? 0 : y);
    }
  }
  for (let i = 0; i < N; i++) {
    let lo = xs[i], hi = xs[i + 1], a = ys[i];
    const b = ys[i + 1];
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    if (a === 0) { put('root', lo, 0); continue; }
    if (a * b >= 0 || Math.abs(a - b) > (y1 - y0) * 4) continue;
    for (let k = 0; k < 60; k++) { const mid = (lo + hi) / 2, v = f(mid); if (a * v <= 0) hi = mid; else { lo = mid; a = v; } }
    put('root', (lo + hi) / 2, 0);
  }
  if (x0 <= 0 && x1 >= 0) { const y = f(0); if (Number.isFinite(y)) put('intercept', 0, y); }
  return out;
}

// Polylines of y = f(x) across a view, broken where the function is undefined or jumps.
export function sampleGraph(fn, view, samples = 600) {
  const { x0, x1, y0, y1 } = view;
  const h = y1 - y0;
  const lines = [];
  let cur = [];
  let prev = null;
  for (let i = 0; i <= samples; i++) {
    const x = x0 + ((x1 - x0) * i) / samples;
    const y = fn(x);
    const ok = Number.isFinite(y) && Math.abs(y - (y0 + y1) / 2) < h * 50;
    if (!ok || (prev !== null && Math.abs(y - prev) > h * 2 && Math.sign(y - (y0 + y1) / 2) !== Math.sign(prev - (y0 + y1) / 2))) {
      if (cur.length > 1) lines.push(cur);
      cur = [];
    }
    if (ok) cur.push([x, y]);
    prev = ok ? y : null;
  }
  if (cur.length > 1) lines.push(cur);
  return lines;
}

// Tick spacing of 1, 2 or 5 × 10^n for about `target` ticks.
export function niceStep(span, target = 10) {
  const raw = span / target;
  const p = 10 ** Math.floor(Math.log10(raw));
  const r = raw / p;
  return (r < 1.5 ? 1 : r < 3.5 ? 2 : r < 7.5 ? 5 : 10) * p;
}
