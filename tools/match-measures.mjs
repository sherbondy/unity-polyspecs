// The scene and the level files stay in the private checkout. Compare the
// board before dropping all maps and object coordinates from the receipt.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {join,resolve,basename} from 'node:path';
import {readTrace} from './trace-blocks.mjs';
import {requireComparison} from './simulator-receipt.mjs';
import {periods,timing} from './example-measures.mjs';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const digest=value=>hash(JSON.stringify(value));
const text=file=>readFileSync(file,'utf8');
const checksum=file=>hash(readFileSync(file));
const code={sample:'Game-Simulation-Match-3-Sample',revision:'7a77506428e699f5bce8ab5e2c1bc3d1f3a966a7',
    scripts:29,implementation:'15e1399dc4c661b6dbeb82d5fdd31865a1bdfa6ab8e96679d4f22747c1739b14',
    scene:'334e2d16c18f081a8756469af406d63f102015e9a6de0b8b86bc54d0bb4ab73e',
    first:'840720669157c7f342c5c12c06a8f118f0bdd16fb324194e8921c37eb3ed0b4d',
    second:'31c62cb54ee88e5658e8ba83b75895fc06fd90a05fbd40f925c944a612d9ab15'};
const files=['Editor/MatchTrials.cs','Runtime/MatchRead.cs','Interop/SwapTrace.js'];
const sources=()=>Object.fromEntries(files.map(f=>[f,checksum(join('Validation',f))]));
function checkout(root){
    const game='Assets/Match3';
    const scripts=readdirSync(join(root,game),{recursive:true}).filter(path=>path.endsWith('.cs'))
        .map(p=>join(game,p)).sort();
    assert.equal(scripts.length,code.scripts);
    assert.equal(hash(scripts.map(p=>p+' '+checksum(join(root,p))+'\n').join('')),code.implementation);
    for(const [path,key] of [['GameScene_Match3.unity','scene'],['Levels/Level_A.asset','first'],['Levels/Level_B.asset','second']])
        assert.equal(checksum(join(root,game,path)),code[key]);
    for(const [path,want] of Object.entries(sources()))
        assert.equal(checksum(join(root,path.replace('Editor/','AgentScripts/').replace('Runtime/','Assets/').replace('Interop/','Inputs/'))),want,path);
}
const clients={
    matchmoves:{result:'win',remaining:6,score:10200,glass:0,frames:646,records:78,file:'match',log:'player',control:'bc5094c322681373a640c2e76c9275e1242c3e9908d77def5c64d83cbf252831'},
    matchglass:{result:'win',remaining:1,score:6000,glass:0,frames:694,records:88,file:'glass',log:'glass-player',control:'92ce8d4a0034b6b0356342c97d72f5ffe9ec7eae7fb4ffb9a2e08d4d8d06ac54'},
    matchtouch:{result:'loss',remaining:0,score:5600,glass:10,frames:925,records:118,file:'touch',log:'touch-player',control:'71a3614c4736407763f998d38e4cccd46c7332c29e5ebb5a3fa96678049df903'}
};
const marker=s=>'Match | '+s.frames+' frames, '+s.records+' records, '+s.frames+' intervals PASS';

function sprites(data,count){
    assert(Number.isInteger(count)&&count>=0&&count<=250);
    const output=[];
    let offset=0;
    function read(){
        const v=data.readFloatLE(offset);
        assert(Number.isFinite(v)&&Math.abs(v)<100,'Non-finite or unbounded sprite property');
        offset+=4;return v;
    }
    for(let i=0;i<count;i++){
        const flag=data.readUInt8(offset++),code=flag&7;
        assert(code<=5&&flag<32);
        const x=read(),y=read();
        const attrs=flag&16?[read(),read(),read()]:[1,1,1];
        output.push([code,flag&8?1:0,x,y,...attrs]);
    }
    assert.equal(offset,data.length);
    // Unity does not promise an iteration order for FindObjectsByType.
    return output.sort((a,b)=>{
        for(let i=0;i<a.length;i++)if(a[i]!==b[i])return a[i]-b[i];
        return 0;
    });
}
function inspect(row,lines){
    const fields=row.split('|');
    assert.equal(fields.length,18);
    const frame=+fields[0],count=+fields[9];
    assert(frame>0&&frame<=2400&&Number.isInteger(frame));
    assert.match(fields[10],/^[0-5.x]{100}$/);
    assert.match(fields[16],/^[A-GI-O]{100}$/);
    const sums=fields.slice(11,16).map(Number);
    assert(sums.every(Number.isFinite));
    const raw=fields[17];
    const data=lines?(count?readTrace(lines,'Gems '+frame,Number(raw)):Buffer.alloc(0)):Buffer.from(raw,'base64');
    if(lines)assert.equal(String(data.length),raw);
    else assert.equal(data.toString('base64'),raw);
    const list=sprites(data,count);
    return {frame,columns:fields.slice(0,10),visible:hash(fields[10]),model:hash(fields[16]),sums,list};
}

