import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyRegatta,measurements} from '../tools/race-evidence.mjs';

const load=()=>JSON.parse(readFileSync('Validation/simulator/regatta.json','utf8'));

test('the signed unmodified Boat Attack scenes reach a lap result and a fresh, driving rematch',()=>{
    const p=load(),{taps,views,elapsed,result}=verifyRegatta(p);
    const {projects}=JSON.parse(readFileSync('Validation/game-analysis.json','utf8'));
    const analysis=projects.find(d=>d.repository==='Unity-Technologies/BoatAttack');
    const meta=p.comparison;
    for(const name of ['revision','sourceDigest','scriptsInAssets','packages'])
        assert.deepEqual(meta[name],analysis[name]);
    assert.deepEqual(Object.keys(meta.sceneDigests),analysis.scenes);
    assert.deepEqual(analysis.errors,{});
    assert.equal(taps.length,5);
    assert.equal(views.length,6);
    assert(elapsed.ms>0&&result.seconds>20);
    assert(p.packageBytes<25_000_000&&p.nativeBytes>0);
    assert(p.diagnostics.includes('PS103'),'The fallback-material warning must be visible while present');
});

test('a result line without the original build, menu, input or continuous timing is insufficient',()=>{
    function rejects(mutate){
        const p=load();
        mutate(p.comparison,p);
        assert.throws(()=>verifyRegatta(p),{name:'AssertionError'});
    }
    rejects((c,p)=>p.warningCount++);
    rejects((c,p)=>p.packageBytes=25_000_001);
    rejects((c,p)=>p.packageId='dev.polyspecs.tests.other');
    rejects(c=>c.sources['Interop/RegattaTrace.js']='1'.repeat(64));
    rejects(c=>c.sourceDigest='2'.repeat(64));
    rejects(c=>delete c.sceneDigests['Assets/scenes/main_menu.unity']);
    rejects(c=>c.handControls='Movement');
    rejects(c=>c.run.elapsed.ms--);
    rejects(c=>c.events=c.events.filter(l=>!l.startsWith('gate 5 ')));
    rejects(c=>c.events=c.events.filter(l=>!l.startsWith('tap BaseButton_Race')));
    rejects(c=>c.events=c.events.filter(l=>!l.startsWith('tap BaseButton_Rematch')));
    rejects(c=>c.events=c.events.filter(l=>!l.startsWith('frame 1200 ')));
    rejects(c=>c.events.splice(-1,0,'menu to race'));
    rejects(c=>c.events=c.events.concat(c.events));
    rejects(c=>c.events.pop());
    const base=load().comparison;
    const frozen=base.events.map(l=>l.startsWith('view 318 ')?l.replace(/hash -?\d+ /,'hash '+base.run.views[1].hash+' '):l);
    assert.throws(()=>measurements(frozen),{name:'AssertionError'});
    const reversed=base.events.map(l=>l.startsWith('gate 9 ')?'gate 9 at 0.5':l);
    assert.throws(()=>measurements(reversed),{name:'AssertionError'});
});
