// Build a self-contained Lens module from the exact dependency in package-lock.json.
import { build } from 'esbuild';
import { planarFloat } from './planar-float.mjs';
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
function manifold(js) {
    // The circle dispatch entry accepts capsule fixtures. Keep the standard
    // warm starting, sensors, event order and two-phase solver intact.
    const line='this.Evaluate(this.m_manifold, xfA, xfB);';
    if(js.split(line).length!==2)throw Error('Review contact layout');
    return js.replace(line,`
        const first=this.GetShapeA(),second=this.GetShapeB();
        const custom=first.polyContact||second.polyContact;
        if(custom)custom(this.m_manifold,first,xfA,second,xfB);
        else `+line);
}
// Unity tests a stationary box face in the moving box's local coordinates,
// then clips in world coordinates. Rounding the final gap alone loses a
// contact at some translations. Reproduce both float32 decisions near the
// contact boundary. Leave rotated boxes, other pairs, the manifold geometry
// and all contact impulses to Box2D.
function axisFace(base,lo,hi,moving,first,last,radius){
    const f=Math.fround;
    // Test both sides of the interval. The normal can have either sign.
    const left=f(f(base)+f(lo)),right=f(f(base)+f(hi));
    const x=f(moving),a=f(first),b=f(last);
    return f(f(x-right)+a)<=radius&&f(f(x+a)-right)<=radius&&
        f(f(left-x)-b)<=radius&&f(left-f(x+b))<=radius;
}
function axisContact(a,xf,b,yf){
    if(!a.polyBoxBody||!b.polyBoxBody||xf.q.c!==1||yf.q.c!==1||xf.q.s||yf.q.s)return null;
    const t=a.polyBoxBody.GetType(),u=b.polyBoxBody.GetType();
    if(t===2&&u===0)return axisContact(b,yf,a,xf);
    if(t!==0||u!==2)return null;
    const l=a.m_vertices[0],h=a.m_vertices[2],p=b.m_vertices[0],q=b.m_vertices[2];
    const r=Math.fround(Math.fround(a.m_radius)+Math.fround(b.m_radius));
    return axisFace(xf.p.x,l.x,h.x,yf.p.x,p.x,q.x,r)&&axisFace(xf.p.y,l.y,h.y,yf.p.y,p.y,q.y,r);
}
function polygonContacts(js){
    const lines=[
        // When polygon B supplies the reference face, swap both features
        // atomically. Overwriting A first aliases the IDs of distinct points
        // and reuses the wrong impulse the next time the pair is solved.
        [`cf.indexA = cf.indexB;
                cf.indexB = cf.indexA;
                cf.typeA = cf.typeB;
                cf.typeB = cf.typeA;`,`
                const { indexA, typeA } = cf;
                cf.indexA = cf.indexB;
                cf.indexB = indexA;
                cf.typeA = cf.typeB;
                cf.typeB = typeA;`],
        ['if (separationA > totalRadius) {',
            'const tested = polyA.polyBoxBody && polyB.polyBoxBody && Math.abs(separationA-totalRadius)<0.00001 ? '+
            'axisContact(polyA,xfA,polyB,xfB) : null;'+
            'if (tested===false || (tested===null && separationA > totalRadius)) {'],
        ['if (separationB > totalRadius) {','if (tested===null && separationB > totalRadius) {'],
        ['if (separation <= totalRadius) {','if (tested===true || separation <= totalRadius) {']
    ];
    for(const [needle,code] of lines){
        if(js.split(needle).length!==2)throw Error('Review polygon contact layout');
        js=js.replace(needle,code);
    }
    return js+'\n'+axisFace+'\n'+axisContact+'\n';
}
function parameters(js,step,fields,expected){
    let count=0;
    for(const [name,key] of Object.entries(fields)){
        const token='b2_common_1.b2_'+name;
        js=js.replaceAll(token,()=>{count++;return step+'.config.'+key});
    }
    if(count!==expected)throw Error('Review solver parameters '+Object.keys(fields)+' '+count);
    return js;
}
function contacts(js) {
    js=parameters(js,'this.m_step',{baumgarte:'correction',toiBaumgarte:'toiCorrection',maxLinearCorrection:'maxLinear'},4);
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
function hinges(js) {
    js=parameters(js,'data.step',{maxAngularCorrection:'maxAngular'},4);
    // Disabling useConnectedAnchor retains just the angular rows of the
    // constraint. Motors and limits must still iterate alongside contacts.
    let changes = 0;
    js = js.replace(/\/\/ Solve point-to-point constraint\.?\s*\{/g, () => {
        changes++;
        return 'if (!this.polyAngularOnly) {';
    });
    if (changes !== 2) throw Error('Review hinge layout ' + changes);
    return js;
}
function wheels(js) {
    // A WheelJoint2D spring is specified in Hz. Each step, use the
    // effective mass along the suspension, including both lever arms.
    let changes=0;
    js=js.replace(/if \(this\.m_stiffness > 0 && invMass > 0\) \{/,line=>{
        changes++;
        return 'this.m_stiffness=this.polyOmega*this.polyOmega*this.m_axialMass;'+
            'this.m_damping=2*this.polyRatio*this.polyOmega*this.m_axialMass;'+line;
    });
    if(changes!==1)throw Error('Review suspension layout '+changes);
    return js;
}
function adjacent(js) {
    // Unity edges are two-sided. Use the adjacent Voronoi regions without
    // activating Box2D's back-face rejection. Test only the endpoint that
    // owns the candidate normal. Reverse convexity on the other face.
    let changes=0;
    js=js.replace(/if \(edgeA\.m_oneSided\) \{/g,()=>{
        changes++;
        return 'if (edgeA.m_oneSided || edgeA.poly'+(changes===1?'Before':'After')+') {';
    });
    js=js.replace(/if \(oneSided\) \{\s*\/\/ Smooth collision/,()=>{
        changes++;
        return 'if (oneSided || primaryAxis===polygonAxis && '+
            '(b2_math_1.b2Vec2.Dot(primaryAxis.normal, edge1) <= 0 ? edgeA.polyBefore : edgeA.polyAfter)) {';
    });
    js=js.replace(/(const convex[12] = )b2_math_1\.b2Vec2\.Cross/g,(_,prefix)=>{
        changes++;
        return prefix+'(b2_math_1.b2Vec2.Dot(primaryAxis.normal, normal1)<0?-1:1) * b2_math_1.b2Vec2.Cross';
    });
    if(changes!==5)throw Error('Review edge adjacency layout '+changes);
    return js;
}
// A compound rigid body can contribute more pairs than fit in a single
// continuous solve. Sort candidates before adding them to the contact
// graph. Sorting just the island misses the contacts dropped at its limit.
// Body edges are prepended, so the solver visits the resulting pairs in
// reverse registration order. Keep unrelated BVH pairs in their slots.
function compareFixture(a,b){
    if(a===b)return 0;
    const x=a.m_userData,y=b.m_userData;
    const groupA=a.m_body.m_type===0?0:x?.cell!=null?1:2;
    const groupB=b.m_body.m_type===0?0:y?.cell!=null?1:2;
    return groupA-groupB||
        (x?.source?.shape.source.proxyOrder||0)-(y?.source?.shape.source.proxyOrder||0)||
        (x?.cell||0)-(y?.cell||0)||
        (a.m_proxies[0]?.treeNode.id||0)-(b.m_proxies[0]?.treeNode.id||0);
}
function orderCompoundPairs(pairs,count){
    let slots,sorted,edges;
    for(let i=0;i<count;i++){
        const p=pairs[i],a=p[0].userData.fixture,b=p[1].userData.fixture;
        if(!a.m_body.polyCompound&&!b.m_body.polyCompound){
            // For two decomposed polygons, collision calculations are
            // sensitive to which local frame comes first. Orient the
            // pair by verified collider order without moving its slot.
            const xCell=a.m_userData,yCell=b.m_userData;
            if(xCell?.cell!=null&&yCell?.cell!=null&&a.m_shape.m_type===2&&b.m_shape.m_type===2){
                const left=xCell.source?.shape.source.proxyOrder,right=yCell.source?.shape.source.proxyOrder;
                if(left&&right&&left>right){const tmp=p[0];p[0]=p[1];p[1]=tmp}
                continue;
            }
            // Only sort newly discovered segments against the same
            // opposing fixture. New pairs do not displace existing
            // contacts on a reversal or reorder unrelated islands.
            const first=a.m_shape?.m_type===1&&a.m_body.m_type===0;
            if(!first&&(b.m_shape?.m_type!==1||b.m_body.m_type!==0))continue;
            const x=first?a:b,y=first?b:a;
            const d=x.m_userData;
            if(d?.cell==null||!d.source||y.m_userData?.cell!=null)continue;
            if(!edges)edges=new Map();
            let targets=edges.get(d.source);
            if(!targets)edges.set(d.source,targets=new Map());
            let entry=targets.get(y);
            if(!entry)targets.set(y,entry={indices:[],records:[]});
            entry.indices.push(i);entry.records.push({cell:d.cell,p});
            continue;
        }
        if(!slots){slots=[];sorted=[]}
        if(compareFixture(a,b)>0){
            const first=p[0];p[0]=p[1];p[1]=first;
        }
        slots.push(i);sorted.push(p);
    }
    if(edges)for(const t of edges.values())for(const {indices,records} of t.values()){
        if(indices.length<2)continue;
        records.sort((a,b)=>a.cell-b.cell);
        for(let j=0;j<indices.length;j++)pairs[indices[j]]=records[j].p;
    }
    if(!sorted||sorted.length<2)return;
    sorted.sort((a,b)=>compareFixture(a[0].userData.fixture,b[0].userData.fixture)||
        compareFixture(a[1].userData.fixture,b[1].userData.fixture));
    for(let i=0;i<slots.length;i++)pairs[slots[i]]=sorted[i];
}
function firstCompoundContact(candidate,prev){
    // Called only on exact time-of-impact ties, with the older contact
    // first. This is a scan of the contact list, not a sort comparator.
    if(!prev||candidate===prev)return false;
    let a=candidate.m_fixtureA,b=candidate.m_fixtureB,c=prev.m_fixtureA,d=prev.m_fixtureB;
    if(!(a.m_body.polyCompound||b.m_body.polyCompound)||
       !(c.m_body.polyCompound||d.m_body.polyCompound))return false;
    // The world prepends new contacts. If two simultaneous impacts
    // compete for a body, let its earlier registration win. Sorting
    // the fixtures alone loses the age of an existing contact.
    if(a.m_body===c.m_body||a.m_body===d.m_body||b.m_body===c.m_body||b.m_body===d.m_body)return true;
    if(compareFixture(a,b)>0){const f=a;a=b;b=f}
    if(compareFixture(c,d)>0){const f=c;c=d;d=f}
    return (compareFixture(a,c)||compareFixture(b,d))<0;
}
function broadPhase(js) {
    const marker='// Send pairs to caller';
    if(js.split(marker).length!==2)throw Error('Review Box2D proxy-pair loop');
    return js.replace(marker,'orderCompoundPairs(this.m_pairBuffer,this.m_pairCount);')+
        '\n'+compareFixture+'\n'+orderCompoundPairs+'\n';
}
function continuous(js) {
    const earliest='if (alpha < minAlpha) {';
    if(js.split(earliest).length!==2)throw Error('Review Box2D impact selection');
    js=js.replace(earliest,'if (alpha < minAlpha || (alpha===minAlpha && alpha<1 && firstCompoundContact(c,minContact))) {')+
        '\n'+compareFixture+'\n'+firstCompoundContact+'\n';
    const collide='this.m_contactManager.Collide();';
    if(js.split(collide).length!==2)throw Error('Review sub-step collision phase');
    js=js.replace(collide,'if (!step.config.reuseContacts) '+collide);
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
    js=parameters(js,'step',{linearSleepTolerance:'linearSleep',angularSleepTolerance:'angularSleep',timeToSleep:'sleepTime'},5);
    // World broad-phase updates can produce a different pair order after
    // a transform or BVH rebuild. Keep adjacent contacts from one compound
    // polygon pair in reverse creation order for the discrete island. Never
    // reorder the contact that determines a continuous time of impact.
    const marker='contactSolverDef.contacts = this.m_contacts;';
    if(js.split(marker).length!==3)throw Error('Review island contact order');
    let continuous=false;
    js=js.replaceAll(marker,()=>{
        // Preserve the primary impact. The remaining polygon cells still
        // enter the constraints in reverse registration order.
        const skip=continuous?1:0;
        continuous=true;
        return 'orderCells(this.m_contacts,this.m_contactCount,'+skip+');'+marker;
    });
    js+=`
// A moving edge or sharp corner supplies independent constraints. Keep
// the original pair lifetime only when rolling over a continuous seam.
function rolling(contacts,first,end,left){
    const side=left?'m_fixtureA':'m_fixtureB';
    const f=contacts[first][side],s=f.m_shape;
    if(s.m_type!==1||f.m_body.m_type!==0||
       contacts[first][left?'m_fixtureB':'m_fixtureA'].m_userData.cell!=null)return false;
    const x=s.m_vertex2.x-s.m_vertex1.x,y=s.m_vertex2.y-s.m_vertex1.y;
    for(let j=first+1;j<end;j++){
        const r=contacts[j][side],v=r.m_shape;
        if(v.m_type!==1||Math.abs(f.m_userData.cell-r.m_userData.cell)>1||
           x*(v.m_vertex2.x-v.m_vertex1.x)+y*(v.m_vertex2.y-v.m_vertex1.y)<=0)return false;
    }
    return true;
}
function orderCells(contacts,count,start) {
    for(let i=start;i<count;){
        const a=contacts[i].m_fixtureA.m_userData,b=contacts[i].m_fixtureB.m_userData;
        let end=i+1;
        if(a&&b&&(a.cell!=null||b.cell!=null)){
            while(end<count&&contacts[end].m_fixtureA.m_userData?.source===a.source&&
                contacts[end].m_fixtureB.m_userData?.source===b.source)end++;
            if(end>i+1&&!rolling(contacts,i,end,true)&&!rolling(contacts,i,end,false)){
                const sorted=contacts.slice(i,end).sort((x,y)=>
                    (y.m_fixtureA.m_userData.cell||0)-(x.m_fixtureA.m_userData.cell||0)||
                    (y.m_fixtureB.m_userData.cell||0)-(x.m_fixtureB.m_userData.cell||0));
                for(let j=i;j<end;j++)contacts[j]=sorted[j-i];
            }
        }
        i=end;
    }
}
`;
    let changes = 0;
    js = js.replace(/b2_common_1\.b2_max(Translation|Rotation)(Squared)?\b/g, (_, field, squared) => {
        changes++;
        const limit = 'this.m_bodies[i].poly' + field;
        return squared ? '(' + limit + '*' + limit + ')' : limit;
    });
    if (changes !== 8) throw Error('Review island integration layout ' + changes);
    // Project the affected velocity after each joint, including its warm
    // start. A final position clamp would suppress the anchor correction.
    // Unity integrates translation at float precision. A one-ulp change
    // determines whether a free-moving slider coasts to its stop or engages
    // the hard limit before applying the next velocity impulse.
    let translations=0;
    js=js.replace(/c\.AddScaled\(h, v\);/g,()=>{
        translations++;
        return 'const f=Math.fround;c.x=f(f(c.x)+f(f(h)*f(v.x)));c.y=f(f(c.y)+f(f(h)*f(v.y)));';
    });
    if(translations!==2)throw Error('Review translation integration '+translations);
    let jointUpdates=0;
    js=js.replace(/this\.m_joints\[([ij])\]\.(?:Init|Solve)VelocityConstraints\(solverData\);/g,(line,index)=>{
        jointUpdates++;
        const joint='this.m_joints['+index+']';
        return line+'\nprojectVelocity('+joint+'.GetBodyA(), solverData);'+
            '\nprojectVelocity('+joint+'.GetBodyB(), solverData);';
    });
    if(jointUpdates!==2)throw Error('Review joint loop layout '+jointUpdates);
    js+=`
function projectVelocity(body,data) {
    const mask=body.polyLinearLocks;
    if(!mask)return;
    const v=data.velocities[body.m_islandIndex].v;
    if(mask&1)v.x=0;
    if(mask&2)v.y=0;
}
`;
    return js;
}
// Expand a moving proxy by two displacements. A wider prediction
// registers a future pair too early on a change of direction. This changes
// the order of friction impulses at a seam, even with identical vertices.
function sweptBounds(js){
    const key='b2_common_1.b2_aabbMultiplier * displacement.';
    if(js.split(key).length!==3)throw Error('Review broad phase prediction');
    return js.replaceAll(key,'2 * displacement.');
}
// Preserve the C++ evaluation order for (vB + wB x rB) - vA - wA x rA.
// Subtracting two precomputed vectors loses the intermediate rounding.
function relativeVelocity(js) {
    const expression = /b2_math_1\.b2Vec2\.Subtract\(b2_math_1\.b2Vec2\.AddCrossScalarVec2\(vB, wB, (vcp|cp1|cp2)\.rB, b2_math_1\.b2Vec2\.s_t0\), b2_math_1\.b2Vec2\.AddCrossScalarVec2\(vA, wA, \1\.rA, b2_math_1\.b2Vec2\.s_t1\), (dv[12]?|b2_math_1\.b2Vec2\.s_t0)\)/g;
    let count=0;
    js=js.replace(expression,(_,point,out)=>{
        count++;
        return out+'.Set(vB.x-wB*'+point+'.rB.y-vA.x+wA*'+point+'.rA.y,'+
            'vB.y+wB*'+point+'.rB.x-vA.y-wA*'+point+'.rA.x)';
    });
    if(count!==5)throw Error('Review Box2D closing velocity');
    return js;
}
function motors(js) {
    let count=0;
    js=js.replace(/^ *b2_math_1\.b2Vec2\.Subtract\(b2_math_1\.b2Vec2\.Add\(cB.*this\.m_linearError\);/m,()=>{
        count++;
        return `
            this.m_linearError.x=cB.x+rB.x-cA.x-rA.x;
            this.m_linearError.y=cB.y+rB.y-cA.y-rA.y;`;
    });
    js=js.replace(/^ *b2_math_1\.b2Vec2\.AddScaled\(b2_math_1\.b2Vec2\.Subtract\(b2_math_1\.b2Vec2\.AddCrossScalarVec2\(vB.*this\.m_linearError, Cdot\);/m,()=>{
        count++;
        return `
            Cdot.x=vB.x-wB*this.m_rB.y-vA.x+wA*this.m_rA.y+inv_h*this.m_correctionFactor*this.m_linearError.x;
            Cdot.y=vB.y+wB*this.m_rB.x-vA.y-wA*this.m_rA.x+inv_h*this.m_correctionFactor*this.m_linearError.y;`;
    });
    if(count!==2)throw Error('Review Box2D motor constraints');
    return js;
}
// The native mouse joint damps angular velocity once per solver step.
// Scaling this factor by 60 * dt in the script port changes the torque
// response at Unity's default 50 Hz, particularly for off-centre grabs.
function mouseJoint(js) {
    const damping='wB *= Math.max(0, 1 - 0.02 * (60 * data.step.dt));';
    if(js.split(damping).length!==2)throw Error('Review target joint damping');
    return js.replace(damping,'wB *= 0.98;');
}
const changes = {
    mouse_joint:mouseJoint,
    dynamic_tree:sweptBounds, broad_phase:broadPhase, world:continuous, island:islands,
    prismatic_joint:sliders, revolute_joint:hinges, wheel_joint:wheels, motor_joint:motors,
    collide_edge:adjacent, collide_polygon:polygonContacts, contact:manifold,
    contact_solver:js=>relativeVelocity(contacts(js)),
};
const physics = {
    name: 'unity-physics2d',
    setup(b) {
        b.onLoad({filter: /b2_[a-z_]+\.js$/}, async ({path}) => {
            const js = await readFile(path, 'utf8');
            const name = path.match(/b2_([a-z_]+)\.js$/)[1];
            const adjusted = Object.hasOwn(changes,name) ? changes[name](js) : js;
            return { contents: planarFloat(adjusted,path), loader: 'js' };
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
    banner: { js: '/*! @box2d/core ' + version + ' | https://github.com/lusito/box2d.ts\nPolySpecs changes: directional contact impulses, joint velocity locks, target joint angular damping, angular-only hinges, slider limits, suspension mass, adjacent edges, axis-aligned box contact precision, capsule manifolds, edge registration and swept bounds, polygon fixture orientation, flipped contact IDs, float arithmetic, motor and contact evaluation order, secondary impact order, compound pair order, world settings and substeps, discrete contacts, per-world motion limits, profiling clock.\n' + license + '*/' }
});
const js = outputFiles[0].text;
if (/\b(?:require|eval|Function)\s*\(/.test(js)) throw Error('Dynamic code in physics bundle');
await writeFile(new URL('Runtime~/boxCore.js', bridge), js);
console.log('Box2D', version, Buffer.byteLength(js), 'bytes');
