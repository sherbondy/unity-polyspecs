// Private checkout observations only. Keep meshes, maps and sample sources
// in the user's copy. A digest covers every tile identity and sprite name.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {join,resolve,basename} from 'node:path';
import {requireComparison} from './simulator-receipt.mjs';
import {readTrace} from './trace-blocks.mjs';
import {readUsage} from '../Playground/Packages/com.polyspecs.bridge/Tools~/api-usage.mjs';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const digest=value=>hash(JSON.stringify(value));
const text=file=>readFileSync(file,'utf8');
const published=file=>hash(readFileSync(join('Validation',file)));
const projects={
    patterns:{sample:'game-programming-patterns-demo',commit:'edbd64fd5635e567d99cf0cfd4f2f7f37ef9dc97',
        folder:'Assets/UnityTechnologies',files:177,onlyEditorGuards:3,
        code:'406d85586c93a8e4a3954743796b7c914e5924bb75623f4c03556500e16bae08',scenes:'b74d0c0fb31c33d41f45f42d15257f65fdf37f0390af784a2f4b731026362744'},
    tiles:{sample:'2d-techdemos',commit:'6593d544df2ea598e51f5cf1d7165d5ed42ceba7',
        folder:'Assets/Tilemap',files:18,onlyEditorGuards:0,
        code:'a3982d7730f71140f7379b525221c7b92ad4367b276e4b83cc8d01dd227428c9',scenes:'bed206cac7c618676661640a32ad5b4cacfbc480c728facaf66e3284a9b102a9'}
};
const cases={
    patterns:{marker:'Patterns | 34 presses, 65 actions, 2124 intervals PASS',intervals:2124,level:0,reader:'MenuRead.cs',trace:'PatternRoute.js',
        control:'3cc644e070c875e71956157a7de1895cb8182f48aefc097a567ea60537a99fd6'},
    bricktiles:{marker:'Board | 0 scene, 44 samples, 216 intervals PASS',intervals:216,level:0,reader:'TileGameControl.cs',trace:'TileReplay.js',
        control:'09d140cc6bd2a7dcef51a51a75a4753129fa8acba17850056cb136586f3638a5'},
    digtiles:{marker:'Board | 3 scene, 17 samples, 216 intervals PASS',intervals:216,level:3,reader:'TileGameControl.cs',trace:'TileReplay.js',
        control:'02c1a16ccae95c45eea8459f0feffe0cb8f87e943e582faa41edc8e24e7755f3'},
    tilepalette:{marker:'Board | 8 scene, 8 samples, 216 intervals PASS',intervals:216,level:8,reader:'TileGameControl.cs',trace:'TileReplay.js',
        control:'d2858db5b273044e67c467540925c7305e65d65c52a3653daffd680566446e49'},
    cascade:{marker:'Cascade | 180 frames, 8 tiles PASS',intervals:180,level:-1,reader:'TileClock.cs',trace:'TileClockTrace.js',
        control:'124102fcf97d22559958a6927b95ae4abca71a21a117eed40bf557770b0e76bd'}
};
function sources(s){
    const files=['Editor/ExampleTrials.cs','Runtime/'+s.reader,'Interop/'+s.trace];
    return Object.fromEntries(files.map(file=>[file,published(file)]));
}
function checkCheckout(project,dir,p,s){
    const scripts=readdirSync(join(project,p.folder),{recursive:true}).filter(file=>file.endsWith('.cs'))
        .map(file=>join(p.folder,file)).sort();
    assert.equal(scripts.length,p.files);
    assert.equal(hash(scripts.map(f=>f+' '+hash(readFileSync(join(project,f)))+'\n').join('')),p.code,'Example script checksum');
    assert.equal(hash(readFileSync(join(dir,'scenes.txt'))),p.scenes);
    for(const [file,sha] of Object.entries(sources(s))){
        const path=file.replace('Editor/','AgentScripts/').replace('Runtime/','Assets/').replace('Interop/','Inputs/');
        assert.equal(hash(readFileSync(join(project,path))),sha,path);
    }
}
export function periods(lines){
    const frames=[];
    for(const row of lines.filter(x=>x.startsWith('Periods '))){
        const values=row.slice(8).split(' ');
        assert(values.length>0&&values.length<=48);
        for(const x of values){
            assert.match(x,/^[1-9][0-9]{0,7}$/);
            frames.push(Number(x));
        }
    }
    return frames;
}
export function timing(values,count){
    assert.equal(values.length,count);
    assert(values.every(x=>Number.isSafeInteger(x)&&x>0&&x<100000000));
    const dt=values.slice().sort((a,b)=>a-b);
    return {intervals:count,fps:1e6*count/dt.reduce((a,b)=>a+b,0),
        p95:dt[Math.ceil(.95*dt.length)-1]/1000,worst:dt.at(-1)/1000,late:dt.filter(t=>t*30>1e6).length};
}
// Unity writes UTF-8 strings with a seven-bit encoded byte count.
function loadBoard(bytes,level){
    let at=0;
    const data=[];
    function int(){const v=bytes.readInt32LE(at);at+=4;return v}
    function number(){const v=bytes.readFloatLE(at);at+=4;assert(Number.isFinite(v));return v}
    function string(){
        let length=0,scale=1,value;
        do{
            assert(at<bytes.length&&scale<=2**28);
            value=bytes[at++];
            length+=scale*(value&127);
            scale*=128;
        }while(value&128);
        assert(at+length<=bytes.length);
        const name=bytes.subarray(at,at+length).toString();
        at+=length;
        return name;
    }
    while(at<bytes.length){
        const f=int(),state=level===0?Array.from({length:4},number):[int()],layers=[];
        const n=int();
        assert(n>=1&&n<=2);
        for(let i=0;i<n;i++){
            const name=string(),cells=[],count=int();
            assert(count>0&&count<=324);
            for(let j=0;j<count;j++)cells.push([int(),int(),int(),string(),string()]);
            layers.push([name,cells]);
        }
        data.push({f,state,layers});
    }
    assert.equal(at,bytes.length);
    return data;
}
function checkLayout(rows,level){
    const frames=Array.from({length:216},(_,i)=>i).filter(f=>!f||level===0&&!(f%5)||
        level===8&&f%30===11||level===3&&[5,8,14,47].includes(f%54));
    assert.deepEqual(rows.map(r=>r.f),frames);
    for(const {state,layers} of rows){
        assert.equal(state.length,level===0?4:1);
        assert.equal(layers.length,level===3?2:1);
        for(const [name,cells] of layers){
            assert(name&&cells.length&&cells.length<=324);
            let prev=-Infinity;
            for(const [x,y,z,tile,sprite] of cells){
                assert(Number.isInteger(x)&&Number.isInteger(y)&&z===0&&x>=-32&&x<=32&&y>=-32&&y<=32);
                const key=y*128+x;
                assert(key>prev&&tile&&typeof tile==='string'&&typeof sprite==='string');
                prev=key;
            }
        }
    }
}
function fromLines(lines){
    let parts=0;
    const track=JSON.parse(lines.filter(l=>l.startsWith('Tiles ')).map(l=>{
        const prefix='Tiles '+parts+++' ';
        assert(l.startsWith(prefix));
        return l.slice(prefix.length);
    }).join(''));
    const maps=new Map(),all=[];
    for(const [f,state,counts,changes] of track){
        assert.equal(counts.length,changes.length);
        const layers=changes.map(([name,items],index)=>{
            const cells=maps.get(name)??new Map(),delta=new Set();
            for(const item of items){
                const key=item.slice(0,3).join(',');
                assert(!delta.has(key));
                delta.add(key);
                if(item.length===3)assert(cells.delete(key));
                else {assert.equal(item.length,5);cells.set(key,item)}
            }
            assert.equal(cells.size,counts[index]);
            maps.set(name,cells);
            return [name,Array.from(cells.values()).sort((a,b)=>a[2]-b[2]||a[1]-b[1]||a[0]-b[0])];
        });
        all.push({f,state,layers});
    }
    return all;
}


