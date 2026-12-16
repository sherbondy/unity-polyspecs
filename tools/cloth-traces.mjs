// Compare the actual buffers returned by Lens Studio after rendering, with a
// separate macOS player build. The two observers never load each other's data.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {brotliCompressSync,brotliDecompressSync,constants} from 'node:zlib';
import {requireComparison} from './simulator-receipt.mjs';

const rates=['30','50','60','90','api'];
const frames=110, vertices=143, sheets=6, values=490;
const names=['wind','vertical capsule','two rotating capsules','tapered sphere pair','gravity','limited travel and mass'];
const hash=data=>createHash('sha256').update(data).digest('hex');
const read=name=>readFileSync(new URL('../'+name,import.meta.url));
const dir=new URL('../Validation/Fixtures/cloth/',import.meta.url);
const pkg='Playground/Packages/com.polyspecs.bridge/';
const precision=x=>+x.toFixed(7);
const grid=(j,k)=>[.07*(j%13-6),.07*(5-Math.floor(j/13)),0][k];
const length=(rate,i)=>rate==='api'?4*(1+3*vertices+(i===frames?values:0)):2*3*2*sheets*vertices;
const vector=(a,b,c)=>Math.hypot(a,b,c);
const tight=(x,y,eps=1e-6)=>assert(Math.abs(x-y)<=eps,'Unexpected value '+x+' vs '+y);
const boundary=1000*Math.sqrt(3)/(2*32767);
const total=frames*vertices;
const tag=rate=>rate==='api'?'Cloth components | 490 values, 110 frames, 15730 vertices sampled':
    'Cloth '+rate+' Hz, 110 frames, 6 visible meshes, 94380 positions and normals sampled';
export const clothMarker=tag;

export function clothBlocks(rate,lines){
    assert(rates.includes(rate));
    const data=lines.filter(s=>s.startsWith('Fabric '));
    const output=[];
    let cursor=0;
    for(let i=1;i<=frames;i++){
        const size=length(rate,i);
        for(let offset=0;offset<size;offset+=384){
            const entry=data[cursor++];
            const head='Fabric '+i+' '+offset+' ';
            assert(entry?.startsWith(head),'Incomplete or repeated readback '+i+' '+offset);
            const encoded=entry.slice(head.length);
            const part=Buffer.from(encoded,'base64');
            assert.equal(part.length,Math.min(384,size-offset));
            assert.equal(part.toString('base64'),encoded);
            output.push(part);
        }
    }
    assert.equal(cursor,data.length);
    return Buffer.concat(output);
}

