// The Unity project and exported media stay private. Pin the original
// scripts, scenes, driver and signed build to one Simulator session.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {requireComparison} from './simulator-receipt.mjs';

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const files=['Editor/AscentTrials.cs','Interop/AscentTrace.js'];
const sources=()=>Object.fromEntries(files.map(path=>[path,digest(readFileSync('Validation/'+path))]));
const revision='74cb9a7c5ecc0be5c13533e33a23f11162c8e599';
const original='dfb8144d27c0cc89ec42806f2633a47d259d16515e48c2ce7b2da3412c8340e3';
const scenes={
    'Assets/3DGamekit/Scenes/Start.unity': 'b89d46ff3199c247393f3700b40a57770afde3bcc6d60bc626b27bb851d9ff61',
    'Assets/3DGamekit/Scenes/GamePlay/Level1.unity': 'adddbbf4417f351bf16d3432173f894e2af739936b1742e74f18a9fa53def600',
    'Assets/3DGamekit/Scenes/GamePlay/Level2.unity': 'b8824337b47e94b9d6e0bb380e06da8063e887cbab6f144ba179cdbc21c4542a'
};
const marker='Ascent | Start, checkpoints, respawn, three switches, Level2 movement PASS';

// Only observed input and game state are recorded. The route may require
// retries, so the verifier checks progression, identity and actual travel
// rather than matching a particular number of frames or a victory time.
export function ascentMeasurements(events){
    const views=[],checkpoints=[],switches=[],timing=[],retries=[],points=[];
    let observed=0,menu=0,level1=null,fall=0,respawn=null,staff=0,combo=0,level2=null,travel=null,finish=null;
    function stamp(frame){
        assert(Number.isSafeInteger(frame)&&frame>=observed&&frame<7200,'Event order');
        observed=frame;
    }
    for(const event of events){
        assert(!finish,'Unexpected activity after end');
        let m;
        if((m=/^view (menu|start|climb|gate|arrival|travel) (\d+) (\d+)x(\d+) range (\d+)\.\.(\d+) mean (\d+) hash (-?\d+) camera (\d+)$/.exec(event))){
            const [frame,width,height,low,high,mean,hash,camera]=m.slice(2).map(Number);
            stamp(frame);
            assert(width===1024&&height===768&&low>=0&&low<=mean&&mean<=high&&high<=255&&high-low>15);
            assert(camera>0&&Number.isSafeInteger(camera)&&(hash|0)===hash);
            assert(!views.some(v=>v.hash===hash),'Duplicate panel image');
            views.push({shot:m[1],frame,width,height,low,high,mean,hash,camera});
        }else if((m=/^released Start (\d+)$/.exec(event))){
            stamp(+m[1]);assert(!menu&&observed===34);menu=observed;
        }else if((m=/^Level1 (\d+) player (\d+) camera (\d+) objects (\d+)$/.exec(event))){
            const [frame,player,camera,objects]=m.slice(1).map(Number);
            stamp(frame);assert(menu&&!level1&&frame===90&&objects>19000&&player&&camera);
            level1={frame,player,camera,objects};
        }else if((m=/^checkpoint (\d+) at (\d+)$/.exec(event))){
            stamp(+m[2]);assert(level1&&!level2&&+m[1]===checkpoints.length+1);
            if(checkpoints.length)assert(respawn);
            checkpoints.push(observed);
        }else if((m=/^fall (\d+)$/.exec(event))){
            stamp(+m[1]);assert(!fall&&checkpoints.length===1);fall=observed;
        }else if((m=/^respawn (\d+) error (\d+\.\d{3})$/.exec(event))){
            stamp(+m[1]);assert(fall&&observed>fall&&!respawn&&+m[2]<3);
            respawn={frame:observed,error:+m[2]};
        }else if((m=/^staff (\d+)$/.exec(event))){
            stamp(+m[1]);assert(respawn&&!staff&&!level2);staff=observed;
        }else if((m=/^combo (\d+)$/.exec(event))){
            stamp(+m[1]);assert(staff&&!combo&&!level2);combo=observed;
        }else if((m=/^switch (\d+) at (\d+)$/.exec(event))){
            stamp(+m[2]);assert(!level2&&checkpoints.length===5&&+m[1]===switches.length+1);
            switches.push(observed);
        }else if((m=/^point (\d+) at (\d+)$/.exec(event))){
            stamp(+m[2]);assert(respawn&&!level2&&+m[1]<=80);
            if(+m[1]>=74)assert(switches.length===3);
            points.push({index:+m[1],frame:observed});
        }else if((m=/^retry (\d+) from (\d+)$/.exec(event))){
            stamp(+m[1]);assert(respawn&&!level2&&+m[2]===checkpoints.length);
            retries.push({frame:observed,checkpoint:+m[2]});
        }else if((m=/^Level2 (\d+) player (\d+) camera (\d+) objects (\d+) jumps (\d+)$/.exec(event))){
            const [frame,player,camera,objects,jumps]=m.slice(1).map(Number);
            stamp(frame);
            assert(!level2&&combo&&checkpoints.length===5&&switches.length===3&&jumps>0&&objects>15000);
            assert(player&&camera&&player!==level1.player&&camera!==level1.camera&&objects!==level1.objects);
            assert(points.some(p=>p.index===0)&&points.some(p=>p.index===79));
            level2={frame,player,camera,objects,jumps};
        }else if((m=/^travel (\d+) player (\d+\.\d{3}) camera (\d+\.\d{3})$/.exec(event))){
            const [frame,player,camera]=m.slice(1).map(Number);
            stamp(frame);
            assert(level2&&!travel&&frame===level2.frame+109&&player>6&&camera>5&&player<16&&camera<20);
            travel={frame,player,camera};
        }else if((m=/^frame (\d+) after (\d+)ms$/.exec(event))){
            const [frame,ms]=m.slice(1).map(Number);
            stamp(frame);assert(frame===(timing.length+1)*150&&ms>(timing.at(-1)?.ms||0));
            timing.push({frame,ms});
        }else if((m=/^elapsed (\d+)ms in (\d+) frames$/.exec(event))){
            const [ms,frames]=m.slice(1).map(Number);
            stamp(frames);
            assert(level2&&travel&&frames===level2.frame+119&&timing.length===Math.floor(frames/150));
            assert(ms>=timing.at(-1).ms);
            finish={frames,ms};
        }else throw Error('Unknown game event');
    }
    assert(finish&&travel,'Incomplete level transition');
    assert.deepEqual(views.map(v=>v.shot),['menu','start','climb','gate','arrival','travel']);
    assert.deepEqual(views.map(v=>v.frame),[18,94,400,switches[0]+19,level2.frame+56,level2.frame+106]);
    assert(views[0].camera!==level1.camera);
    assert(views.slice(1,4).every(v=>v.camera===level1.camera));
    assert(views.slice(4).every(v=>v.camera===level2.camera));
    return {menu,level1,fall,respawn,checkpoints,staff,combo,switches,retries,points,level2,travel,views,timing,...finish};
}

