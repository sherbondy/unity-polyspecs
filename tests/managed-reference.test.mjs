import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function graph(count=2){
    const fields={head:{$local:0},list:[{$local:1},null,{$local:0},{$local:1}],
        pair:{$type:'Pair',$struct:true,first:{$local:0},second:{$local:1}},
        $references:Array.from({length:count},(_,i)=>({
            $type:i%2?'Weight':'Factor',number:i,next:{$local:(i+1)%count}
        }))};
    const schema={ctor:0,$before:1,$after:2,$fields:['number','next']};
    const doc={v:1,nodes:[1,2].map(id=>({id,scripts:[{type:'Host',fields}]})),
        types:{Host:{$after:3,$fields:['head','list','pair']},
            $data:{Weight:schema,Factor:schema,Pair:{$fields:['first','second']}}}};
    const trace=[];
    const s=polyScene(doc,[
        (_, [self])=>{self.built=true;self.writes=0;self.reads=0},
        (_, [self])=>{self.writes++},
        (_, [self])=>{
            assert.ok(self.built&&self.next.built);
            assert.equal(typeof self.next.number,'number');
            self.reads++;
            trace.push(self.number);
        },
        (_, [self])=>{trace.push('host');assert.equal(self.head.reads,1)}
    ]);
    const first=s.map[1].scripts[0],second=s.map[2].scripts[0];
    const clone=host=>s.call('Object','Instantiate',null,[host]);
    return {s,first,second,clone,trace};
}

test('Managed reference identity is local to a host, including arrays, inline structs and cycles',()=>{
    const {first:a,second:b,clone,trace}=graph();
    assert.deepEqual(trace,[1,0,'host',1,0,'host']);
    assert.notEqual(a.head,b.head);
    a.head.number=17;
    const c=clone(a);
    assert.deepEqual(trace.slice(6),[1,17,'host']);
    assert.notEqual(c.head,a.head);
    assert.equal(c.head.number,17);
    assert.equal(a.head.writes,1);
    assert.equal(a.head.next.writes,1);
    assert.equal(b.head.writes,0);
    assert.equal(c.head.writes,0);
    for(const host of [a,b,c]){
        assert.equal(host.head.next.next,host.head);
        assert.equal(host.list[1],null);
        assert.equal(host.head,host.list[2]);
        assert.equal(host.list[0],host.list[3]);
        assert.equal(host.pair.first,host.head);
        assert.equal(host.pair.second,host.head.next);
        assert.equal(host.head.$type,'Factor');
        assert.equal(host.head.next.$type,'Weight');
    }
    c.head.next.number=41;
    assert.equal(a.head.next.number,1);
});

test('A long circular graph copies iteratively and calls each receiver exactly once',()=>{
    const length=4096;
    const {first,clone,trace}=graph(length);
    const copy=clone(first);
    let a=first.head,b=copy.head;
    for(let i=0;i<length;i++,a=a.next,b=b.next){
        assert.notEqual(a,b);
        assert.equal(a.number,i);
        assert.equal(b.number,i);
        assert.equal(a.writes,1);
        assert.equal(b.reads,1);
    }
    assert.equal(b,copy.head);
    assert.equal(trace.length,3*(length+1));
});

test('Inline scene fields populate constructor-owned instances including nested references and prefab clones',()=>{
    let constructors=0;
    const model=()=>({$type:'Settings',privateStamp:++constructors,gravity:2,
        fine:{$type:'Tuning',strength:1}});
    const fields={configuration:{$type:'Settings',gravity:3,fine:{$type:'Tuning',strength:.8}},
        head:{$local:0},$references:[{$type:'Settings',gravity:9}]};
    const s=polyScene({v:1,nodes:[{id:1,scripts:[{type:'Client',fields}]}],
        types:{Client:{$init:0,$fields:['configuration','head']},
            $data:{Settings:{ctor:1,$fields:['gravity','fine']},Tuning:{$fields:['strength']}}}},[
        (_, [self])=>{
            self.configuration=self.saved=model();
            self.tuning=self.configuration.fine;
            self.head=self.oldReference=model();
        },
        (_, [settings])=>Object.assign(settings,model())
    ]);
    const first=s.map[1].scripts[0];
    assert.equal(first.configuration,first.saved);
    assert.equal(first.configuration.fine,first.tuning);
    assert.equal(first.configuration.gravity,3);
    assert.equal(first.tuning.strength,.8);
    assert.notEqual(first.oldReference,first.head);
    assert.equal(first.head.gravity,9);
    assert.equal(constructors,3);
    first.configuration.gravity=5;
    const clone=s.call('Object','Instantiate',null,[first]);
    assert.notEqual(clone.saved,first.configuration);
    assert.equal(clone.configuration,clone.saved);
    assert.equal(clone.tuning,clone.configuration.fine);
    assert.equal(clone.saved.gravity,5);
    assert.equal(clone.tuning.strength,.8);
    assert.notEqual(clone.head,first.head);
    assert.notEqual(clone.head,clone.oldReference);
    assert.equal(constructors,6);
    assert.notEqual(clone.configuration.privateStamp,first.configuration.privateStamp);
});

test('Component initializers can share an inline data object before Awake without aliasing SerializeReference',()=>{
    const shared={$type:'Model',scale:1.5};
    const s=polyScene({v:1,nodes:[
        {id:1,scripts:[{type:'Reader',fields:{}}]},
        {id:2,scripts:[{type:'Writer',fields:{model:{$type:'Model',scale:.9}}}]}
    ],types:{Reader:{$init:0,Awake:1},Writer:{$init:0},$data:{Model:{$fields:['scale']}}}},[
        (_, [self])=>{self.model=shared},
        (_, [self])=>{self.atAwake=self.model.scale}
    ]);
    assert.equal(s.map[1].scripts[0].atAwake,.9);
    assert.equal(s.map[2].scripts[0].model,shared);
});

test('Inline lists resize in place while nested elements only survive transfers of the same size',()=>{
    const entry=() => ({$type:'Step',original:1,speed:2});
    const init=()=>({$type:'Step',speed:9});
    const fields={one:[init()],two:[init(),init()],keep:[init()],grow:[init(),init()],drop:[]};
    const s=polyScene({v:1,collections:true,nodes:[{id:1,scripts:[{type:'Pilot',fields}]}],
        types:{Pilot:{$init:0,$fields:Object.keys(fields)},$data:{Step:{$fields:['speed']}}}},[
        (s,[pilot])=>{
            pilot.prior={};
            for(const name of Object.keys(fields)){
                const old=entry();
                const list=name==='one'||name==='two'?[old]:s.collections.create('List',[old]);
                pilot.prior[name]={old,list};
                pilot[name]=list;
            }
        }
    ]);
    const pilot=s.map[1].scripts[0];
    const clone=s.call('Object','Instantiate',null,[pilot]);
    for(const obj of [pilot,clone]){
        for(const [name,{list,old}] of Object.entries(obj.prior)){
            const kept=name==='one'||name==='keep';
            assert.equal(obj[name]===list,name!=='two',name);
            assert.equal(obj[name][0]===old,kept,name);
            assert.equal(old.speed,kept?9:2,name);
            assert.equal(obj[name].length,fields[name].length,name);
            if(name!=='drop')assert.equal(obj[name].at(-1).speed,9,name);
            if(obj===clone)assert.notEqual(obj[name],pilot[name]);
        }
    }
});
