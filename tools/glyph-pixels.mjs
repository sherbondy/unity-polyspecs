import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {deflateRawSync,inflateRawSync} from 'node:zlib';
import assert from 'node:assert/strict';

const width=256,height=64,count=width*height;
const labels=['Heading','Caption'];
const sha=key=>createHash('sha256').update(readFileSync(key)).digest('hex');
function sources(){
    return {
        unity:sha('Validation/Packages/PlayMode/PackageChecks.cs'),
        simulator:sha('Validation/Interop/GlyphTrace.js')
    };
}
export const encodeInk=buf=>deflateRawSync(buf,{level:9}).toString('base64');
export function decodeInk(data){
    const packed=Buffer.from(data,'base64');
    assert.equal(packed.toString('base64'),data);
    const raw=inflateRawSync(packed,{maxOutputLength:count});
    assert.equal(raw.length,count);
    return raw;
}
export function measureInk(label,expected,actual){
    assert.equal(expected.length,count);assert.equal(actual.length,count);
    let a=0,b=0,intersection=0,union=0,error=0,total=0,peak=0;
    for(let i=0;i<count;i++){
        const left=expected[i],right=actual[i],diff=Math.abs(left-right);
        if(left>=128)a++;
        if(right>=128)b++;
        if(left>=128&&right>=128)intersection++;
        if(left>=128||right>=128)union++;
        error+=diff;total+=left;peak=Math.max(peak,diff);
    }
    assert(a>500&&a<count/3&&b>500&&b<count/3,label+' missing or solid glyphs');
    const overlap=intersection/union,normalizedError=error/total;
    // No registration, warping, masking or brightness correction. The error
    // budget is relative to actual ink, not to an empty black background.
    assert(overlap>=.94,label+' glyph intersection over union '+overlap);
    assert(normalizedError<=.04,label+' ink error '+normalizedError);
    assert(peak<=90,label+' peak '+peak);
    return {unityPixels:a,lensPixels:b,overlap,normalizedError,meanAbsolute:error/count,peak};
}
export function verifyInk(test){
    assert.deepEqual(test.sources,sources());
    assert.deepEqual([test.width,test.height,test.channel],[width,height,'green']);
    assert.deepEqual(Object.keys(test.samples).sort(),labels.slice().sort());
    return Object.fromEntries(labels.map(label=>{
        const row=test.samples[label];
        return [label,measureInk(label,decodeInk(row.playMode),decodeInk(row.simulator))];
    }));
}
export function captureInk(lines,work){
    const samples={};
    for(const label of labels){
        let size=0;
        const chunks=[];
        for(const line of lines){
            const m=/^Ink (Heading|Caption) (\d+) (\S+)$/.exec(line);
            if(!m||m[1]!==label)continue;
            assert.equal(Number(m[2]),size);
            const buf=Buffer.from(m[3],'base64');
            assert.equal(buf.toString('base64'),m[3]);
            chunks.push(buf);size+=buf.length;
        }
        assert.equal(size,count,label+' incomplete readback');
        const reference=readFileSync(resolve(work,'ink-'+label+'.raw'));
        samples[label]={playMode:encodeInk(reference),simulator:encodeInk(Buffer.concat(chunks))};
    }
    const result={width,height,channel:'green',sources:sources(),samples};
    verifyInk(result);
    return result;
}
