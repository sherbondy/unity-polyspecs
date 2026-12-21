import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const ids=a=>Array.from(a,c=>c.$node.id);
function tree(template=false,sleep=false){
    const nodes=[0,1,2,2,1,5,5].map((parent,i)=>({
        id:i+1,parent,active:![3,4,6].includes(i)&&(i>0||!sleep),prefab:template
    }));
    const s=polyScene({v:1,orderedEntities:true,nodes},[]);
    const query=(id,method,all)=>{
        const go=s.map[id].components.GameObject;
        return s.call('GameObject','GetComponent'+method,go,all==null?[]:[+all],'Transform');
    };
    return {s,query};
}

// Seven objects in a nested prefab, a live clone, and a sleeping clone.
// Rows come from running both single and array queries in the 6.7 player.
for(const [kind,asset,asleep] of [['prefab',true,false],['awake',false,false],['inactive',false,true]]){
    test('Component lookup respects child and ancestor traversal in the '+kind+' tree',()=>{
        const {query,s}=tree(asset,asleep);
        const descendants=[[1,2,3],[2,3],[3],[4],[5,6],[6],[7]];
        const relatives=[[1],[2,1],[3,2,1],[2,1],[1],[1],[1]];
        const complete=[[1,2,3,4,5,6,7],[2,3,4],[3],[4],[5,6,7],[6],[7]];
        const parents=[[1],[2,1],[3,2,1],[4,2,1],[5,1],[6,5,1],[7,5,1]];
        for(let k=0;k<7;k++){
            const i=k+1,ancestors=asset||asleep?[]:relatives[k];
            for(const value of [undefined,false,true]){
                const kids=value?complete[k]:descendants[k],up=value?parents[k]:ancestors;
                assert.deepEqual(ids(query(i,'sInChildren',value)),kids);
                assert.deepEqual(ids(query(i,'sInParent',value)),up);
                assert.equal(query(i,'InChildren',value)?.$node.id,kids[0]);
                assert.equal(query(i,'InParent',value)?.$node.id,up[0]);
            }
            assert.equal(query(i,'').$node.id,i);
        }
        const find=include=>ids(s.call('Object','FindObjectsByType',null,[include,1],'Transform'));
        assert.deepEqual(find(0),asset||asleep?[]:[1,2,3]);
        assert.deepEqual(find(1),asset?[]:complete[0]);
    });
}

function controls(){
    const tag=()=>({type:'Tag',fields:{}});
    const types={Tag:{},$factory:{Tag:{kind:'script'}},$bases:{Tag:['Component','Behaviour','MonoBehaviour']}};
    const nodes=[
        {id:24,name:'First',active:false,scripts:[tag(),tag()]},
        {id:7,name:'Second',scripts:[tag()]},
        {id:8,name:'Palette',prefab:true,scripts:[tag()]},
        {id:3,name:'Third',scripts:[tag()]}
    ];
    const s=polyScene({v:1,orderedEntities:true,entityBits:64,nodes,types},[]);
    const obj=(name,args=[],type)=>s.call('Object',name,null,args,type);
    const many=(include=0,sort=1)=>obj('FindObjectsByType',[include,sort],'Tag');
    const first=include=>obj('FindFirstObjectByType',[include],'Tag');
    const numeric=c=>s.call('Object','GetEntityId',c,[]).m_rawData;
    return {s,obj,many,first,numeric};
}
test('Reading hashes in reverse order has no effect on ordered queries or inactive filtering',()=>{
    const {s,obj,many,first,numeric}=controls();
    const original=[...s.map[24].scripts,...s.map[7].scripts,...s.map[3].scripts];
    for(const c of [...original].reverse())numeric(c);
    assert.equal(first(0),original[2]);
    assert.equal(first(1),original[0]);
    assert.equal(s.call('Object','FindFirstObjectByType',null,['Tag',1]),original[0]);
    assert.deepEqual(ids(many(1)),[24,24,7,3]);
    assert.deepEqual(ids(many(0)),[7,3]);
    assert.equal(obj('FindAnyObjectByType',[0],'Tag'),original[2]);
    const handles=original.map(numeric);
    assert.equal(new Set(handles).size,4);
    assert.deepEqual(handles.slice().sort((a,b)=>a-b),handles);
});
test('A new component sorts after registered siblings and a destroyed component cannot win a query',()=>{
    const {s,obj,many,first,numeric}=controls();
    const go=s.map[7].components.GameObject;
    const old=s.map[7].scripts[0],third=s.map[3].scripts[0];
    const added=s.call('GameObject','AddComponent',go,['Tag']);
    numeric(added);
    assert.deepEqual(ids(many(0,0)),[7,7,3]);
    assert.deepEqual(ids(many(0)),[7,3,7]);
    assert.equal(first(0),old);
    obj('DestroyImmediate',[old]);
    assert.equal(first(0),third);
    assert.deepEqual(ids(many(0)),[3,7]);
    const clone=obj('Instantiate',[s.map[8].components.GameObject]);
    assert.equal(first(0),third);
    assert.deepEqual(ids(many(0)),[3,7,clone.$node.id]);
    obj('DestroyImmediate',[go]);
    assert.deepEqual(ids(many(0)),[3,clone.$node.id]);
});
