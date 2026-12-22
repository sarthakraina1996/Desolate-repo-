// A small JSON-schema validator for the subset the Astra tool registry uses: type, enum, const,
// properties/required/additionalProperties:false, items/minItems/maxItems, minLength/maxLength,
// pattern, minimum/maximum and oneOf. Anything the model sends is checked with it on the server
// before it can become a board change.
export function validate(schema, value, at = '$') {
  const errors = [];
  check(schema, value, at, errors);
  return errors;
}

const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);
const matches = (t, v) => {
  const got = typeOf(v);
  return t === got || (t === 'number' && got === 'integer');
};

function check(s, v, at, errors) {
  if (!s || errors.length > 20) return;
  if (s.oneOf) {
    const ok = s.oneOf.filter((alt) => validate(alt, v, at).length === 0);
    if (ok.length !== 1) errors.push(`${at}: matches ${ok.length} of the allowed forms, not exactly one`);
    return;
  }
  if ('const' in s && v !== s.const) { errors.push(`${at}: must be ${JSON.stringify(s.const)}`); return; }
  if (s.enum && !s.enum.includes(v)) { errors.push(`${at}: must be one of ${s.enum.join(', ')}`); return; }
  if (s.type) {
    const types = Array.isArray(s.type) ? s.type : [s.type];
    if (!types.some((t) => matches(t, v))) { errors.push(`${at}: must be ${types.join(' or ')}`); return; }
  }
  if (typeof v === 'string') {
    if (s.minLength != null && [...v].length < s.minLength) errors.push(`${at}: too short`);
    if (s.maxLength != null && [...v].length > s.maxLength) errors.push(`${at}: too long`);
    if (s.pattern && !new RegExp(s.pattern, 'u').test(v)) errors.push(`${at}: has the wrong format`);
  }
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) errors.push(`${at}: must be a finite number`);
    if (s.minimum != null && v < s.minimum) errors.push(`${at}: below ${s.minimum}`);
    if (s.maximum != null && v > s.maximum) errors.push(`${at}: above ${s.maximum}`);
  }
  if (Array.isArray(v)) {
    if (s.minItems != null && v.length < s.minItems) errors.push(`${at}: needs at least ${s.minItems} items`);
    if (s.maxItems != null && v.length > s.maxItems) errors.push(`${at}: allows at most ${s.maxItems} items`);
    if (s.items) v.forEach((x, i) => check(s.items, x, `${at}[${i}]`, errors));
  }
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    const props = s.properties || {};
    for (const k of s.required || []) if (!(k in v)) errors.push(`${at}.${k}: is required`);
    for (const [k, x] of Object.entries(v)) {
      if (props[k]) check(props[k], x, `${at}.${k}`, errors);
      else if (s.additionalProperties === false) errors.push(`${at}.${k}: is not allowed`);
    }
  }
}