export function verifyAscent(proof){
    requireComparison(proof,'ascent','ascent');
    const c=proof.comparison;
    assert.equal(proof.objects,33525);
    assert.equal(proof.scripts,6729);
    assert(proof.methods>3400&&proof.nativeBytes>0&&proof.meshCount>=573&&proof.textures>=605);
    assert(proof.checkpoints.some(l=>l.includes('Start ready | ')&&l.includes('PhysX')));
    assert(proof.checkpoints.includes(marker));
    assert.equal(c.revision,revision);
    assert.equal(c.sourceDigest,original);
    assert.equal(c.scriptsInAssets,274);
    assert.deepEqual(c.sceneDigests,scenes);
    assert.deepEqual(c.packages,['com.unity.cinemachine','com.unity.splines','com.unity.postprocessing']);
    assert.deepEqual(c.sources,sources());
    assert.equal(c.observer,c.sources['Interop/AscentTrace.js']);
    assert.equal(c.handControls,'Adaptive');
    assert.equal(c.textureLimit,128);
    assert.equal(c.delivery,'Simulator loopback');
    assert.equal(c.contentFiles,c.pages.length);
    assert(c.contentFiles>1&&c.entries>2000);
    assert.equal(c.contentBytes,c.pages.reduce((n,size)=>{
        assert(Number.isSafeInteger(size)&&size>0&&size<=2097152);
        return n+size;
    },0));
    assert(c.contentBytes>100000000);
    assert.match(c.contentDigest,/^[0-9a-f]{64}$/);
    assert.match(c.sceneDigest,/^[0-9a-f]{64}$/);
    assert(Number.isSafeInteger(c.sceneBytes)&&c.sceneBytes>=1024*1024);
    assert.deepEqual(c.run,ascentMeasurements(c.events));
    return c.run;
}

export function captureAscent(lines,proof,folder,report){
    const parent=join(folder,'..');
    const read=name=>JSON.parse(readFileSync(join(parent,name),'utf8'));
    const doc=read('scene.json'),reference=read('reference.json'),content=read('content.json');
    assert.equal(report.scene,'Start');
    assert(doc.display&&doc.hasDisplay&&doc.xr.hands);
    assert.deepEqual(doc.scenes.map(s=>s.path),Object.keys(scenes));
    const program=readFileSync(join(folder,'Assets','Bridge.js'),'utf8');
    const asset=readFileSync(join(folder,'Assets','PolyScene.json'));
    assert(program.includes("data:JSON.parse(requireAsset('./PolyScene.json').getString())"));
    assert.equal(digest(asset),digest(readFileSync(join(parent,'scene.json'))),'Packaged scene differs from export');
    const driver=readFileSync('Validation/Interop/AscentTrace.js','utf8');
    assert(program.includes(driver.trim()),'Unexpected platformer observer');
    assert.equal(digest(driver),reference.observer);
    assert.equal(content.version,1);
    assert.equal(content.base,'http://127.0.0.1:19866/media/');
    const rawIndex=readFileSync(join(parent,'content.json'),'utf8');
    assert(program.includes(JSON.stringify(rawIndex)),'Media index absent from game program');
    assert.equal(digest(rawIndex),report.contentSha256);
    assert.deepEqual(lines.filter(l=>l.startsWith('Content verified ')),[
        'Content verified '+content.pages.length+' pages, '+report.contentBytes+' bytes'
    ]);
    const pages=content.pages.map(([hash,size])=>{
        assert.match(hash,/^[0-9a-f]{64}$/);
        const page=readFileSync(join(parent,'Content',hash+'.bin'));
        assert.equal(page.length,size);
        assert.equal(digest(page),hash);
        return size;
    });
    assert.equal(new Set(content.pages.map(p=>p[0])).size,pages.length);
    const events=lines.filter(s=>s.startsWith('Ascent | '));
    assert.equal(events.pop(),marker);
    const steps=events.map(s=>s.slice(9));
    proof.comparison={...reference,sources:sources(),revision,handControls:doc.panelInput.mode,
        sceneBytes:asset.length,sceneDigest:digest(asset),
        textureLimit:report.textureLimit,delivery:'Simulator loopback',contentFiles:report.contentFiles,
        contentBytes:report.contentBytes,pages,entries:content.entries.length,
        contentDigest:digest(readFileSync(join(parent,'content.json'))),events:steps,run:ascentMeasurements(steps)};
    verifyAscent(proof);
}
