import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function session(){
    const s=polyScene({v:1,nodes:[{id:1,name:'Radio',light:{enabled:false,type:'Spot'},speakers:[{playOnAwake:false}]},
        {id:2,name:'Ear',listener:{enabled:true}}],voices:{environment:true,clips:[],groups:[],
            filters:{AudioEchoFilter:{values:{delay:500,wetMix:1,dryMix:1,decayRatio:.5}}}},curves:true},[]);
    const n=s.map[1],go=n.components.GameObject;
    const add=k=>s.call('GameObject','AddComponent',go,[],k);
    const get=k=>s.call('GameObject','GetComponent',go,[],k);
    const on=c=>s.call('Behaviour','get_isActiveAndEnabled',c,[]);
    const remove=(item,now=false)=>s.call('Object',now?'DestroyImmediate':'Destroy',null,[item]);
    s.tick(1/30);
    return {s,n,add,get,on,remove};
}

test('Removing a lamp disables it before deferred lookup expires, without affecting its next owner or attached audio',()=>{
    const {s,n,add,get,on,remove}=session(),lamp=get('Light');
    assert.equal(on(lamp),0);
    s.call('Behaviour','set_enabled',lamp,[true]);
    assert.equal(on(lamp),1);
    remove(lamp);remove(lamp);
    assert.equal(get('Light'),lamp);
    assert.equal(s.call('Behaviour','get_enabled',lamp,[]),0);
    assert.equal(on(lamp),0);
    assert.equal(n.light.enabled,false);
    assert.equal(s.lamps.has(n),true);
    s.tick(1/30);
    assert.equal(s.lamps.has(n),false);
    assert.equal(get('Light'),null);
    assert.equal(lamp.$dead,true);
    const next=add('Light');
    assert.notEqual(next,lamp);
    assert.equal(on(next),1);
    assert.equal(n.light.type,'Point');
    remove(next,true);
    assert.equal(s.lamps.size,0);
    assert.equal(on(get('AudioSource')),1);
});

test('Listeners, simultaneous voices and filters survive as disabled references through the destruction frame',()=>{
    const {s,n,add,get,on,remove}=session();
    const first=get('AudioSource'),second=add('AudioSource'),ear=s.map[2].components.AudioListener;
    const effect=add('AudioEchoFilter');
    for(const c of [first,effect,ear]){
        assert.equal(on(c),1);
        remove(c);
        assert.equal(on(c),0);
        assert.equal(c.$node.components[c.$type],c);
    }
    assert.equal(first.sound.enabled,false);
    assert.equal(on(second),1);
    s.tick(1/30);
    assert.equal(get('AudioSource'),second);
    assert.equal(get('AudioEchoFilter'),null);
    assert.equal(s.map[2].components.AudioListener,undefined);
    assert.equal(n.audioFilters.length,0);
    assert.equal(n.speakers.length,1);
    for(const c of [first,effect,ear])assert(c.$dead);
    assert(!second.$dead);
});

test('A queued GameObject removal stops all of its active behaviours while the hierarchy can still be read',()=>{
    const {s,n,add,get,on,remove}=session();
    const parts=[get('AudioSource'),add('AudioSource'),add('AudioEchoFilter'),get('Light')];
    s.call('Behaviour','set_enabled',parts[3],[true]);
    for(const part of parts)assert.equal(on(part),1);
    remove(n.components.GameObject);
    assert.equal(s.active(n),true);
    for(const part of parts)assert.equal(on(part),0);
    assert.equal(get('Light'),parts[3]);
    s.tick(1/30);
    assert(!s.lamps.has(n));
    assert(n.dead);
});
