// Build a self-contained Lens module from the exact dependency in package-lock.json.
import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const bridge = new URL('Playground/Packages/com.polyspecs.bridge/', root);
const dep = new URL('node_modules/@box2d/core/', root);
const { version } = JSON.parse(await readFile(new URL('package.json', dep), 'utf8'));
const license = (await readFile(new URL('LICENSE', dep), 'utf8')).trim() + '\n';
await writeFile(new URL('Tools~/box2d-LICENSE.txt', bridge), license);
// Unity filters the application of impulses independently on each side.
// Changing the contact's effective mass would also change the reported
// impulse. Keep the solver's two-body calculation and mask the resulting
// velocity and position increments, including warm starts and TOI passes.
// These pinned transformations fail the build when the upstream layout moves.
function contacts(js) {
    let assignments = 0, changes = 0;
    js = js.replace(/(vc|pc)\.invMass([AB]) = body[AB]\.m_invMass;/g, (line, record, side) => {
        assignments++;
        return line + ' ' + record + '.lock' + side + ' = contact.polyLock' + side + ' || 0;';
    });
    js = js.replace(/([vc])([AB])\.(Subtract|Add)Scaled\(m[AB], (P\w*)\);/g, (_, value, side, op, impulse) => {
        changes++;
        const record = value === 'v' ? 'vc' : 'pc';
        return ['x','y'].map((axis, i) =>
            'if (!(' + record + '.lock' + side + ' & ' + (i+1) + ')) ' +
            value + side + '.' + axis + (op === 'Add' ? '+=' : '-=') + 'm' + side + '*' + impulse + '.' + axis + ';'
        ).join(' ');
    });
    js = js.replace(/([wa])([AB]) [+-]= i[AB] \* [^;]*;/g, (line, value, side) => {
        changes++;
        return 'if (!( ' + (value === 'w' ? 'vc' : 'pc') + '.lock' + side + ' & 4)) ' + line;
    });
    if (assignments !== 4 || changes !== 36) throw Error('Review contact solver layout ' + [assignments, changes]);
    return js;
}
function sliders(js) {
    // A Unity slider coasts to the limit for this tick, resolves position
    // within linear slop, then stops the motor on the following tick.
    let changes = 0;
    js = js.replace(/let impulse = -this\.m_axialMass \* \(Cdot \+ Math\.max\(C, 0\) \* data\.step\.inv_dt\);/g, () => {
        changes++;
        return 'let impulse = C > 0 ? 0 : -this.m_axialMass * Cdot;';
    });
    js = js.replace(/(C2 = Math\.(min|max)\(translation - this\.m_\w+Translation), 0\);/g, (_, line, side) => {
        changes++;
        return line + (side === 'min' ? ' + ' : ' - ') + 'b2_common_1.b2_linearSlop, 0);';
    });
    if (changes !== 4) throw Error('Review slider layout ' + changes);
    return js;
}
function continuous(js) {
    // Discrete Rigidbody2Ds do not run an extra TOI pass against every
    // static body. Preserve the pair when either body requests Continuous.
    let changes=0;
    js=js.replace(/const collide([AB]) = b[AB]\.IsBullet\(\) \|\| type[AB] !== b2_body_1\.b2BodyType\.b2_dynamicBody;/g, (_,side)=>{
        changes++;
        return 'const collide'+side+' = b'+side+'.IsBullet();';
    });
    if(changes!==2)throw Error('Review Box2D continuous collision layout '+changes);
    return js;
}
function islands(js) {
    let changes = 0;
    js = js.replace(/b2_common_1\.b2_max(Translation|Rotation)(Squared)?\b/g, (_, field, squared) => {
        changes++;
        const limit = 'this.m_bodies[i].poly' + field;
        return squared ? '(' + limit + '*' + limit + ')' : limit;
    });
    if (changes !== 8) throw Error('Review island integration layout ' + changes);
    return js;
}
const physics = {
    name: 'unity-physics2d',
    setup(b) {
        b.onLoad({filter: /b2_(contact_solver|island|world|prismatic_joint)\.js$/}, async ({path}) => {
            const js = await readFile(path, 'utf8');
            const transform = path.endsWith('world.js') ? continuous : path.endsWith('island.js') ? islands : path.endsWith('prismatic_joint.js') ? sliders : contacts;
            return { contents: transform(js), loader: 'js' };
        });
    }
};
const { outputFiles } = await build({
    plugins: [physics],
    entryPoints: [fileURLToPath(new URL('dist/index.js', dep))],
    write: false, bundle: true, minify: true, format: 'iife', globalName: 'polyBox2D',
    // Only Box2D's optional profile counters use the browser timer.
    define: { 'performance.now': 'Date.now' }, lineLimit: 1000,
    platform: 'neutral', target: 'es2020', legalComments: 'none', charset: 'ascii',
    banner: { js: '/*! @box2d/core ' + version + ' | https://github.com/lusito/box2d.ts\nPolySpecs changes: directional contact impulses, slider limits, discrete contacts, per-world motion limits, profiling clock.\n' + license + '*/' }
});
const js = outputFiles[0].text;
if (/\b(?:require|eval|Function)\s*\(/.test(js)) throw Error('Dynamic code in physics bundle');
await writeFile(new URL('Runtime~/boxCore.js', bridge), js);
console.log('Box2D', version, Buffer.byteLength(js), 'bytes');
