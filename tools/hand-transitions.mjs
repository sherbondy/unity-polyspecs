// Input replay for the private Unity 6.7 builds of these two clients.
// Run after both exports, using the same PhysX host as compare-native.
// This is an extra device-input test, separate from the desktop captures.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,realpathSync} from 'node:fs';
import {basename,dirname,resolve} from 'node:path';
import {hand} from './hands.mjs';
import {openDriver} from './compare-native.mjs';
import {play,root} from './runtime.mjs';

const native=openDriver();
const read=f=>readFileSync(f,'utf8');
function replay(name,run){
    const folder=resolve(root,'.work/Unity67',name,'Builds'),label=name.toLowerCase();
    const path=read(resolve(folder,'latest-'+label+'.txt')).trim();
    assert.equal(dirname(path),folder);
    assert.equal(realpathSync(path),path);
    assert.match(basename(path),new RegExp('^'+name+'-[0-9a-f]{32}$'));
    for(const f of ['scene.json','methods.js','report.json','PolySpecs.spk']){
        const file=resolve(path,f);
        assert.equal(realpathSync(file),file);
    }
    const report=JSON.parse(read(resolve(path,'report.json')));
    assert.equal(report.packageId,'dev.polyspecs.tests.'+label);
    assert.ok(report.accepted&&report.signatureVerified&&report.physX);
    assert.equal(createHash('sha256').update(readFileSync(resolve(path,'PolySpecs.spk'))).digest('hex'),report.sha256);
    const host=play(path,new Map(),{native});
    try{
        const client=host.script(name+'Trial');
        const step=()=>host.tick(1,1/30);
        function send(slot,x,z,held=false){
            host.state.spatial.update(z==null?{slot,cancel:true}:hand(slot,x,0,z,held,{ray:[x,0,0,0,0,1]}));
            step();
        }
        run(client,send,step);
        assert.ok(!client.failure,client.failure);
    }finally{host.state.physics.close()}
}

replay('Keystone',(c,send,step)=>{
    // Stop only the desktop sequence. Real pointer events and listeners
    // stay enabled. Use an unassigned action reference to sample pinch.
    c.complete=true;
    step();step();
    c.pen.m_UIPressInput.inputSourceMode=2;
    const point=(held=false,x=-.6)=>send(2,x,.36,held);
    point();point(true);
    assert.equal(c.downs,1);
    send(2,0,null);
    assert.deepEqual([c.entered,c.exited,c.ups,c.clicks||0],[1,1,1,0]);
    point();point(true);point();
    assert.equal(c.clicks,1);
    point(false,1.5);point(true);point(true,1.5);point(false,1.5);
    assert.deepEqual([c.ups,c.clicks],[3,1]);
    point();point(true);point();
    assert.deepEqual([c.downs,c.ups,c.clicks],[4,4,2]);
});

replay('Keystone',(c,send,step)=>{
    c.complete=true;
    step();step();
    const poke=z=>send(1,-.6,z);
    for(const z of [.72,.88,.94,.999,.999])poke(z);
    assert.deepEqual([c.contacts,c.downs],[1,1]);
    poke(null);poke(null);
    assert.deepEqual([c.retreats,c.ups,c.clicks||0],[1,1,0]);
    for(const z of [.94,.999,.999,.95,.94,.7])poke(z);
    assert.deepEqual([c.contacts,c.retreats,c.downs,c.ups,c.clicks],[2,2,2,2,1]);
});

replay('Keycap',(c,send,step)=>{
    // World-space UI Toolkit needs its first completed layout and pick.
    step();step();step();
    c.complete=true;
    const poke=z=>send(2,0,z);
    for(const z of [.72,.88,.94,.98,.989,.998,1.01,1.017])poke(z);
    assert.deepEqual([c.hoverIn,c.downs],[1,1]);
    poke(null);poke(null);
    assert.deepEqual([c.hoverOut,c.exits,c.left||0,c.right||0],[1,1,0,0]);
    for(const z of [.92,.94,.98,.989,.998,1.01,.95,.94,.7,.7,.7])poke(z);
    assert.deepEqual([c.hoverIn,c.hoverOut,c.enters,c.exits,c.downs,c.left,c.right||0],[2,2,2,2,2,1,0]);
});
console.log('uGUI ray, uGUI poke and UI Toolkit poke passed loss, cancellation and reacquisition.');
