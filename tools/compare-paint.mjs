// Local comparison for a private UI Toolkit panel. This rasterizes the
// signed export's triangle stream, not a photograph or a headset frame.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {fromProject} from './runtime.mjs';

const base=resolve('.work/SampleLab/Builds');
const dir=readFileSync(resolve(base,'latest-paint.txt'),'utf8').trim();
assert.equal(resolve(dir,'..'),base);
const read=f=>readFileSync(resolve(dir,f));
const report=JSON.parse(read('report.json')),ref=JSON.parse(read('reference.json'));
assert(report.accepted&&report.signatureVerified&&report.packageBytes<25000000);
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
assert.equal(hash(read('PolySpecs.spk')),report.sha256);
assert.equal(ref.length,150);

const W=960,H=540,scale=6;
const linear=v=>v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4);
const srgb=v=>v<=.0031308?12.92*v:1.055*Math.pow(v,1/2.4)-.055;
const fixed=n=>Number(n.toFixed(5));

function compare(driver,num){
    const source=read('frame-'+num+'.rgba');
    assert.equal(source.length,W*H*4);
    const pixels=new Float32Array(W*H*scale*scale*3);
    function rect(e){
        const {x,y,width:w,height:h}=e.bounds,c=e.node.parts[0].color;
        if(!c.a)return;
        assert.equal(c.a,1);
        const rgb=[linear(c.r),linear(c.g),linear(c.b)];
        for(let j=y*scale;j<(y+h)*scale;j++)for(let i=x*scale;i<(x+w)*scale;i++){
            const k=(i+j*W*scale)*3;
            pixels[k]=rgb[0];pixels[k+1]=rgb[1];pixels[k+2]=rgb[2];
        }
    }
    function paint(e){
        if(!e.panel)return;
        rect(e);
        for(const layer of e.paint?.nodes||[]){
            const {vertices:v,indices}=layer.parts[0].picture;
            const bounds=e.bounds,ox=bounds.x+bounds.width/2,oy=bounds.y+bounds.height/2;
            const triangle=i=>({x:(ox+v[i*12])*scale,y:(oy-v[i*12+1])*scale});
            const edge=(a,b,p,q)=>(b.x-a.x)*(q-a.y)-(b.y-a.y)*(p-a.x);
            for(let i=0;i<indices.length;i+=3){
                const a=triangle(indices[i]),b=triangle(indices[i+1]),c=triangle(indices[i+2]);
                const area=edge(a,b,c.x,c.y);
                assert(area>0,'winding');
                const loX=Math.max(0,Math.floor(Math.min(a.x,b.x,c.x))),hiX=Math.min(W*scale,Math.ceil(Math.max(a.x,b.x,c.x)));
                const loY=Math.max(0,Math.floor(Math.min(a.y,b.y,c.y))),hiY=Math.min(H*scale,Math.ceil(Math.max(a.y,b.y,c.y)));
                const k=indices[i]*12;
                const alpha=v[k+11]*layer.parts[0].color.a;
                const r=linear(v[k+8])*alpha,g=linear(v[k+9])*alpha,blue=linear(v[k+10])*alpha;
                for(let y=loY;y<hiY;y++)for(let x=loX;x<hiX;x++){
                    const p=x+.5,q=y+.5;
                    if(edge(a,b,p,q)<0||edge(b,c,p,q)<0||edge(c,a,p,q)<0)continue;
                    const t=(y*W*scale+x)*3;
                    pixels[t]=r+pixels[t]*(1-alpha);
                    pixels[t+1]=g+pixels[t+1]*(1-alpha);
                    pixels[t+2]=blue+pixels[t+2]*(1-alpha);
                }
            }
        }
    }
    rect(driver.graph.parent);
    paint(driver.graph);
    paint(driver.shape);
    // Measure the two occupied rectangles independently to avoid rewarding
    // empty space. Include antialiased edges in the error.
    function region(top,h){
        let sum=0,inside=0,either=0;
        for(let y=top;y<top+h;y++)for(let x=60;x<900;x++){
            let ours=0,theirs=0;
            for(let channel=0;channel<3;channel++){
                let value=0;
                for(let j=0;j<scale;j++)for(let i=0;i<scale;i++)
                    value+=pixels[((y*scale+j)*W*scale+x*scale+i)*3+channel];
                const actual=srgb(value/(scale*scale))*255;
                const expected=source[((H-1-y)*W+x)*4+channel];
                sum+=Math.abs(actual-expected);
                ours=Math.max(ours,actual);theirs=Math.max(theirs,expected);
            }
            if(ours>100||theirs>100)either++;
            if(ours>100&&theirs>100)inside++;
        }
        return {meanByteError:fixed(sum/(h*840*3)),inkOverlap:either?fixed(inside/either):null,unionPixels:either};
    }
    return {frame:num,shapes:region(36,246),graph:region(312,184)};
}
const frames=[];
function run(schedule){
    const {tick,script}=fromProject(resolve(dir,'Project'));
    const d=script('PanelInkDriver');
    for(let i=0;i<ref.length;i++){
        tick(1,1/schedule[i%schedule.length]);
        const r=ref[i],g=d.graph,b=g.bounds;
        assert.equal(d.phase,r.phase);assert.equal(d.cursor,r.cursor);
        assert.equal(g.m_Count,r.count);
        assert.equal(g.m_Count?g.m_Samples[(120+g.m_Head-1)%120]:0,r.latest);
        assert.deepEqual([b.x,b.y,b.width,b.height],r.graph);
        assert.equal(d.shape.panel?d.shape.bounds.width:0,r.width);
        if(schedule[0]===60&&[1,6,34,46,150].includes(r.phase))frames.push(compare(d,r.phase));
    }
    assert.equal(d.paints,6);
    return {hz:schedule,frames:ref.length,callbacks:d.paints};
}
const schedules=[[30],[60],[120],[15,90,20,72]].map(run);
console.log(frames);
assert.equal(frames.length,5);
for(const frame of frames){
    const blank=frame.frame===34||frame.frame===46;
    assert.equal(frame.shapes.unionPixels===0,blank,'panels must disappear after unsubscribe and detach');
    if(!blank)assert(frame.shapes.inkOverlap>.99&&frame.shapes.unionPixels>60000);
    assert(frame.graph.inkOverlap>.98&&frame.graph.unionPixels>=1600);
    assert(frame.shapes.meanByteError<1.5&&frame.graph.meanByteError<3);
}
const summary={unity:report.unity,runner:'Unity panel render texture and standalone triangle stream',
    packageSha256:report.sha256,scriptSha256:hash(read('Project/Assets/Bridge.js')),
    schedules,scale,width:W,height:H,frames};
if(process.argv.includes('--write'))writeFileSync('Validation/painting.json',JSON.stringify(summary,null,2)+'\n');
