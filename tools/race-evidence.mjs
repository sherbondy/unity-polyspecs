// Verification for the original four-scene game. The repository contains
// only the input driver, source digests and measurements, never the game.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {requireComparison} from './simulator-receipt.mjs';

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const observers=['Editor/RegattaTrials.cs','Interop/RegattaTrace.js'];
const sources=()=>Object.fromEntries(observers.map(path=>[path,digest(readFileSync('Validation/'+path))]));
const revision='ce42648c851706a836582c66c1e2a67583223234';
const scriptSet='00275715e7ac5194f5a6e1b7dbb65d8c77acd2f3426aac248ecb679ed780f070';
const scenes={
    'Assets/scenes/main_menu.unity':'72c0c2893d34347ca7bac710f6e5257f67d6d273406cfa6c9cfd27dbe2da5fd9',
    'Assets/scenes/demo_Island.unity':'a53a196d2c5c36a6b71b865c1b6a2745c349d4dff9572ffdfd21fcf080e1a5cd',
    'Assets/scenes/_levels/level_Island.unity':'d047be1309307d7698fd5ea155efe90edd8682852249e745fb482368fbb6498e',
    'Assets/scenes/Testing/benchmark_island-static.unity':'81400dcf10a7ab24321b3b3874658979c4af439cbef887eb25e1b44ae85ce1ae'
};

// Decode only the observer's tightly specified lines. Reject extra restarts,
// a partial pass or a mix of markers from several playback sessions.
export function measurements(events){
    const taps=[],views=[],gates=[],timing=[],order=[];
    let result=null,elapsed=null,observed=0;
    for(const event of events){
        assert(!elapsed||order.at(-1)==='elapsed','Events after the end of the run');
        let m;
        if((m=/^tap ([A-Za-z _]+)$/.exec(event))){
            taps.push(m[1]);order.push('tap');
        }else if((m=/^view (\d+) (\d+)x(\d+) range (\d+)\.\.(\d+) mean (\d+) hash (-?\d+) camera (\d+)$/.exec(event))){
            const [frame,width,height,low,high,mean,hash,camera]=m.slice(1).map(Number);
            assert(width===1024&&height===576&&low>=0&&low<=mean&&mean<=high&&high<=255&&high-low>15);
            assert(camera>0&&Number.isSafeInteger(camera)&&(hash|0)===hash);
            assert(frame>observed&&!elapsed);observed=frame;
            views.push({frame,width,height,low,high,mean,hash,camera});
        }else if((m=/^frame (\d+) after (\d+)ms$/.exec(event))){
            assert(+m[1]>observed&&!elapsed);observed=+m[1];
            timing.push({frame:+m[1],ms:+m[2]});
        }else if((m=/^gate (\d+) at (\d+(?:\.\d+)?)$/.exec(event))){
            gates.push({index:+m[1],time:+m[2]});order.push('gate');
        }else if((m=/^finish (\d+(?:\.\d+)?)s place ([1-4])$/.exec(event))){
            result={seconds:+m[1],place:+m[2]};order.push('finish');
        }else if((m=/^elapsed (\d+)ms at frame (\d+)$/.exec(event))){
            assert(+m[2]>=observed&&!elapsed);
            elapsed={ms:+m[1],frame:+m[2]};order.push('elapsed');
        }else if(['menu to race','start four boats on island','rematch selected'].includes(event)){
            order.push(event);
        }else{
            assert(result);
            assert.equal(event,'menu, 4 boats, 1 lap in '+result.seconds+'s, place '+result.place+', results, 4 new boats, throttle PASS');
            order.push('pass');
        }
    }
    assert.deepEqual(order,['tap','tap','tap','tap','menu to race','start four boats on island',
        'gate','gate','gate','gate','finish','rematch selected','tap','elapsed','pass']);
    assert.deepEqual(taps,['Catergory Button','Image_square_singleplayer','BaseButton_Next','BaseButton_Race','BaseButton_Rematch']);
    assert.deepEqual(views.map(f=>f.frame),[15,120,318,581,1109,1512]);
    assert.equal(new Set(views.map(v=>v.hash)).size,6);
    assert(events.at(-1).endsWith('4 new boats, throttle PASS'));
    assert(result.seconds>20&&Number.isFinite(result.seconds));
    assert.deepEqual(gates.map(g=>g.index),[2,5,9,12]);
    assert(gates.every((g,i)=>g.time>(gates[i-1]?.time||0)&&g.time<result.seconds));
    assert(elapsed.frame>1512&&elapsed.frame<4500&&Number.isSafeInteger(elapsed.ms));
    assert.equal(timing.length,Math.floor(elapsed.frame/200));
    assert(timing.every((t,i)=>t.frame===(i+1)*200&&t.ms>(timing[i-1]?.ms||0)&&t.ms<=elapsed.ms));
    return {taps,views,gates,timing,result,elapsed};
}

export function verifyRegatta(proof){
    requireComparison(proof,'regatta','regatta');
    const c=proof.comparison;
    assert.equal(proof.objects,7221);
    assert(proof.methods>4000&&proof.scripts===655&&proof.nativeBytes>0);
    assert(proof.checkpoints.some(l=>l.includes('main_menu ready | ')&&l.includes('PhysX')));
    assert.equal(c.revision,revision);
    assert.equal(c.sourceDigest,scriptSet);
    assert.equal(c.scriptsInAssets,61);
    assert.deepEqual(c.sceneDigests,scenes);
    assert.deepEqual(c.packages,['com.unity.cinemachine','com.unity.splines']);
    assert.deepEqual(c.sources,sources());
    assert.equal(c.observer,c.sources['Interop/RegattaTrace.js']);
    assert.equal(c.handControls,'Driving');
    assert.equal(c.textureLimit,128);
    assert.deepEqual(c.run,measurements(c.events));
    assert(proof.checkpoints.includes('Race | '+c.events.at(-1)));
    return c.run;
}

export function captureRegatta(lines,proof,folder,report){
    const parent=join(folder,'..');
    const read=name=>JSON.parse(readFileSync(join(parent,name),'utf8'));
    const doc=read('scene.json'),reference=read('reference.json');
    assert.equal(report.scene,'main_menu');
    assert(doc.display&&doc.hasDisplay&&doc.xr.hands);
    assert.deepEqual(doc.scenes.map(s=>s.path),Object.keys(scenes));
    const program=readFileSync(join(folder,'Assets','Bridge.js'),'utf8');
    const driver=readFileSync('Validation/Interop/RegattaTrace.js','utf8');
    assert(program.includes(driver.trim()),'Unexpected race observer');
    assert.equal(digest(driver),reference.observer);
    const events=lines.filter(s=>s.startsWith('Race | ')).map(s=>s.slice(7));
    proof.comparison={...reference,sources:sources(),revision,handControls:doc.panelInput.mode,
        textureLimit:report.textureLimit,events,run:measurements(events)};
    verifyRegatta(proof);
}
