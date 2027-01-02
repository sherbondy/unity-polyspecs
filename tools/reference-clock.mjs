// Timing and display parameters for independent Unity / Lens playback.
// Never load executable code out of the reference player's measurements.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {lstatSync,readFileSync,realpathSync} from 'node:fs';
import {join} from 'node:path';

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const times=/^    const timestamps=(\[[\d.,+Ee-]+\]);$/m;
// The generated extension may receive timing inputs, never the expected
// samples. Verify the complete template and the exact binary time stream
// before comparing a replay from a clocked reference.
export function checkRecordedClock(template,playback,bytes){
    const placeholder='const timestamps=null;';
    assert.equal(template.split(placeholder).length,2,'Expected one clock slot');
    const row=times.exec(playback);
    assert(row&&playback===template.replace(placeholder,row[0].trimStart()),'Unexpected replay code');
    const values=JSON.parse(row[1]);
    assert(values.length>0&&values.length<=900&&bytes.length===values.length*8,'Invalid interval count');
    let previous=0;
    for(const [i,t] of values.entries()){
        assert(Number.isFinite(t)&&t>=previous&&t-previous<=60,'Invalid elapsed time');
        assert.equal(t,bytes.readDoubleLE(i*8),'Reference time changed');
        previous=t;
    }
    return values;
}
export function checkRecordedDisplay(bytes,scene){
    assert.equal(bytes.length,12,'Invalid logical display record');
    const w=bytes.readInt32LE(),h=bytes.readInt32LE(4),dpi=bytes.readFloatLE(8);
    assert(w>0&&w<=32768&&h>0&&h<=32768&&Number.isFinite(dpi)&&dpi>=0,'Invalid logical display');
    assert.equal(scene.viewportWidth,w,'Reference width changed');
    assert(Number.isFinite(scene.aspect)&&Number.isFinite(scene.viewportDpi??0),'Invalid scene display');
    assert.equal(Math.fround(scene.aspect),Math.fround(w/h),'Reference aspect changed');
    assert.equal(Math.fround(scene.viewportDpi??0),dpi,'Reference density changed');
}

function inputRecord(template,playback,bytes,display){
    checkRecordedClock(template,playback,bytes);
    const data={timestamps:times.exec(playback)[1],framesSha256:digest(bytes),playbackSha256:digest(playback)};
    if(display){
        const {bytes,scene}=display;
        checkRecordedDisplay(bytes,scene);
        data.display={width:bytes.readInt32LE(),height:bytes.readInt32LE(4),dpi:bytes.readFloatLE(8),sha256:digest(bytes)};
    }
    return data;
}

export function readReferenceInputs(folder,template,recordDisplay){
    function load(file,max=65536){
        const path=join(folder,file);
        const info=lstatSync(path);
        assert(info.isFile()&&realpathSync(path)===path&&info.size>0&&info.size<=max,'Invalid reference file '+file);
        return readFileSync(path);
    }
    const display=recordDisplay?{bytes:load('display.bin',12),scene:JSON.parse(load('scene.json',64*1024*1024))}:null;
    const playback=load('Playback.js').toString('utf8');
    const data=inputRecord(template,playback,load('frames.bin',900*8),display);
    const bridge=load('Project/Assets/Bridge.js',32*1024*1024).toString('utf8');
    assert(bridge.includes(playback.trim()),'Lens does not contain this clock');
    return data;
}

// Keep the round-trip text from Unity's invariant G17 formatter. Decimal
// reformatting can otherwise change the signed script without changing time.
export function verifyReferenceInputs(template,data,recordDisplay){
    assert(typeof data?.timestamps==='string'&&data.timestamps.length<=32768,'Missing reference intervals');
    const times=JSON.parse(data.timestamps);
    assert(Array.isArray(times)&&times.length>0&&times.length<=900,'Invalid reference interval count');
    const bytes=Buffer.alloc(times.length*8);
    times.forEach((v,i)=>{assert(Number.isFinite(v));bytes.writeDoubleLE(v,8*i)});
    const playback=template.replace('const timestamps=null;',()=>('const timestamps='+data.timestamps+';'));
    let display;
    if(recordDisplay){
        const {width,height,dpi}=data.display;
        const buffer=Buffer.alloc(12);
        buffer.writeInt32LE(width);buffer.writeInt32LE(height,4);buffer.writeFloatLE(dpi,8);
        display={bytes:buffer,scene:{viewportWidth:width,aspect:width/height,viewportDpi:dpi}};
    }
    assert.deepEqual(data,inputRecord(template,playback,bytes,display),'Reference inputs changed');
}
