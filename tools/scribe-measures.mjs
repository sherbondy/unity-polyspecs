// Read the independent Player binary and compare every UTF-16 code unit.
// No trimming, locale conversion, JSON reformatting or key sorting.
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';

export const counts={ledger:16,quill:31,census:31,archive:10};
const hash=content=>createHash('sha256').update(content).digest('hex');

export function playerValues(bytes,labels){
    let at=0;
    function word(){
        const n=bytes.readUInt32LE(at);
        at+=4;
        return n;
    }
    function field(){
        const size=word()*2;
        assert(size<=bytes.length-at,'Truncated Scribe field');
        const value=bytes.toString('utf16le',at,at+size);
        at+=size;
        return value;
    }
    assert.equal(word(),labels.length);
    const rows=labels.map(label=>{
        assert.equal(field(),label);
        return [label,field()];
    });
    assert.equal(at,bytes.length,'Unexpected Player data');
    return rows;
}

export function lensValues(lines,labels){
    const records=lines.filter(l=>l.startsWith('Scribe '));
    let at=0;
    const results=labels.map((key,index)=>{
        let offset=0,size;
        const blocks=[];
        do{
            const row=/^Scribe data (\d+) ([A-Za-z]+) (\d+) (\d+) ([-A-Za-z0-9+/=]+)$/.exec(records[at++]);
            assert(row,'Malformed or missing Scribe value '+key);
            assert.equal(row[1],String(index+1));
            assert.equal(row[2],key);
            if(size===undefined)size=Number(row[3]);
            assert(Number.isSafeInteger(size)&&size%2===0);
            assert.equal(row[3],String(size));
            assert.equal(row[4],String(offset));
            const block=Buffer.from(row[5]==='-'?'':row[5],'base64');
            assert.equal(block.toString('base64')||'-',row[5]);
            assert.equal(block.length,Math.min(384,size-offset));
            blocks.push(block);
            offset+=block.length;
        }while(offset<size);
        return [key,Buffer.concat(blocks).toString('utf16le')];
    });
    assert.equal(records[at++],'Scribe | '+labels.length+' values captured');
    assert.equal(at,records.length,'Surplus Scribe data');
    return results;
}

function cases(cl,root){
    assert(Object.hasOwn(counts,cl));
    const type=cl[0].toUpperCase()+cl.slice(1);
    const source=read(join(root,'Runtime',type+'Trial.cs'),'utf8');
    const labels=[...source.matchAll(/^\s+label = "([a-zA-Z]+)";$/gm)].map(m=>m[1]);
    assert.equal(labels.length,counts[cl]);
    assert.equal(new Set(labels).size,labels.length);
    return {source,labels};
}

export function captureScribe(lines,proof,parent,root='Validation'){
    const {labels,source}=cases(proof.label,root);
    const reference=read(join(parent,'scribe.values'));
    const log=read(join(parent,'capture.log'),'utf8');
    assert(log.includes('Scribe recorded '+labels.length+' values.')&&!log.includes('Exception:'));
    const player=playerValues(reference,labels);
    const lens=lensValues(lines,labels);
    for(const [i,pair] of player.entries())assert.deepEqual(lens[i],pair,pair[0]);
    const digest=rows=>Object.fromEntries(rows.map(([k,v])=>[k,hash(Buffer.from(v,'utf16le'))]));
    proof.scribe={source:hash(source),reference:hash(reference),player:digest(player),lens:digest(lens)};
    verifyScribe(proof,root);
}

export function verifyScribe(proof,root='Validation'){
    const {labels,source}=cases(proof.label,root);
    assert.equal(proof.packageId,'dev.polyspecs.tests.'+proof.label);
    assert.equal(proof.runner,'Lens Studio Simulator');
    assert.equal(proof.mode,'Standalone');
    assert.equal(proof.unity,'6000.7.1f1');
    assert(proof.signatureVerified&&proof.packageBytes>0&&proof.packageBytes<=25_000_000);
    assert.equal(proof.errors,0);
    assert(proof.usage.entered>=labels.length);
    const s=proof.scribe;
    assert.equal(s.source,hash(source));
    assert.match(s.reference,/^[a-f0-9]{64}$/);
    assert.deepEqual(Object.keys(s.player),labels);
    for(const key of labels)assert.match(s.player[key],/^[a-f0-9]{64}$/);
    assert.deepEqual(s.lens,s.player);
    assert(proof.checkpoints.includes('Scribe | '+labels.length+' values captured'));
    assert(proof.checkpoints.some(line=>line.startsWith('60 frames |')));
    return labels.length;
}