function reader(buffer){
    let p=0;
    return {
        byte:()=>buffer.readUInt8(p++),
        int:()=>buffer.readUInt32LE((p+=4)-4),
        number(){
            const n=buffer.readFloatLE((p+=4)-4);
            assert(Number.isFinite(n),'Non-finite player or API value');
            return n;
        },
        packed:()=>buffer.readInt16LE((p+=2)-2)/32767,
        end:()=>assert.equal(p,buffer.length,'Trailing data in cloth record')
    };
}
function settings(unity,sim){
    let off=0,peak=0,sum=0,restarted=false;
    for(let i=1;i<=frames;i++){
        assert.equal(unity.int(),i);
        const enabled=unity.byte();
        assert(enabled===0||enabled===1);
        assert.equal(sim.number(),enabled);
        if(!enabled)off++;
        else if(off)restarted=true;
        assert.equal(unity.int(),vertices);
        const difference=()=>unity.number()-sim.number();
        for(let j=0;j<vertices;j++){
            const d=1000*vector(difference(),difference(),difference());
            peak=Math.max(peak,d);
            sum+=d;
        }
    }
    assert(restarted&&peak<1);
    assert.equal(unity.int(),values);
    let error=0;
    for(let j=0;j<values;j++)error=Math.max(error,Math.abs(unity.number()-sim.number()));
    assert(error<1e-6);
    return {frames,values,positions:total,disabledFrames:off,peakValueError:error,peakMm:precision(peak),meanMm:precision(sum/total)};
}
function sheet(unity,id){
    // The observer's index order is valid only for this unseamed, regular
    // grid. Verify all source vertices, topology and limits before comparing.
    assert.equal(unity.int(),vertices);
    for(let j=0;j<vertices;j++)for(let k=0;k<3;k++)tight(unity.number(),grid(j,k));
    assert.equal(unity.int(),720);
    for(let y=0;y<10;y++)for(let x=0;x<12;x++){
        const p=13*y+x;
        for(const i of [p,p+1,p+13,p+13,p+1,p+14])assert.equal(unity.int(),i);
    }
    assert.equal(unity.int(),vertices);
    for(let j=0;j<vertices;j++)for(let k=0;k<3;k++)tight(unity.number(),grid(j,k));
    assert.equal(unity.int(),vertices);
    for(let j=0;j<vertices;j++){
        tight(unity.number(),j<13?0:id===5?.22:.95);
        assert.equal(unity.number(),Math.fround(3.4028234663852886e38));
    }
    return {name:names[id],positions:total,normals:total,pins:13,peakMm:0,meanMm:0,peakDegrees:0,meanDegrees:0,
        maxMotionMm:0,peakFrame:0,peakVertex:0};
}
function motion(unity,sim,rate,onPosition){
    assert.equal(unity.int(),0x434c5448);
    assert.equal(unity.int(),sheets);
    assert.equal(unity.int(),frames);
    const rows=names.map((_,i)=>sheet(unity,i));
    for(let i=1;i<=frames;i++){
        assert.equal(unity.int(),i-1);
        tight(unity.number(),1/Number(rate),1e-7);
        const phase=Math.max(0,i-11)*.01*Math.PI;
        for(const [id,row] of rows.entries()){
            assert.equal(unity.int(),i);
            for(let b=0;b<2;b++){
                const second=b&&(id===2||id===3||id===5);
                const swing=Math.sin(2*phase);
                tight(unity.number(),second?.22+.06*swing:-.11+.17*swing);
                tight(unity.number(),second?.055-.08*swing:-.065+.04*swing);
                tight(unity.number(),second?.19-.28*Math.sin(phase):-.17+.33*Math.sin(phase));
                tight(Math.hypot(unity.number(),unity.number(),unity.number(),unity.number()),1);
            }
            assert.equal(unity.int(),vertices);
            for(let j=0;j<vertices;j++){
                const x=unity.number(),y=unity.number(),z=unity.number();
                const a=sim.packed(),b=sim.packed(),c=sim.packed();
                onPosition?.(id,i-1,j,x,y,z,a,b,c);
                const d=1000*vector(x-a,y-b,z-c);
                const move=1000*vector(x-grid(j,0),y-grid(j,1),z);
                if(j<13)assert(move<.01&&d<=boundary+.001,'Pin drift');
                row.maxMotionMm=Math.max(row.maxMotionMm,move);
                row.meanMm+=d;
                if(d>row.peakMm){row.peakMm=d;row.peakFrame=i;row.peakVertex=j}
            }
            assert.equal(unity.int(),vertices);
            for(let j=0;j<vertices;j++){
                const x=unity.number(),y=unity.number(),z=unity.number();
                const a=sim.packed(),b=sim.packed(),c=sim.packed();
                const u=vector(x,y,z),v=vector(a,b,c);
                tight(u,1,.001);tight(v,1,.001);
                const angle=Math.acos(Math.min(1,Math.max(-1,(x*a+y*b+z*c)/(u*v))))*180/Math.PI;
                row.peakDegrees=Math.max(row.peakDegrees,angle);
                row.meanDegrees+=angle;
            }
        }
    }
    for(const row of rows){
        row.meanMm/=total;
        row.meanDegrees/=total;
        for(const key of ['peakMm','meanMm','peakDegrees','meanDegrees','maxMotionMm'])row[key]=precision(row[key]);
        assert(row.maxMotionMm>0&&row.peakDegrees<5&&row.peakMm+boundary<10,'Mesh drift '+JSON.stringify(row));
    }
    return {frames,positions:sheets*total,normals:sheets*total,quantizationMm:Math.ceil(1e7*boundary)/1e7,rows};
}
export function compareCloth(rate,reference,measured){
    assert(rates.includes(rate));
    const unity=reader(reference),sim=reader(measured);
    const data=rate==='api'?settings(unity,sim):motion(unity,sim,rate);
    unity.end();sim.end();
    return {rate,referenceSha256:hash(reference),readbackSha256:hash(measured),...data};
}

