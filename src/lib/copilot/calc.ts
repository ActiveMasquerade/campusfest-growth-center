/** Tiny safe arithmetic evaluator (+ - * / parentheses, unary minus). No eval(). */
export function calculate(expr: string): number {
  const src = expr.replace(/,/g, "").replace(/₹/g, "").trim();
  let i = 0;
  const peek = () => src[i];
  const ws = () => { while (src[i] === " ") i++; };
  function num(): number {
    ws();
    if (peek() === "(") { i++; const v = add(); ws(); if (src[i] !== ")") throw new Error("missing )"); i++; return v; }
    if (peek() === "-") { i++; return -num(); }
    if (peek() === "+") { i++; return num(); }
    const m = /^\d+(\.\d+)?(e[-+]?\d+)?/i.exec(src.slice(i));
    if (!m) throw new Error(`unexpected '${src.slice(i, i + 8)}'`);
    i += m[0].length;
    ws();
    if (src[i] === "%") { i++; return Number(m[0]) / 100; }
    return Number(m[0]);
  }
  function mul(): number {
    let v = num();
    for (;;) { ws(); const c = peek(); if (c !== "*" && c !== "/") return v; i++; const r = num(); if (c === "/" && r === 0) throw new Error("division by zero"); v = c === "*" ? v * r : v / r; }
  }
  function add(): number {
    let v = mul();
    for (;;) { ws(); const c = peek(); if (c !== "+" && c !== "-") return v; i++; const r = mul(); v = c === "+" ? v + r : v - r; }
  }
  const v = add();
  ws();
  if (i < src.length) throw new Error(`unexpected '${src.slice(i)}'`);
  return Math.round(v * 1e6) / 1e6;
}
