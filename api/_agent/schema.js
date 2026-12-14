/* api/_agent/schema.js — 簡易 JSON Schema 驗證（工具參數、skill 的輸出格式；不加套件）。
 * 支援 type（object、array、string、number、integer、boolean、null，或陣列）、properties、required、
 * additionalProperties:false、enum、minimum、maximum、minLength、maxLength、minItems、maxItems、items。回傳錯誤字串陣列。 */
const typeOf = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : Number.isInteger(v) ? "integer" : typeof v);
const isType = (v, t) => t === "number" ? typeof v === "number" && Number.isFinite(v) : t === "integer" ? Number.isInteger(v) : typeOf(v) === t;

export function validate(schema, v, path = "") {
  const errs = [], at = path || "（根）";
  if (!schema) return errs;
  if (schema.type) {
    const ts = [].concat(schema.type);
    if (!ts.some((t) => isType(v, t))) return [`${at} 應為 ${ts.join("／")}，收到 ${typeOf(v)}`];
  }
  if (schema.enum && !schema.enum.includes(v)) errs.push(`${at} 只能是 ${schema.enum.join("、")}`);
  if (typeof v === "number") {
    if (schema.minimum != null && v < schema.minimum) errs.push(`${at} 不能小於 ${schema.minimum}`);
    if (schema.maximum != null && v > schema.maximum) errs.push(`${at} 不能大於 ${schema.maximum}`);
  }
  if (typeof v === "string") {
    if (schema.minLength != null && v.length < schema.minLength) errs.push(`${at} 至少 ${schema.minLength} 字`);
    if (schema.maxLength != null && v.length > schema.maxLength) errs.push(`${at} 最多 ${schema.maxLength} 字`);
  }
  if (Array.isArray(v)) {
    if (schema.minItems != null && v.length < schema.minItems) errs.push(`${at} 至少 ${schema.minItems} 項`);
    if (schema.maxItems != null && v.length > schema.maxItems) errs.push(`${at} 最多 ${schema.maxItems} 項`);
    if (schema.items) v.forEach((x, i) => errs.push(...validate(schema.items, x, `${path}[${i}]`)));
  }
  if (v && typeof v === "object" && !Array.isArray(v)) {
    for (const k of schema.required || []) if (!(k in v)) errs.push(`${path ? path + "." : ""}${k} 必填`);
    const props = schema.properties || {};
    for (const [k, x] of Object.entries(v)) {
      if (props[k]) errs.push(...validate(props[k], x, path ? `${path}.${k}` : k));
      else if (schema.additionalProperties === false) errs.push(`${path ? path + "." : ""}${k} 不是這個工具的參數`);
    }
  }
  return errs;
}

/** 工具參數的整數超出上下限 → 取上下限（「一次 80 張」給 50 張）：不值得為了這個退回去讓模型重來一輪。其他錯誤照舊由 validate 擋。 */
export function clamp(schema, args) {
  if (!args || typeof args !== "object" || Array.isArray(args)) return args;
  const out = { ...args };
  for (const [k, p] of Object.entries((schema && schema.properties) || {})) if (p.type === "integer" && Number.isInteger(out[k])) out[k] = Math.min(p.maximum ?? Infinity, Math.max(p.minimum ?? -Infinity, out[k]));
  return out;
}