// Each row keeps the frame, action state, layer name, count and a digest
// over the entire ordered list of coordinates, tile identities and sprites.
function compact(rows,level){
    checkLayout(rows,level);
    return rows.map(({f,state,layers})=>[f,state,layers.map(([name,cells])=>[name,cells.length,digest(cells)])]);
}
function checkTiles(q,s){
    const {reference:a,simulator:b}=q,level=s.level;
    assert.equal(a.length,b.length);
    const shots=({0:44,8:8,3:17})[level];
    assert.equal(a.length,shots);
    let cells=0,position=0,velocity=0;
    for(const [i,[frame,state,layers]] of a.entries()){
        const [tick,got,observed]=b[i];
        assert.equal(tick,frame);
        assert.deepEqual(observed,layers,'Tile coordinates, assets or sprites changed at '+frame);
        for(const [,n] of layers)cells+=n;
        assert.equal(got.length,state.length);
        assert(got.every(Number.isFinite));
        if(level===0){
            const delta=Math.hypot(state[0]-got[0],state[1]-got[1]);
            const speed=Math.hypot(state[2]-got[2],state[3]-got[3]);
            assert(delta<=.001&&speed<=.001,'Ball position or speed at '+frame);
            position=Math.max(position,delta);
            velocity=Math.max(velocity,speed);
        }else assert.deepEqual(got,state,'Palette or explosion at '+frame);
    }
    assert.equal(cells,({0:5495,8:16,3:9333})[level]);
    return {shots,cells,position,velocity};
}
function drawSamples(log,lines){
    const frames=log.trim().split(/\r?\n/).filter(l=>l.startsWith('Draw '));
    assert.equal(frames.length,180);
    const points=lines.filter(l=>l.startsWith('Locations '));
    assert.equal(points.length,1);
    const cells=points[0].slice(10).split(' ');
    assert.equal(cells.length,8);
    assert.equal(new Set(cells).size,8);
    const raw=Buffer.alloc(frames.length*cells.length*12);
    let offset=0;
    for(const [i,line] of frames.entries()){
        const f=line.split(' ');
        assert.equal(f.length,52);
        assert.deepEqual(f.slice(1,4),[String(i+1),String(i+1),'1']);
        for(let j=4;j<f.length;j+=6){
            assert.equal(f.slice(j,j+3).join(','),cells[(j-4)/6]);
            const [,sprite]=/^WaterfallTiles_(\d+)$/.exec(f[j+5])||[];
            assert(sprite&&Number.isInteger(+f[j+3])&&Number.isFinite(+f[j+4]));
            raw.writeInt32LE(+f[j+3],offset);
            raw.writeFloatLE(+f[j+4],offset+4);
            raw.writeInt32LE(Number(sprite),offset+8);
            offset+=12;
        }
    }
    return raw;
}
function checkClock(q){
    const records=[q.reference,q.simulator].map(data=>{
        const value=Buffer.from(data,'base64');
        assert.equal(value.length,180*8*12);
        assert.equal(value.toString('base64'),data);
        return value;
    });
    const [a,b]=records,seen=new Set();
    let seconds=0;
    for(let offset=0;offset<a.length;offset+=12){
        assert.equal(b.readInt32LE(offset),a.readInt32LE(offset),'Different animation frame');
        assert.equal(b.readInt32LE(offset+8),a.readInt32LE(offset+8),'Different sprite');
        seen.add(b.readInt32LE(offset+8));
        seconds=Math.max(seconds,Math.abs(a.readFloatLE(offset+4)-b.readFloatLE(offset+4)));
    }
    assert(seconds<=1e-5);
    assert.equal(seen.size,10);
    return {frames:180,cells:8,measurements:4320,seconds};
}

