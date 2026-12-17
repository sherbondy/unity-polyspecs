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
