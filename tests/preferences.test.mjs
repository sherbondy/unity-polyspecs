import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function start(data=new Map(),options={}){
    const store={has:k=>data.has(k),getString:k=>data.get(k),putString:(k,v)=>data.set(k,v),
        remove:k=>data.delete(k),getAllKeys:()=>Array.from(data.keys()),...options};
    const s=polyScene({v:1,nodes:[],preferences:true},[],{store});
    return (name,...args)=>s.call('PlayerPrefs',name,null,args);
}
test('PlayerPrefs keeps Unity 6.7 scalar types across relaunch, including IEEE special values',()=>{
    const storage=new Map();
    const set=start(storage);
    // Default arguments, replacement and mismatched getter results recorded
    // against one unique, subsequently deleted key in the Unity Editor.
    function read(present,i=-789,f=1.25,s='missing'){
        const get=start(storage);
        assert.equal(get('HasKey','k'),+present);
        assert.equal(get('GetInt','k',-789),i);
        assert.equal(get('GetFloat','k',1.25),f);
        assert.equal(get('GetString','k','missing'),s);
    }
    read(false);
    set('SetInt','k',-123456789);read(true,-123456789);
    set('SetString','k','42.25');read(true,undefined,undefined,'42.25');
    for(const n of [3.75,-0,NaN,-Infinity,Infinity,1/7]){
        set('SetFloat','k',n);set('Save');read(true,undefined,Math.fround(n));
    }
    for(const [raw,want] of [['hello\0world','hello'],['',''],[null,''],['🌏','🌏']]){
        set('SetString','k',raw);read(true,undefined,undefined,want);
    }
    set('DeleteKey','k');read(false);
    assert.equal(set('GetInt','k'),0);
    assert.equal(set('GetFloat','k'),0);
    assert.equal(set('GetString','k'),'');
    assert.equal(set('GetString','k',null),'');
});
test('An untyped existing score can be used, overwritten or deleted without resurfacing',()=>{
    const storage=new Map([['best','6'],['name','Nia'],['producer','lens']]);
    let p=start(storage);
    assert.equal(p('GetInt','best',-1),6);
    assert.equal(p('GetInt','name',-1),-1);
    p('SetInt','best',8);p('Save');
    p=start(storage);
    assert.equal(p('GetInt','best'),8);
    p('DeleteKey','best');
    assert.equal(start(storage)('GetInt','best',-1),-1);
    p('DeleteAll');
    assert.equal(start(storage)('HasKey','name'),0);
    assert.equal(storage.get('producer'),'lens');
});
test('Deleting preferences cannot read, change or remove other namespaces in the same store',()=>{
    const data=new Map([['PolySpecs.File/zone','A'],['PolySpecs.FileIndex','B'],
        ['PolySpecs.Anchors.1/17','1native'],['PolySpecs.Prefs.1/reset','1']]);
    const original=new Map(data),p=start(data);
    for(const key of original.keys()){
        assert.equal(p('GetString',key,'no'),'no');
        assert.equal(p('HasKey',key),0);
        p('SetString',key,'new');
        assert.equal(p('GetString',key),'new');
        p('DeleteKey',key);
        assert.equal(data.get(key),original.get(key));
        p('SetString',key,key);
    }
    p('SetString','__proto__','test');
    p('DeleteAll');p('DeleteAll');
    assert.deepEqual(data,original);
    assert.equal(start(data)('HasKey','__proto__'),0);
});
test('A rejected PlayerPrefs write leaves the previous value and quota handler in place',()=>{
    const data=new Map(),prior=()=>assert.fail('unexpected global callback');
    let handle,mode='none';
    const p=start(data,{onStoreFull:prior,getSizeInBytes:()=>0,getMaxSizeInBytes:()=>512,
        putString(k,v){
            handle=this;
            if(mode==='drop')return;
            data.set(k,v);
            if(mode==='full')this.onStoreFull();
        }});
    p('SetInt','score',6);
    for(mode of ['drop','full']){
        assert.throws(()=>p('SetInt','score',9),e=>e.managed&&e.$type==='PlayerPrefsException');
        assert.throws(()=>p('SetInt','new',9),e=>e.managed&&e.$type==='PlayerPrefsException');
        assert.equal(handle.onStoreFull,prior);
        assert.equal(p('GetInt','score'),6);
        assert.equal(p('HasKey','new'),0);
    }
});