// Keep the central benchmark and the API trial replayable in a clean checkout.
// Other frame rates retain per-sheet aggregates, both input hashes and the
// same reproducible observers, without uploading every full-size capture.
function sourceHashes(rate){
    const source=['Editor/ClothPlayer.cs','Editor/ClothTrials.cs','Runtime/ClothMotion.cs',
        'Runtime/ClothCapture.cs','Interop/ClothTrace.js'];
    if(rate==='api')source.push('Editor/ClothSettingsPlayer.cs','Runtime/ClothApiTrial.cs',
        'Runtime/ClothApiCapture.cs','Interop/ClothApiTrace.js');
    const files=source.map(f=>'Validation/'+f);
    for(const file of ['Editor/ClothCompiler.cs','Runtime~/cloth.js','Native~/cloth/solver.cpp',
        'Native~/cloth/binding.cpp','Native~/prebuilt/libpolyspecscloth.so',
        'Native~/prebuilt/libpolyspecscloth.dylib','Tools~/nvcloth-LICENSE.txt'])files.push(pkg+file);
    return Object.fromEntries(files.map(path=>[path,hash(read(path))]));
}
function recorded(proof,rate){
    assert(rates.includes(rate));
    requireComparison(proof,'cloth-'+rate,'fabric');
    assert.deepEqual(proof.diagnostics,['PS003']);
    assert.equal(proof.meshCount,1);assert.equal(proof.triangles,240);
    assert.equal(proof.objects,rate==='api'?23:22);
    assert.equal(proof.scripts,rate==='api'?7:6);
    assert.equal(proof.methods,rate==='api'?10:2);
    assert(proof.nativeBytes>read(pkg+'Native~/prebuilt/libpolyspecscloth.so').length);
    assert.equal(proof.checkpoints.filter(x=>x===tag(rate)).length,1);
    const prefix=rate==='api'?'FabricApi':'Sheets';
    assert(proof.checkpoints.includes(prefix+' ready | '+proof.objects+' objects | 1 meshes | '+proof.methods+' methods | NDK'));
}
const retained=rate=>rate==='50'||rate==='api';
function archive(rate,reference,measured){
    if(!retained(rate))return;
    mkdirSync(dir,{recursive:true});
    const file=new URL(rate+'.br',dir);
    const raw=Buffer.concat([reference,measured]);
    const compressed=brotliCompressSync(raw,{params:{[constants.BROTLI_PARAM_QUALITY]:5}});
    assert(brotliDecompressSync(compressed).equals(raw));
    writeFileSync(file,compressed);
}
export function replayCloth(rate){
    assert(retained(rate));
    const bytes=brotliDecompressSync(readFileSync(new URL(rate+'.br',dir)),{maxOutputLength:3600000});
    const n=length(rate,1)*(frames-1)+length(rate,frames);
    return [bytes.subarray(0,-n),bytes.subarray(-n)];
}
function checkResult(rate,c){
    assert.equal(c.frames,frames);
    assert.equal(c.rate,rate);
    for(const s of [c.referenceSha256,c.readbackSha256])assert.match(s,/^[a-f0-9]{64}$/);
    assert.notEqual(c.referenceSha256,c.readbackSha256);
    assert.equal(c.positions,total*(rate==='api'?1:sheets));
    if(rate==='api'){
        assert.equal(c.values,values);
        assert.equal(c.disabledFrames,17);
        assert(c.peakValueError>=0&&c.peakValueError<1e-6);
        assert(c.peakMm>=c.meanMm&&c.meanMm>=0&&c.peakMm<1);
        return;
    }
    assert.equal(c.normals,c.positions);
    assert.equal(c.rows.length,sheets);
    assert.equal(c.quantizationMm,Math.ceil(1e7*boundary)/1e7);
    for(const [i,row] of c.rows.entries()){
        assert.equal(row.name,names[i]);
        assert.equal(row.positions,total);assert.equal(row.normals,total);assert.equal(row.pins,13);
        assert(Number.isInteger(row.peakFrame)&&row.peakFrame>=1&&row.peakFrame<=frames);
        assert(Number.isInteger(row.peakVertex)&&row.peakVertex>=0&&row.peakVertex<vertices);
        assert(row.meanMm>=0&&row.peakMm>=row.meanMm&&row.peakMm+c.quantizationMm<10);
        assert(row.meanDegrees>=0&&row.peakDegrees>=row.meanDegrees&&row.peakDegrees<5);
        assert(row.maxMotionMm>(i===4?20:200)&&row.maxMotionMm<1000);
    }
}
export function confirmCloth(proof,rate){
    recorded(proof,rate);
    const c=proof.cloth;
    assert.deepEqual(proof.sources,sourceHashes(rate));
    checkResult(rate,c);
    if(retained(rate))assert.deepEqual(c,compareCloth(rate,...replayCloth(rate)));
}
// Feed the documentation viewer only from the verified pair of captures.
// One small file per sheet. Preserve Unity float bits and the exact signed
// Simulator readback so the viewer can recompute its own distances.
export function clothFrames(proof){
    confirmCloth(proof,'50');
    const [unity,sim]=replayCloth('50').map(reader);
    const output=names.map(()=>Buffer.alloc(18*total));
    const data=motion(unity,sim,'50',(sheet,frame,j,x,y,z,a,b,c)=>{
        const file=output[sheet];
        let at=18*(frame*vertices+j);
        for(const f of [x,y,z])at=file.writeFloatLE(f,at);
        for(const f of [a,b,c])at=file.writeInt16LE(Math.round(f*32767),at);
    });
    unity.end();sim.end();
    assert.deepEqual(data.rows,proof.cloth.rows);
    return output;
}
export function captureCloth(proof,lines,parent){
    const rate=proof.label.slice(6);
    const api=rate==='api';
    assert(rates.includes(rate));
    const readLocal=name=>readFileSync(join(parent,name));
    const record=readLocal('reference.txt').toString().trim();
    const message=api?'Cloth commands | '+proof.unity+' | Metal | 490 samples':
        'Cloth reference | '+proof.unity+' | Metal | 6 sheets';
    assert.equal(record,message+' | 110 frames | 0 errors');
    assert.equal(lines.filter(s=>s===tag(rate)).length,1);
    proof.checkpoints.push(tag(rate));
    recorded(proof,rate);
    const bridge=readLocal('Project/Assets/Bridge.js').toString();
    const observer=read('Validation/Interop/'+(api?'ClothApiTrace':'ClothTrace')+'.js').toString().trim();
    assert(bridge.includes(api?observer:observer.replace('const fps=50;','const fps='+rate+';')));
    assert(bridge.includes(read(pkg+'Runtime~/cloth.js').toString().trim()));
    assert(readLocal('Licenses.txt').toString().includes(read(pkg+'Tools~/nvcloth-LICENSE.txt').toString().trim()));
    for(const end of ['so','dylib']){
        const name='libpolyspecscloth.'+end;
        assert(readLocal('Project/Assets/NativeModules/'+name).equals(read(pkg+'Native~/prebuilt/'+name)));
    }
    const scene=JSON.parse(readLocal('scene.json'));
    const entries=scene.nodes.filter(n=>n.cloth);
    assert.deepEqual(entries.map(n=>n.name),names.map((_,i)=>'Sheet '+i));
    assert.deepEqual(entries.map(n=>n.cloth.capsules.length),[0,1,2,0,0,2]);
    assert.deepEqual(entries.map(n=>n.cloth.spheres.length),[0,0,0,1,0,0]);
    assert(entries.every(n=>n.cloth.count===vertices&&n.cloth.faces===240&&n.cloth.enabled));
    assert.equal(entries[5].cloth.collisionMassScale,.25);
    const reference=readLocal('reference.bin'),measured=clothBlocks(rate,lines);
    proof.cloth=compareCloth(rate,reference,measured);
    checkResult(rate,proof.cloth);
    proof.sources=sourceHashes(rate);
    archive(rate,reference,measured);
    confirmCloth(proof,rate);
}
