import test from 'node:test';
import assert from 'node:assert/strict';
import {channels,indexComparisons} from '../tools/probe-layouts.mjs';

const stages=[['Startup',3],['Frames',12]];
const row={summary:'Control ownership',stages,checks:2,methods:12,calls:9};
const topic={title:'Input',intro:'Check controls.',labs:{Control:row}};
const data={schema:1,topics:[topic]};
const profiles={Control:{sections:2}};
const rules=[{stride:4,phases:[1],ranges:[[0,1],[2,4]],below:.03125}];

test('float tolerances cover only named phases and fields in each frame',()=>{
    const accept=channels(stages,rules);
    for(let i=0;i<3;i++)assert.equal(accept(1,1.001,0,i),false);
    for(let j=0;j<12;j++){
        assert.equal(accept(.25,.25,1,j),true);
        assert.equal(accept(1,1.01,1,j),j%4!==1);
        assert.equal(accept(1,1.03125,1,j),false);
        assert.equal(accept(Infinity,Infinity,1,j),false);
        assert.equal(accept(NaN,0,1,j),false);
        assert.equal(channels(stages)(1,1+Number.EPSILON,1,j),false);
    }
});
test('reject ambiguous, incomplete, duplicate or unsafe field definitions',()=>{
    for(const delta of [{phases:[2]},{phases:[1,1]},{phases:[]},{phases:undefined},{phases:null},
        {stride:5},{stride:0},{stride:1.75},{ranges:[]},{ranges:[[2,1]]},{ranges:[[-1,0]]},
        {ranges:[[1,2.1]]},{ranges:[[0,5]]},{ranges:[[1,3],[2,4]]},{ranges:[[0,1,1]]},
        {below:Infinity},{below:NaN},{below:0},{below:-1},{match:true}]){
        assert.throws(()=>channels(stages,[{...rules[0],...delta}]));
    }
    for(const layout of [[],[['Late',0]],[['Stage',1.25]],[['Stage',500010],['Next',500010]]])
        assert.throws(()=>channels(layout));
    assert.throws(()=>channels(stages,rules.concat(rules)),/Overlapping/);
});
test('one definition supplies Player preflight, signed replay and the comparison table',()=>{
    const {reader,groups,entries,timed}=indexComparisons(data,profiles);
    assert.deepEqual(groups,[[topic.title,topic.intro,['control']]]);
    assert.deepEqual(entries,[['control',row.summary,reader('Control').verify]]);
    assert.equal(timed.length,0);
    const metrics=indexComparisons(data,{Control:{sections:2,timing:[8,8]}});
    assert.equal(metrics.timed.length,1);
    assert.equal(metrics.entries.length+metrics.groups.length,0);
    assert.throws(()=>reader('ControL'));
    assert.throws(()=>reader('../control'));
    const bytes=Buffer.alloc(16+4*15);
    [2,2,3,15].forEach((value,i)=>bytes.writeUInt32LE(value,4*i));
    const {checkLayout}=reader('Control');
    checkLayout(bytes);
    for(const i of [0,4,8,12]){
        const bad=Buffer.from(bytes);
        bad[i]++;
        assert.throws(()=>checkLayout(bad));
    }
    assert.throws(()=>checkLayout(bytes.subarray(0,-4)));
});
test('phase counts, entry floors, input identities and project names are checked eagerly',()=>{
    const use=(delta,title='Control')=>indexComparisons({schema:1,topics:[{...topic,
        labs:{[title]:{...row,...delta}}}]},profiles);
    for(const d of [{calls:0},{checks:-1},{methods:null},{extra:['../*']},
        {extra:['Players/Other/Runtime/Proxy.cs']},{extra:['Players/Control/Runtime/ControlTrial.cs']},
        {extra:['one.json','one.json']},{skip:true},{tolerances:[{...rules[0],phases:[0]}]}])assert.throws(()=>use(d));
    assert.throws(()=>use({},'Unknown'));
    assert.throws(()=>indexComparisons(data,{Control:{sections:1}}));
    assert.throws(()=>indexComparisons({...data,topics:[topic,topic]},profiles),/Duplicate/);
    use({extra:['Players/Control/Runtime/Source.cs','image-tracking.json']});
});

test('unmatched players can never enter the passing or timed lists',()=>{
    const index=(difference,profile={})=>indexComparisons({schema:1,topics:[{...topic,
        labs:{Control:{...row,difference}}}]},{Control:{sections:2,...profile}});
    const reason='Different corners.';
    for(const entry of [null,false,'',{reason},{missed:1},{missed:0,reason},{missed:16,reason},
        {reason:' ',missed:2},{reason,missed:1,ignore:true}])assert.throws(()=>index(entry));
    for(const profile of [{},{timing:[0,1]}]){
        const {reader,groups,entries,timed,open}=index({missed:1,reason},profile);
        assert.equal(groups.length+entries.length+timed.length,0);
        assert.equal(open.length,1);
        assert.equal(open[0].reason,reason);
        assert.equal(typeof reader('Control').verify,'function');
        assert.equal(typeof reader('Control').inspect,'function');
    }
});

test('interleaved vertices preserve exact indices, packed bytes and trailing fields',()=>{
    const layout=[['Ribbon',22],['Zero vertices',4]];
    const rule={stride:9,skip:4,ranges:[[0,3],[7,9]],below:1e-6,phases:[0]};
    const accept=channels(layout,[rule]);
    for(let i=0;i<22;i++){
        const axis=i>=4&&(i-4)%9;
        assert.equal(accept(0,5e-7,0,i),axis!==false&&(axis<3||axis>6));
        assert.equal(accept(0,-1e-6,0,i),false);
    }
    for(let i=0;i<4;i++)assert.equal(accept(0,1e-8,1,i),false);
    for(const skip of [-5,0,1,3.5,NaN,null,22,31])
        assert.throws(()=>channels(layout,[{...rule,skip}]));
    assert.throws(()=>channels(layout,[rule,{skip:0,stride:22,ranges:[[4,5]],phases:[0],below:1e-7}]),/Overlapping/);
});
