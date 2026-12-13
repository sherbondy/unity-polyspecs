import {play,polyMath} from './runtime.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const {vec,v,v3,len,scale,axisAngle,dot,sub}=polyMath();
const fixture=JSON.parse(readFileSync(new URL('../Validation/Fixtures/contours/reference.json',import.meta.url),'utf8'));
export function contours(){
    const {state:s,script,logs,tick}=play('../Validation/Fixtures/contours');
    tick();assert.equal(script('ContourProbe').passes,fixture.passes);assert.deepEqual(logs,['Compound contours PASS']);
    const types={},diffs=[];
    for(const row of fixture.rows){
        const n=s.find('Path '+row.i),raw=n.shapes[0],p=vec(row.point),near=vec(row.near);
        const entry=types[raw.kind]??={count:0,ray:0,point:0,circle:0,box:0,maxPointError:0,maxDistanceError:0,minNormal:1};
        const b=s.physics.shape(n,raw),o=vec(row.origin),dir=vec(row.dir);
        const hit=s.physics.cast({origin:o,direction:dir},6,1<<26,0,true,-Infinity,Infinity,[b])[0];
        const inside=s.physics.overlapPoint(n,raw,p);
        const test=(size,q)=>s.physics.overlap(p,size,1<<26,0,true,-Infinity,Infinity,q).includes(raw.component);
        const err=len(sub(s.physics.closest(b,p),near));
        entry.count++;entry.maxPointError=Math.max(entry.maxPointError,err);
        if(row.inside!==inside){entry.point++;diffs.push(['point',row.i,p,inside])}
        if(test(row.radius)!==row.circle){entry.circle++;diffs.push(['circle',row.i,err,len(sub(p,near))-row.radius,row.circle])}
        if(test(scale(v3(vec(row.size)),.5),axisAngle(row.spin,v(0,0,1)))!==row.box){entry.box++;diffs.push(['box',row.i,row.box])}
        if(!!hit!==(row.distance>=0)){entry.ray++;diffs.push(['ray',row.i,hit?.distance,row.distance])}
        if(hit&&row.distance>=0){
            entry.maxDistanceError=Math.max(entry.maxDistanceError,Math.abs(row.distance-hit.distance));
            entry.minNormal=Math.min(entry.minNormal,dot(hit.normal,vec(row.normal)));
        }
    }
    return {rows:fixture.rows.length,assertions:fixture.passes,types,diffs};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
    const data=contours();
    console.table(data.types);
    if(data.diffs.length)console.log(data.diffs.slice(0,7));
    if(process.argv.includes('--write'))writeFileSync('Validation/contours.json',JSON.stringify(data,null,2)+'\n');
}
