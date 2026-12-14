// Compare the installed Unity RebindActionUI with its own standalone
// export. The original scripts, action IDs and test inputs stay private.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {fromProject} from './runtime.mjs';

const root=resolve('.work/SampleLab/Builds');
const dir=readFileSync(resolve(root,'latest-actions.txt'),'utf8').trim();
assert.equal(resolve(dir,'..'),root);
const reference=JSON.parse(readFileSync(resolve(root,'input-binding-oracle.json'),'utf8'));
const report=JSON.parse(readFileSync(resolve(dir,'report.json'),'utf8'));
assert(report.accepted&&report.signatureVerified&&report.packageBytes<25000000);
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
assert.equal(digest(readFileSync(resolve(dir,'PolySpecs.spk'))),report.sha256);
const schedules=[[30],[60],[120],[90,15,60,20,72]];
function run(schedule){
    const {tick,state:s,script}=fromProject(resolve(dir,'Project'));
    const io=s.actions,driver=script('ActionDriver');
    let cursor=0,frame=0;
    const next=()=>tick(1,1/schedule[frame++%schedule.length]);
    const send=(command,...keys)=>{driver.command=command;io.setKeys(keys);next()};
    const control=io.call('InputSystem.InputSystem','FindControl',null,['<Keyboard>/q']);
    const record=phase=>{
        const a=driver.jump;
        const b=io.call('InputSystem.InputAction','get_bindings',a,[])[0];
        const state={phase,text:driver.label.$node.label.text,path:b.path,current:b.overridePath??b.path,
            enabled:a.enabled,key:!!control.pressed,held:a.pressed,performed:driver.presses,
            canceled:driver.releases,raw:a.value};
        const expected=reference.states[cursor++];
        for(const [k,value] of Object.entries(state))assert.equal(value,expected[k],
            phase+' '+k+' at '+schedule.join('/')+' Hz, got '+JSON.stringify(value)+' expected '+JSON.stringify(expected[k]));
    };
    io.setGamepad({});io.setMouse({});
    send(0);record('initial');
    send(0,'space');record('space');send(0);record('space up');
    send(1);record('waiting');send(0,'q');record('candidate');
    while(!driver.jump.enabled&&frame<60)next();
    record('held');send(0);record('release');
    send(0,'q');record('press');send(0);record('up');
    send(0,'q');record('again');send(0);record('again up');
    send(2);record('reset');
    assert.deepEqual(JSON.parse(driver.saved),JSON.parse(reference.saved));
    send(3);record('load');
    send(1);send(7);record('cancel');
    send(4);send(5);record('empty');send(0,'space');record('disabled');
    send(0);send(4);record('restore');
    assert.equal(cursor,17);
    assert.equal(cursor,reference.states.length);
    assert.equal(driver.keyCount,2);
    return {hz:schedule,observations:cursor,fields:10,presses:driver.presses,releases:driver.releases,saveMatched:true};
}
const summary={unity:report.unity,runner:'Unity InputTestFixture and standalone desktop replay',packageSha256:report.sha256,
    scriptSha256:digest(readFileSync(resolve(dir,'Project/Assets/Bridge.js'))),
    schedules:schedules.map(run)};
if(process.argv.includes('--write'))writeFileSync('Validation/rebinding.json',JSON.stringify(summary,null,2)+'\n');
console.log(summary.schedules);
