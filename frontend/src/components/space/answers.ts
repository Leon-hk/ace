type Polynomial = number[];
const degreeLimit = 8;

function add(left: Polynomial, right: Polynomial, sign = 1) {
  return Array.from({ length: Math.max(left.length, right.length) },
    (_, index) => (left[index] ?? 0) + sign * (right[index] ?? 0));
}

function multiply(left: Polynomial, right: Polynomial) {
  const result = Array<number>(left.length + right.length - 1).fill(0);
  if (result.length > degreeLimit + 1) throw new Error('Polynomial degree too high');
  left.forEach((a, i) => right.forEach((b, j) => { result[i + j] += a * b; }));
  return result;
}

function parsePolynomial(source: string): Polynomial {
  const number = /^(?:\d+(?:\.\d*)?|\.\d+)$/;
  const tokens = source.match(/\d+(?:\.\d*)?|\.\d+|[x()+*/^-]/g) ?? [];
  if (!tokens.length || tokens.join('') !== source) throw new Error('Invalid expression');
  let index = 0;
  function expression(): Polynomial {
    let value = term();
    while (tokens[index] === '+' || tokens[index] === '-') {
      const sign = tokens[index++] === '+' ? 1 : -1;
      value = add(value, term(), sign);
    }
    return value;
  }

  function term(): Polynomial {
    let value = unary();
    while (['*', '/', 'x', '('].includes(tokens[index])) {
      if (tokens[index] === '/') {
        index += 1;
        const divisor = unary();
        if (!divisor[0] || divisor.slice(1).some(Boolean)) throw new Error('Invalid divisor');
        value = value.map((coefficient) => coefficient / divisor[0]);
      } else {
        if (tokens[index] === '*') index += 1;
        value = multiply(value, unary());
      }
    }
    return value;
  }

  function unary(): Polynomial {
    if (tokens[index] === '+') { index += 1; return unary(); }
    if (tokens[index] === '-') { index += 1; return unary().map((coefficient) => -coefficient); }
    const token = tokens[index++];
    let base: Polynomial;
    if (token === 'x') base = [0, 1];
    else if (number.test(token ?? '')) base = [Number(token)];
    else if (token === '(') {
      base = expression();
      if (tokens[index++] !== ')') throw new Error('Missing closing parenthesis');
    } else throw new Error('Expected a number or variable');

    if (tokens[index] !== '^') return base;
    index += 1;
    const exponent = Number(tokens[index++]);
    if (!Number.isInteger(exponent) || exponent < 0 || exponent > degreeLimit) throw new Error('Invalid exponent');
    let result = [1];
    for (let power = 0; power < exponent; power += 1) result = multiply(result, base);
    return result;
  }

  const value = expression();
  if (index !== tokens.length) throw new Error('Unexpected expression');
  return value;
}

export function matchesAnswer(typed: string, expected: readonly number[]) {
  if (!typed.trim() || typed.length > 100) return false;
  const source = typed.toLowerCase().trim()
    .replace(/^(?:at\s+most|degree\s+|[≤]|<=)\s*/, '')
    .replace(/^(?:[a-z]\w*\s*\(\s*x\s*\)|y)\s*=\s*/, '')
    .replace(/−/g, '-').replace(/²/g, '^2').replace(/\*\*/g, '^')
    .replace(/[·×]/g, '*').replace(/(\d),(?=\d)/g, '$1.').replace(/\s+/g, '');
  try {
    const coefficients = parsePolynomial(source);
    return Array.from({ length: Math.max(coefficients.length, expected.length) }, (_, index) =>
      Math.abs((coefficients[index] ?? 0) - (expected[index] ?? 0)) < 1e-9).every(Boolean);
  } catch {
    return false;
  }
}
