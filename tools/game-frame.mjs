import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {readTrace} from './trace-blocks.mjs';

export function gameFrame(lines,script,rows){
    assert(script.includes(readFileSync('Validation/Interop/GameFrame.js','utf8').trim()));
    const sizes=lines.filter(l=>l.startsWith('Surface probe '));
    assert.equal(sizes.length,1);
    const [,width,height]=/^Surface probe (\d+) (\d+)$/.exec(sizes[0])||[];
    const data=readTrace(lines,'Surface',rows*128*4);
    let visible=0,light=0;
    const colors=new Set();
    for(let i=0;i<data.length;i+=4){
        if(data[i+3]){
            visible++;
            if(Math.max(data[i],data[i+1],data[i+2])>48)light++;
            colors.add(data.readUInt32LE(i) & 0xffffff);
        }
    }
    return {width:+width,height:+height,rows,columns:128,visible,light,colors:colors.size,
        sha256:createHash('sha256').update(data).digest('hex')};
}

export function checkFrame(frame,rows){
    assert.deepEqual(Object.keys(frame).sort(),['colors','columns','height','light','rows','sha256','visible','width']);
    for(const k of ['width','height','columns','rows','light','visible','colors'])assert(Number.isSafeInteger(frame[k]));
    assert.equal(frame.columns,128);assert.equal(frame.rows,rows);
    assert(frame.width>=128&&frame.width<=4096&&frame.height>=rows&&frame.height<=4096);
    assert(frame.visible<=128*rows&&frame.light<=frame.visible&&frame.colors<=frame.visible);
    assert(frame.light>12&&frame.colors>=8,'Review the final game image');
    assert.match(frame.sha256,/^[0-9a-f]{64}$/);
}
