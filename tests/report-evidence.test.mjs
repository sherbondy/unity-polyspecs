import test from 'node:test';
import assert from 'node:assert/strict';
import {compareBuild} from '../docs/web/report-evidence.js';

const owner='UnityEngine.Experiment';
const method=arg=>'Flip('+arg+')->System.Boolean';
const entry=(arg,paths)=>({owner,method:method(arg),paths});
const report=apiReferences=>({unity:'6000.7.1f1',apiReferences});
test('a report matches exact overloads and the implementation path executed by a public replay',()=>{
    const inventory=[
        entry('System.Int32',[['count',0,'Binding'],['pair',-1,'C#']]),
        entry('System.Single',[['other',12,'Binding'],['other',3,'C#']]),
        entry('System.Object',[['boxed',1,'C#']]),
        entry('System.Double',[['staged',-1,'Binding']]),
        entry('System.Boolean',[]),
        entry('System.Byte',[['octet',33,'Binding']]),
        entry('System.Char',[['chars',9,'Binding']]),
        entry('System.UInt32',[['signed',1,'Binding']]),
        entry('System.UInt16',[])
    ];
    const refs=Object.fromEntries(inventory.slice(0,8).map((e,i)=>[owner+'::'+e.method,
        ['binding','managed','binding','binding','managed','seen','blocked','unavailable'][i]]));
    const input=report({...refs,[owner+'::@state']:'field','Other.Name::Flip()->System.Boolean':'managed',
        [owner+'::'+method('System.Int64')]:'binding'});
    const {rows,...stats}=compareBuild(input,inventory);
    assert.deepEqual(stats,{matched:2,pending:3,unresolved:3,outside:2,fields:1});
    assert.equal(rows.size,8);
    assert.deepEqual(rows.get(inventory[7]),{status:'inspect',path:'Unavailable'});
    assert.deepEqual(rows.get(inventory[2]),{status:'test',path:'Binding'});
    assert.deepEqual(rows.get(inventory[6]),{status:'inspect',path:'Blocked'});
    assert(!rows.has(inventory[8]));
    assert.equal(input.apiReferences['Other.Name::Flip()->System.Boolean'],'managed');
    assert(!JSON.stringify(stats).includes('Other.Name'));
});
test('empty reports stay empty and malformed or incompatible reports never supply labels',()=>{
    for(const input of [null,{},[],report(null),report([]),report('x'),report({wrong:'field'}),
        {unity:'6000.2.6f2',apiReferences:{}},report({'A::B':'constructor'}),report({'A::B':['binding']}),
        report(JSON.parse('{"__proto__":"managed"}')),report({'A::B':'<script>secret</script>'})])
        assert.throws(()=>compareBuild(input,[]),e=>!e.message.includes('secret'));
    assert.equal(compareBuild(report({}),[]).rows.size,0);
    const large=report(Object.fromEntries(Array.from({length:30000},(_,n)=>['Local::M'+n,'managed'])));
    assert.equal(compareBuild(large,[]).outside,30000);
});
