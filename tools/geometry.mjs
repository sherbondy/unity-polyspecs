// Compare the exported narrow phase with Validation/Editor/GeometryTrials.cs.
import {readFileSync,writeFileSync} from 'node:fs';
import {polyMath,polyScene} from './runtime.mjs';
const path=process.argv.slice(2).find(v=>!v.startsWith('--'))||readFileSync('Playground/Builds/current-geometry.txt','utf8').trim();
const data=f=>JSON.parse(readFileSync(path+'/'+f,'utf8'));
const {rays,pairs}=data('rays.json');
const world=polyScene(data('scene.json'),[]);
const {vec,add,sub,len,dot}=polyMath();
const collider=i=>world.find('Shape '+i);
const asBox=n=>world.physics.shape(n,n.shapes[0]);
const types={};
const cases=[];
function stats(kind){
    return types[kind]??={rays:0,hitAgreement:0,maxDistanceError:0,maxPointError:0,minNormalAlignment:1,contacts:0,contactAgreement:0,maxDepthError:0};
}
for(const [i,start,direction,expected,normal,nearest] of rays){
    const node=collider(i),b=asBox(node);
    const hit=world.physics.cast({origin:vec(start),direction:vec(direction)},4,-1,0,b.d2,-Infinity,Infinity,[b])[0];
    const record=stats(b.source.kind);
    record.rays++;
    const error=len(sub(world.physics.closest(b,vec(start)),vec(nearest)));
    if(!!hit===(expected>=0)){
        record.hitAgreement++;
        if(hit){
            record.maxDistanceError=Math.max(record.maxDistanceError,Math.abs(hit.distance-expected));
            record.minNormalAlignment=Math.min(record.minNormalAlignment,dot(hit.normal,vec(normal)));
        }
    }else cases.push(['ray',i,expected,hit?.distance]);
    record.maxPointError=Math.max(record.maxPointError,error);
}
for(const [i,j,d,expected,depth] of pairs){
    const left=collider(i),right=collider(j),prior=right.p;
    right.p=add(left.p,vec(d));
    const a=asBox(left),b=asBox(right);
    const contact=world.physics.contact(a,b);
    right.p=prior;
    const record=stats(a.source.kind);
    record.contacts++;
    if(!!contact===expected)record.contactAgreement++;
    else cases.push(['pair',i,j,expected,depth,contact?.penetration]);
    if(expected&&contact)record.maxDepthError=Math.max(record.maxDepthError,Math.abs(contact.penetration-depth));
}
const totals={rays:rays.length,contacts:pairs.length,skin2D:world.doc.skin2D,disagreements:cases.length,types};
console.table(types);if(cases.length)console.log(cases.slice(0,6));
if(process.argv.includes('--write'))writeFileSync('Validation/geometry.json',JSON.stringify(totals,null,2)+'\n');
if(cases.length||Object.values(types).some(t=>t.maxDistanceError>.001||t.maxPointError>.0001||t.maxDepthError>.0001||t.minNormalAlignment<.999))
    process.exitCode=1;
