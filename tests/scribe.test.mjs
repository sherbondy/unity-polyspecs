import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {counts,playerValues,lensValues,verifyScribe} from '../tools/scribe-measures.mjs';

const words=['Lexicon','Story','Empty'];
const values=['café\u0000\r\n🏹 <&>','a'.repeat(191)+'🚀'+'終'.repeat(201),''];
const pairs=words.map((w,i)=>[w,values[i]]);
const number=n=>{const bytes=Buffer.alloc(4);bytes.writeUInt32LE(n);return bytes;};
const fields=pairs.flat().map(s=>Buffer.from(s,'utf16le'));
const player=Buffer.concat([number(pairs.length),...fields.flatMap(b=>[number(b.length/2),b])]);
const lens=pairs.flatMap(([key,text],i)=>{
    const body=Buffer.from(text,'utf16le'),lines=[];
    for(let pos=0;pos<Math.max(1,body.length);pos+=384)
        lines.push('Scribe data '+(i+1)+' '+key+' '+body.length+' '+pos+' '+(body.subarray(pos,pos+384).toString('base64')||'-'));
    return lines;
});
lens.push('Scribe | 3 values captured');

test('Scribe compares all code units including split surrogate pairs and empty values',()=>{
    assert.deepEqual(playerValues(player,words),pairs);
    assert.deepEqual(lensValues(lens,words),pairs);
});

test('Scribe rejects shorter, reordered, duplicate, corrupt and trailing data',()=>{
    for(const bytes of [player.subarray(0,-1),Buffer.concat([player,number(0)]),player.subarray(2)])
        assert.throws(()=>playerValues(bytes,words));
    assert.throws(()=>playerValues(player,words.slice().reverse()));
    for(const lines of [lens.slice(1),lens.slice(0,-1),lens.slice().reverse(),[lens[0],...lens],[...lens,lens[0]],
        lens.map(s=>s.replace(' 384 ',' 386 ')),lens.map(s=>s.replace('Empty 0','Empty 2')),
        [lens[0]+'=',...lens.slice(1)]])assert.throws(()=>lensValues(lines,words));
});

for(const [label,count] of Object.entries(counts))test(label+' matches the full Player trace and trial source',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/'+label+'.json','utf8'));
    assert.equal(proof.label,label);
    assert.equal(verifyScribe(proof),count);
    const key=Object.keys(proof.scribe.lens)[0];
    delete proof.scribe.lens[key];
    assert.throws(()=>verifyScribe(proof));
    delete proof.scribe.player[key];
    assert.throws(()=>verifyScribe(proof));
});