// Scene index, action, path topology, labels and status text compare
// literally. Position and color channels compare numerically.
function checkPatterns(q){
    const {reference:a,simulator:b,visits}=q;
    assert.equal(a.length,65);
    assert.equal(b.length,a.length);
    const order=[0,...[1,2,3,4,5,6,7,8,9,10].flatMap(n=>[n,0]),0,0,...[12,13,14,15,16].flatMap(n=>[n,0]),0];
    assert.equal(visits.length,34);
    for(const [index,row] of visits.entries()){
        const [step,total,scene,levels,buttons]=row;
        assert.deepEqual([step,total,scene,levels],[index,(index+1)*38-1,order[index],scene===0?1:2]);
        assert.equal(row.length,5);
        assert(Number.isSafeInteger(buttons)&&buttons>0);
    }
    let movement=0,health=0,numbers=0,strings=0,peak=0;
    for(let i=0;i<a.length;i++){
        const x=a[i].split('|'),y=b[i].split('|');
        assert.equal(x[0],String(i));
        assert.deepEqual(y.slice(0,3),x.slice(0,3));
        assert.equal(x.length,y.length);
        strings+=3;
        if(x[2]==='4')movement++;
        if(x[2]==='7'||x[2]==='8')health++;
        for(let j=3;j<x.length;j++){
            const pieces=x[j].split(/([,;])/),seen=y[j].split(/([,;])/);
            assert.equal(seen.length,pieces.length);
            for(const [k,want] of pieces.entries()){
                if(k%2||!Number.isFinite(+want)){
                    assert.equal(seen[k],want,'Text or path separator at action '+i);
                    if(!(k%2))strings++;
                    continue;
                }
                assert(/^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(seen[k]));
                const error=Math.abs(+want-Number(seen[k]));
                assert(error<=1e-5,'Action '+i+' field '+j+' difference '+error);
                peak=Math.max(peak,error);
                numbers++;
            }
        }
    }
    assert.deepEqual([movement,health,numbers,strings],[28,31,686,232]);
    return {presses:visits.length,actions:a.length,movement,health,numbers,strings,peak};
}