// A single unit may have a fading copy and a replacement on the same
// square. Require a one-to-one match, even at exact overlaps.
export function compareGems(expected,actual,tolerance=1e-5){
    assert.equal(actual.length,expected.length);
    const pairs=Array.from(expected,()=>-1);
    function match(i,visited){
        const a=expected[i];
        assert.equal(a.length,7);
        for(let j=0;j<actual.length;j++){
            const b=actual[j];
            if(visited.has(j)||a[0]!==b[0]||a[1]!==b[1]||b.length!==7)continue;
            if(!a.every((x,k)=>Math.abs(x-b[k])<=tolerance))continue;
            visited.add(j);
            if(pairs[j]===-1||match(pairs[j],visited)){pairs[j]=i;return true;}
        }
        return false;
    }
    for(let i=0;i<expected.length;i++)
        assert(match(i,new Set()),'Missing or displaced sprite '+expected[i].join(' '));
    let position=0,scale=0,opacity=0;
    for(let j=0;j<pairs.length;j++){
        const a=expected[pairs[j]],b=actual[j];
        position=Math.max(position,Math.abs(a[2]-b[2]),Math.abs(a[3]-b[3]));
        scale=Math.max(scale,Math.abs(a[4]-b[4]),Math.abs(a[5]-b[5]));
        opacity=Math.max(opacity,Math.abs(a[6]-b[6]));
    }
    return [position,scale,opacity];
}
function summarize(rows){
    return rows.map(({columns,visible,model,sums,list})=>{
        const active=list.filter(g=>g[1]).length,fading=list.filter(g=>g[6]>0&&g[6]<1).length;
        return [columns,digest([visible,model]),sums,digest(list.map(g=>g.map(v=>Math.round(v*10000)))),active,fading];
    });
}
export function readMatch(control,observations,lines){
    const a=control.map(row=>inspect(row)),b=observations.map(row=>inspect(row,lines));
    assert.equal(a.length,b.length);
    const residuals=a.map(({list,frame},i)=>{
        try{return compareGems(list,b[i].list);}
        catch(e){throw Error('Frame '+frame+': '+e.message);}
    });
    return {reference:summarize(a),simulator:summarize(b),residuals};
}

export function verifyMatch(proof){
    const {label,comparison:q}=proof;
    assert(Object.hasOwn(clients,label));
    const s=clients[label];
    requireComparison(proof,label,label);
    assert.equal(proof.unity,'6000.7.1f1');
    assert.equal(proof.checkpoints.filter(x=>x===marker(s)).length,1);
    assert.equal(proof.methods,proof.usage.emittedMethods);
    assert(proof.usage.entered>0&&proof.usage.entered<=proof.methods);
    assert(proof.usage.reached>0&&proof.usage.reached<=proof.usage.slots);
    assert.deepEqual(q.sources,sources());
    assert.deepEqual(q.project,code);
    assert.equal(q.player,'StandaloneOSX');
    assert.equal(digest(q.reference),s.control,'Unity control changed');
    for(const rows of [q.reference,q.simulator,q.residuals])assert.equal(rows.length,s.records);
    let draws=0,active=0,fading=0,previous=10,sumError=0;
    const peak=[0,0,0];
    for(let i=0;i<s.records;i++){
        const [row,map,sums,pose,fx,partial]=q.reference[i];
        const [seen,grid,observed,visual,effect,changing]=q.simulator[i];
        assert.equal(q.simulator[i].length,6);
        assert.deepEqual(seen,row,'Wrong score, moves, glass, state, sprite count or UI text at '+row[0]);
        assert.equal(grid,map,'Changed logical or visible board at '+row[0]);
        assert.equal(visual,pose,'Changed sprite positions, scale, alpha or effect state at '+row[0]);
        assert.deepEqual([effect,changing],[fx,partial]);
        assert.equal(observed.length,5);
        assert(observed.every(Number.isFinite));
        for(let j=0;j<5;j++)sumError=Math.max(sumError,Math.abs(sums[j]-observed[j]));
        const residual=q.residuals[i];
        assert.equal(residual.length,3);
        for(let j=0;j<3;j++){
            const delta=residual[j];
            assert(Number.isFinite(delta)&&delta>=0&&delta<=1e-5);
            peak[j]=Math.max(peak[j],delta);
        }
        draws+=Number(row[9]);active+=fx;fading+=partial;
        const moves=Number(row[2]);
        assert(previous===moves||previous-1===moves);
        previous=moves;
    }
    assert(sumError<=.001,'Position sums outside bound');
    assert(draws>0&&active>0&&fading>0);
    const last=q.simulator.at(-1)[0];
    assert.deepEqual(last.slice(0,7).map(Number),[s.frames,3,s.remaining,s.score,s.glass,s.remaining,s.score]);
    assert.equal(last[8],s.result==='win'?'<color=#1ACC23>YOU WIN!</color>':'<color=#CC411A>YOU LOSE!</color>');
    return {frames:s.frames,records:s.records,moves:10-s.remaining,score:s.score,glass:s.glass,result:s.result,
        draws,active,fading,sumError,position:peak[0],scale:peak[1],opacity:peak[2],timing:timing(q.microseconds,s.frames)};
}

export function captureMatch(lines,proof,folder){
    const {label}=proof,s=clients[label],dir=resolve(folder,'../..');
    assert.equal(basename(resolve(folder,'..')),label);
    assert.match(basename(dir),/^Matches-[a-f0-9]{32}$/);
    checkout(resolve(dir,'../..'));
    assert(text(join(folder,'Assets/Bridge.js')).includes(text('Validation/Interop/SwapTrace.js').trim()));
    const log=text(join(dir,s.log+'.log'));
    assert(!/Exception:|Error:|Assertion failed/.test(log));
    assert.equal(log.split(/\r?\n/).filter(l=>l==='Game Over!').length,1);
    const ref=text(join(dir,s.file+'.log')).trim().split(/\r?\n/);
    const seen=lines.filter(l=>l.startsWith('Move ')).map(l=>l.slice(5));
    const keys=new Set(seen.map(x=>x.split('|')[0]));
    assert.equal(keys.size,s.records);
    for(const line of lines.filter(l=>l.startsWith('Gems '))){
        const m=/^Gems ([0-9]+) data /.exec(line);
        assert(m&&m[1]!=='1'&&keys.has(m[1]));
    }
    proof.comparison={sources:sources(),project:code,player:'StandaloneOSX',microseconds:periods(lines),
        ...readMatch(ref,seen,lines)};
    return verifyMatch(proof);
}
