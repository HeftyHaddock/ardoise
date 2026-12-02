type BinOp = "+" | "-" | "*" | "/" | "^";
type FnName = "sin" | "cos" | "tan" | "sqrt" | "abs" | "exp" | "ln" | "log";

type Node =
  | { t: "num"; v: number }
  | { t: "x" }
  | { t: "bin"; op: BinOp; a: Node; b: Node }
  | { t: "call"; name: FnName; a: Node };

const FNS = new Set<FnName>(["sin", "cos", "tan", "sqrt", "abs", "exp", "ln", "log"]);

export type Compiled = (x: number) => number;

/**
 * Compile a French-friendly math expression in variable x.
 * Supports:
 * - Standard precedence: `-x^2` means `-(x^2)`, `2^-3` means `2^(-3)`, `2^3^2` means `2^(3^2)`
 * - Implicit multiplication: `2x`, `3sin(x)`, `(x+1)(x-1)`, `2π`
 * - French symbols: `,` as decimal dot, `²`, `³`, `−`, `×`, `÷`, `π`, `√`, `racine(...)`
 */
export function compileExpr(source: string): Compiled | { error: string } {
  let s = source
    .trim()
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/−/g, "-")
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/,/g, ".")
    .replace(/π/g, "pi")
    .replace(/racine\s*\(/gi, "sqrt(")
    .replace(/√\s*\(/g, "sqrt(")
    .replace(/√\s*([a-zA-Z]|[0-9]+(?:\.[0-9]+)?)/g, "sqrt($1)")
    .replace(/\s+/g, "");

  if (!s) return { error: "Écrivez une expression, ou laissez vide pour un repère vierge." };

  let i = 0;
  const fail = (message: string): never => {
    throw new Error(message);
  };
  const peek = () => s[i] ?? "";

  function parseExpr(): Node {
    let node = parseTerm();
    while (peek() === "+" || peek() === "-") {
      const op = peek() as "+" | "-";
      i += 1;
      node = { t: "bin", op, a: node, b: parseTerm() };
    }
    return node;
  }

  function parseTerm(): Node {
    let node = parseUnary();
    while (true) {
      const c = peek();
      if (c === "*" || c === "/") {
        i += 1;
        node = { t: "bin", op: c, a: node, b: parseUnary() };
        continue;
      }
      if (c === "(" || /[0-9a-z.]/i.test(c)) {
        node = { t: "bin", op: "*", a: node, b: parsePow() };
        continue;
      }
      return node;
    }
  }

  /**
   * Unary minus/plus binds LOOSER than exponentiation (`-x^2` = `-(x^2)`),
   * while `parsePow` delegates its exponent back to `parseUnary` (`2^-3` = `2^(-3)`).
   */
  function parseUnary(): Node {
    if (peek() === "+") {
      i += 1;
      return parseUnary();
    }
    if (peek() === "-") {
      i += 1;
      return { t: "bin", op: "-", a: { t: "num", v: 0 }, b: parseUnary() };
    }
    return parsePow();
  }

  function parsePow(): Node {
    const base = parsePrimary();
    if (peek() === "^") {
      i += 1;
      return { t: "bin", op: "^", a: base, b: parseUnary() };
    }
    return base;
  }

  function parsePrimary(): Node {
    const c = peek();
    if (c === "(") {
      i += 1;
      const inner = parseExpr();
      if (peek() !== ")") fail("Parenthèse manquante.");
      i += 1;
      return inner;
    }
    if (/[0-9.]/.test(c)) {
      const start = i;
      let dots = 0;
      while (/[0-9.]/.test(peek())) {
        if (peek() === ".") dots += 1;
        i += 1;
      }
      const raw = s.slice(start, i);
      const v = Number(raw);
      if (!raw || dots > 1 || !Number.isFinite(v)) fail(`Nombre illisible : ${raw || "?"}`);
      return { t: "num", v };
    }
    if (/[a-z]/i.test(c)) {
      const start = i;
      while (/[a-z]/i.test(peek())) i += 1;
      const name = s.slice(start, i).toLowerCase();
      if (name === "x") return { t: "x" };
      if (name === "pi") return { t: "num", v: Math.PI };
      if (name === "e") return { t: "num", v: Math.E };
      if (!FNS.has(name as FnName)) {
        fail(`Inconnue : ${name}. Utilisez x, sin, cos, tan, sqrt, abs, exp, ln, log.`);
      }
      if (peek() !== "(") fail(`${name} attend des parenthèses.`);
      i += 1;
      const arg = parseExpr();
      if (peek() !== ")") fail("Parenthèse manquante.");
      i += 1;
      return { t: "call", name: name as FnName, a: arg };
    }
    return fail(c ? `Symbole inattendu : ${c}` : "Expression incomplète.");
  }

  try {
    const tree = parseExpr();
    if (i !== s.length) return { error: `Il reste « ${s.slice(i)} ».` };
    return (x) => evalNode(tree, x);
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Expression invalide." };
  }
}

function evalNode(node: Node, x: number): number {
  if (node.t === "num") return node.v;
  if (node.t === "x") return x;
  if (node.t === "call") {
    const v = evalNode(node.a, x);
    if (node.name === "sin") return Math.sin(v);
    if (node.name === "cos") return Math.cos(v);
    if (node.name === "tan") return Math.tan(v);
    if (node.name === "sqrt") return Math.sqrt(v);
    if (node.name === "abs") return Math.abs(v);
    if (node.name === "exp") return Math.exp(v);
    if (node.name === "ln") return Math.log(v);
    return Math.log10(v);
  }
  const a = evalNode(node.a, x);
  const b = evalNode(node.b, x);
  if (node.op === "+") return a + b;
  if (node.op === "-") return a - b;
  if (node.op === "*") return a * b;
  if (node.op === "/") return a / b;
  return a ** b;
}
