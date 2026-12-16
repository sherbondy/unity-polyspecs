// Inspect the private export in place. Receipts contain aggregate playback
// counts and codec metadata only. Never copy the original soundtracks.
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';

export function format(bytes){
    if(bytes.toString('ascii',0,4)==='RIFF'){
        assert.equal(bytes.readUInt32LE(4),bytes.length-8);
        assert.equal(bytes.toString('ascii',8,16),'WAVEfmt ');
        assert.equal(bytes.readUInt32LE(16),16);
        assert.equal(bytes.readUInt16LE(20),1);
        const channels=bytes.readUInt16LE(22),rate=bytes.readUInt32LE(24);
        assert.equal(bytes.readUInt16LE(32),2*channels);
        assert.equal(bytes.readUInt16LE(34),16);
        assert.equal(bytes.toString('ascii',36,40),'data');
        assert.equal(bytes.readUInt32LE(40),bytes.length-44);
        return {channels,rate,frames:(bytes.length-44)/(2*channels),codec:'pcm'};
    }
    assert.equal(bytes.toString('ascii',29,35),'vorbis');
    assert.equal(bytes[5],2);
    const channels=bytes[39],rate=bytes.readUInt32LE(40),serial=bytes.readUInt32LE(14);
    let at=0,flags=0,pages=0,frames;
    while(at<bytes.length){
        assert.equal(flags&4,0);
        assert.equal(bytes.toString('ascii',at,at+4),'OggS');
        assert.equal(bytes[at+4],0);
        flags=bytes[at+5];
        frames=Number(bytes.readBigUInt64LE(at+6));
        assert.equal(bytes.readUInt32LE(at+14),serial);
        assert.equal(bytes.readUInt32LE(at+18),pages++);
        const segments=bytes[at+26];
        let next=at+27+segments;
        for(let i=0;i<segments;i++)next+=bytes[at+27+i];
        assert(next<=bytes.length);
        at=next;
    }
    assert(flags&4);
    assert(Number.isSafeInteger(frames)&&frames>0);
    return {channels,rate,frames,codec:'vorbis'};
}

export function checkClips(folder,count,report,{requireVorbis=true}={}){
    const base=join(folder,'Project/Assets');
    const cfg=JSON.parse(readFileSync(join(folder,'scene.json'),'utf8')).voices;
    assert.equal(cfg?.clips?.length??0,count);
    const sizes=report.sizeChecks;
    assert.equal(sizes.length,report.attempts);
    assert.equal(sizes.at(-1).bytes,report.packageBytes);
    assert(sizes.at(-1).withinBudget&&sizes.slice(0,-1).every(p=>!p.withinBudget));
    const metadata={clips:count,stereo:0,pcm:0,vorbis:0,bytes:0,encoding:sizes.at(-1).audio,rate:0};
    const keys=new Set(),content=createHash('sha256');
    for(const clip of cfg?.clips??[]){
        const key=clip.track;
        assert.match(key,/^[0-9a-f]{20}$/);
        const file=join(base,key+'.json');
        assert.notEqual(existsSync(file),existsSync(join(base,key+'.wav')),'Expected one sound asset per key');
        const bytes=existsSync(file)?Buffer.from(JSON.parse(readFileSync(file,'utf8')).song,'base64'):
            readFileSync(join(base,key+'.wav'));
        const digest=createHash('sha256').update(bytes).digest();
        assert.equal(digest.toString('hex').slice(0,20),key);
        // Fixed-width hashes preserve track order and duplicate references.
        content.update(digest);
        const {channels,rate,frames,codec}=format(bytes);
        assert.equal(channels,metadata.encoding==='Compact'?1:clip.channels,'Unexpected encoded channel count');
        assert.equal(frames,Math.floor(clip.samples*rate/clip.frequency));
        assert.equal(rate,Math.min(clip.frequency,['Compact','Balanced'].includes(metadata.encoding)?24000:48000));
        if(channels===2)metadata.stereo++;
        metadata[codec]++;
        metadata.rate=Math.max(metadata.rate,rate);
        if(!keys.has(key))metadata.bytes+=bytes.length;
        keys.add(key);
    }
    if(requireVorbis)assert(metadata.vorbis>0);
    const streams=Boolean(cfg?.output||count&&(cfg?.effects||metadata.vorbis>0));
    for(const ext of ['so','dylib'])
        assert.equal(existsSync(join(base,'NativeModules/libpolyspecssound.'+ext)),streams);
    return {metadata,content:content.digest('hex'),streams,playback(events){
        const starts=new Set();
        let plays=0;
        for(const [,clip,playing,gain] of events){
            assert(keys.has(clip));
            assert(Number.isFinite(gain));
            if(playing){plays++;starts.add(clip)}
        }
        assert(plays>0,'Expected gameplay to start one or more sounds');
        return {plays,distinct:starts.size};
    }};
}
