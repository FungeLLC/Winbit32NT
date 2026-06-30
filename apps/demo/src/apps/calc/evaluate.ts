/**
 * @fileoverview A small, dependency-free arithmetic evaluator for the demo
 * Calculator. Supports `+ - * /`, parentheses, unary +/-, decimals and the
 * `× ÷ −` glyphs. Implemented as tokeniser -> shunting-yard -> RPN so it is
 * safe (no `eval`) and easy to unit-test. It backs the `calc_evaluate`
 * command, so the GUI's `=` button and an MCP agent share this exact code.
 */

/** Thrown for any malformed expression; carries a human-readable reason. */
export class CalcError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'CalcError';
	}
}

interface BinaryOp {
	prec: number;
	fn: (a: number, b: number) => number;
}

const BINARY: Record<string, BinaryOp> = {
	'+': { prec: 1, fn: (a, b) => a + b },
	'-': { prec: 1, fn: (a, b) => a - b },
	'*': { prec: 2, fn: (a, b) => a * b },
	'/': {
		prec: 2,
		fn: (a, b) => {
			if (b === 0) throw new CalcError('Cannot divide by zero');
			return a / b;
		},
	},
};

const UNARY: Record<string, (a: number) => number> = {
	'u-': (a) => -a,
	'u+': (a) => a,
};

type Tok =
	| { kind: 'num'; value: number }
	| { kind: 'bin'; op: string }
	| { kind: 'un'; op: string }
	| { kind: 'lp' }
	| { kind: 'rp' };

const normalise = (raw: string): string =>
	raw.replace(/×/g, '*').replace(/÷/g, '/').replace(/[−–—]/g, '-');

const isDigit = (c: string): boolean => c >= '0' && c <= '9';

const tokenize = (input: string): Tok[] => {
	const s = normalise(input);
	const tokens: Tok[] = [];
	let i = 0;
	// True at the start, after '(' and after any operator: a +/- here is unary.
	let expectOperand = true;

	while (i < s.length) {
		const c = s[i];
		if (c === ' ' || c === '\t' || c === '\n' || c === '\r') {
			i += 1;
			continue;
		}
		if (isDigit(c) || c === '.') {
			let j = i;
			let dots = 0;
			while (j < s.length && (isDigit(s[j]) || s[j] === '.')) {
				if (s[j] === '.') dots += 1;
				j += 1;
			}
			const slice = s.slice(i, j);
			if (dots > 1) throw new CalcError(`Bad number "${slice}"`);
			const value = Number(slice);
			if (!Number.isFinite(value)) throw new CalcError(`Bad number "${slice}"`);
			tokens.push({ kind: 'num', value });
			i = j;
			expectOperand = false;
			continue;
		}
		if (c === '(') {
			tokens.push({ kind: 'lp' });
			i += 1;
			expectOperand = true;
			continue;
		}
		if (c === ')') {
			tokens.push({ kind: 'rp' });
			i += 1;
			expectOperand = false;
			continue;
		}
		if (c === '+' || c === '-') {
			tokens.push(expectOperand ? { kind: 'un', op: c === '-' ? 'u-' : 'u+' } : { kind: 'bin', op: c });
			i += 1;
			expectOperand = true;
			continue;
		}
		if (c === '*' || c === '/') {
			if (expectOperand) throw new CalcError(`Unexpected "${c}"`);
			tokens.push({ kind: 'bin', op: c });
			i += 1;
			expectOperand = true;
			continue;
		}
		throw new CalcError(`Unexpected character "${c}"`);
	}
	return tokens;
};

/** Shunting-yard: token stream -> Reverse Polish Notation. */
const toRpn = (tokens: Tok[]): Tok[] => {
	const out: Tok[] = [];
	const ops: Tok[] = [];

	for (const t of tokens) {
		if (t.kind === 'num') {
			out.push(t);
		} else if (t.kind === 'un') {
			ops.push(t); // right-associative, highest precedence
		} else if (t.kind === 'bin') {
			while (ops.length > 0) {
				const top = ops[ops.length - 1];
				if (top.kind === 'un') {
					out.push(ops.pop() as Tok);
					continue;
				}
				if (top.kind === 'bin' && BINARY[top.op].prec >= BINARY[t.op].prec) {
					out.push(ops.pop() as Tok);
					continue;
				}
				break;
			}
			ops.push(t);
		} else if (t.kind === 'lp') {
			ops.push(t);
		} else {
			let matched = false;
			while (ops.length > 0) {
				const top = ops.pop() as Tok;
				if (top.kind === 'lp') {
					matched = true;
					break;
				}
				out.push(top);
			}
			if (!matched) throw new CalcError('Mismatched parentheses');
		}
	}

	while (ops.length > 0) {
		const top = ops.pop() as Tok;
		if (top.kind === 'lp') throw new CalcError('Mismatched parentheses');
		out.push(top);
	}
	return out;
};

const evalRpn = (rpn: Tok[]): number => {
	const stack: number[] = [];
	for (const t of rpn) {
		if (t.kind === 'num') {
			stack.push(t.value);
		} else if (t.kind === 'un') {
			const a = stack.pop();
			if (a === undefined) throw new CalcError('Malformed expression');
			stack.push(UNARY[t.op](a));
		} else if (t.kind === 'bin') {
			const b = stack.pop();
			const a = stack.pop();
			if (a === undefined || b === undefined) throw new CalcError('Malformed expression');
			stack.push(BINARY[t.op].fn(a, b));
		}
	}
	if (stack.length !== 1) throw new CalcError('Malformed expression');
	const result = stack[0];
	if (!Number.isFinite(result)) throw new CalcError('Result is not a finite number');
	return result;
};

/**
 * Evaluate an arithmetic `expression`, returning the numeric result.
 * @throws {CalcError} when the expression is empty or malformed.
 */
export const evaluate = (expression: string): number => {
	if (typeof expression !== 'string' || expression.trim() === '') {
		throw new CalcError('Empty expression');
	}
	return evalRpn(toRpn(tokenize(expression)));
};