export function verifyExample(proof){
    const {label,comparison:q}=proof;
    assert(Object.hasOwn(cases,label));
    const s=cases[label],pattern=label==='patterns',clock=label==='cascade';
    requireComparison(proof,label,label,clock?'TileBase':'MonoBehaviour');
    assert.equal(proof.unity,'6000.7.1f1');
    assert.equal(proof.checkpoints.filter(line=>line===s.marker).length,1);
    assert.equal(proof.methods,proof.usage.emittedMethods);
    assert(proof.usage.entered>0&&proof.usage.entered<=proof.methods);
    assert(proof.usage.reached>0&&proof.usage.reached<=proof.usage.slots);
    assert.deepEqual(q.project,pattern?projects.patterns:projects.tiles);
    assert.deepEqual(q.sources,sources(s));
    assert.equal(q.player,'StandaloneOSX');
    assert.equal(digest(q.reference),s.control,'Different Unity control in '+label);
    if(clock)assert.deepEqual(q.entered,[
        'UnityEngine.Tilemaps.AnimatedTile::.ctor()',
        'UnityEngine.Tilemaps.AnimatedTile::GetTileAnimationData(UnityEngine.Vector3Int,UnityEngine.Tilemaps.ITilemap,UnityEngine.Tilemaps.TileAnimationData&)->System.Boolean',
        'UnityEngine.Tilemaps.AnimatedTile::GetTileData(UnityEngine.Vector3Int,UnityEngine.Tilemaps.ITilemap,UnityEngine.Tilemaps.TileData&)->System.Void'
    ]);
    const metrics=timing(q.microseconds,s.intervals);
    const values=pattern?checkPatterns(q):clock?checkClock(q):checkTiles(q,s);
    return {...values,timing:metrics};
}
export function captureExample(lines,proof,folder){
    const {label}=proof,s=cases[label];
    const pattern=label==='patterns',clock=label==='cascade';
    const dir=resolve(folder,'../..'),project=resolve(dir,'../..');
    assert.equal(basename(resolve(folder,'..')),label);
    assert.match(basename(dir),/^Examples-[a-f0-9]{32}$/);
    const provenance=pattern?projects.patterns:projects.tiles;
    checkCheckout(project,dir,provenance,s);
    const code=text(join(folder,'Assets/Bridge.js'));
    assert(code.includes(text('Validation/Interop/'+s.trace).trim()));
    const log=text(join(dir,clock?'clock.log':'player.log'));
    assert(!/Exception:|Error:|Assertion failed/.test(log));
    const q={sources:sources(s),project:provenance,player:'StandaloneOSX',microseconds:periods(lines)};
    if(pattern){
        q.reference=text(join(dir,'actions.log')).trim().split(/\r?\n/);
        assert.deepEqual(log.split(/\r?\n/).filter(l=>l.startsWith('Pattern ')).map(l=>l.slice(8)),q.reference);
        q.visits=lines.filter(l=>l.startsWith('Screen ')).map(l=>l.slice(7).split(' ').map(Number));
        q.simulator=lines.filter(l=>l.startsWith('Visit ')).map(l=>l.slice(6));
    }else if(clock){
        assert(log.includes('Board frames 180 180 positions 8'));
        q.reference=drawSamples(text(join(dir,'waterfall.txt')),lines).toString('base64');
        q.simulator=readTrace(lines,'Cascade',8*180*12).toString('base64');
        const report=JSON.parse(text(join(folder,'../report.json')));
        q.entered=readUsage(report,lines).detail.entered;
    }else{
        assert(log.includes('Recording complete. Releasing player input.'));
        const control=readFileSync(join(dir,'game'+s.level+'.bin'));
        q.reference=compact(loadBoard(control,s.level),s.level);
        q.simulator=compact(fromLines(lines),s.level);
    }
    proof.comparison=q;
    return verifyExample(proof);
}
