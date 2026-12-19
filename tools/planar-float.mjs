// Build-time only. Box2D evaluates scalar expressions as floats. Merely rounding
// the published transforms loses the low bits of impulses carried between steps.
// Keep the operation order and round arithmetic operands too, including JS inputs
// such as step duration, material coefficients, tolerances and vector fields.
import {parse} from 'acorn';

const modules = /(?:^|[/\\])b2_(?:math|common|body|island|world|time_step|[a-z_]+_joint|contact|contact_solver|time_of_impact|distance|collision|collide_[a-z_]+|[a-z_]+_shape)\.js$/;
const arithmetic = new Set(['+', '-', '*', '/']);
const math = /^Math\.(?:sin|cos|sqrt|atan2|hypot|tan)$/;
// Never truncate identifiers, flag words, serials or loop bounds to 24 bits.
const integral = /(?:\.(?:length|id|m_key|m_count|[a-zA-Z_]*Count|iterations|cell|proxyOrder)\b|\b(?:i|j|k|count|vertIndex\d+)\s*[+-])/;

export function planarFloat(js, path) {
    if (!modules.test(path)) return js;
    const code = node => js.slice(node.start, node.end);
    const cast = value => 'psFloat(' + value + ')';
    function numeric(node) {
        const value = code(node);
        return !integral.test(value) && !/['"`]|b2_maxFloat/.test(value);
    }
    function operand(node) {
        if (node.type === 'Literal' && Number.isSafeInteger(node.value)) return code(node);
        if (node.type === 'UnaryExpression' && node.operator === '-') return '-' + operand(node.argument);
        return convert(node) ?? cast(children(node));
    }
    function convert(node) {
        if (node.type === 'CallExpression' && math.test(code(node.callee))) return cast(children(node));
        const assign = node.type === 'AssignmentExpression';
        if (!assign && node.type !== 'BinaryExpression') return;
        const op = assign ? node.operator.slice(0, -1) : node.operator;
        if (!arithmetic.has(op)) return;
        // The pinned solver uses plain locals and fields for compound updates.
        // Never repeat a computed target or a property getter with side effects.
        if (assign && !/^[\w$]+(?:\.[\w$]+)*$/.test(code(node.left)))
            throw Error('Review Box2D assignment in ' + path + ' at ' + node.start);
        if (!numeric(node)) return;
        const result = cast(operand(node.left) + ' ' + op + ' ' + operand(node.right));
        return assign ? '(' + code(node.left) + '=' + result + ')' : result;
    }
    // Keep text between children untouched (including grouping and comments).
    // Shorthand properties can expose the same source span twice.
    function children(node) {
        const parts = [];
        for (const value of Object.values(node)) {
            if (value?.type) parts.push(value);
            else if (Array.isArray(value)) for (const child of value) if (child?.type) parts.push(child);
        }
        if (!parts.length) return code(node);
        let at = node.start, out = '';
        for (const child of parts.sort((a, b) => a.start - b.start)) {
            if (child.start < at) continue;
            out += js.slice(at, child.start) + (convert(child) ?? children(child));
            at = child.end;
        }
        return out + js.slice(at, node.end);
    }
    const tree = parse(js, {ecmaVersion: 2022});
    const source = children(tree);
    return source === js ? js : 'const psFloat = Math.fround;\n' + source;
}
