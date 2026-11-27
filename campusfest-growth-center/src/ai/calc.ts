/** Tiny safe arithmetic evaluator (no eval): numbers, + - * / ( ), unary minus, trailing %. */
export function evaluate(expr: string): number {
  const src = expr.replace(/,/g, "").replace(/₹/g, "");
  let i = 0;
  const peek = () => src[i];
  const skip = () => { while (src[i] === " ") i++; };
  function num(): number {
    skip();
    if (peek() === "(") { i++; const v = add(); skip(); if (src[i++] !== ")") throw new Error("Missing )"); return pctSuffix(v); }
    if (peek() === "-") { i++; return -num(); }
    const m = /^\d+(\.\d+)?/.exec(src.slice(i));
    if (!m) throw new Error(`Unexpected token at ${i}`);
    i += m[0].length;
    return pctSuffix(Number(m[0]));
  }
  function pctSuffix(v: number) { skip(); if (peek() === "%") { i++; return v / 100; } return v; }
  function mul(): number {
    let v = num();
    for (;;) { skip(); const c = peek(); if (c === "*" || c === "/") { i++; const r = num(); v = c === "*" ? v * r : v / r; } else return v; }
  }
  function add(): number {
    let v = mul();
    for (;;) { skip(); const c = peek(); if (c === "+" || c === "-") { i++; const r = mul(); v = c === "+" ? v + r : v - r; } else return v; }
  }
  const v = add();
  skip();
  if (i < src.length) throw new Error(`Unexpected "${src.slice(i)}"`);
  if (!Number.isFinite(v)) throw new Error("Result is not finite");
  return Math.round(v * 1e6) / 1e6;
}
