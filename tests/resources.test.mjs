import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

const file='TextAsset',request='ResourceRequest',operation='AsyncOperation';
function setup(program=[]){
    const text='Quay · 東京 🌕\n';
    const doc={v:1,scale:100,nodes:[],scenes:[{index:0,name:'Bay',path:'Bay.unity'}],
        textAssets:[{name:'North',text,size:20},{name:'Chart',text:'West',raw:'//5XAGUAcwB0AA==',size:10}],
        resources:{
            'one:TextAsset/Bay/North':{$textAsset:0},'one:Object/Bay/North':{$textAsset:0},
            'one:TextAsset/Chart':{$textAsset:1},'all:TextAsset/Bay':[{$textAsset:0},{$textAsset:1}]
        },
        addresses:[{keys:['north'],dependencies:[0],asset:{$textAsset:0},types:[file,'Object']}]};
    const s=polyScene(doc,program);
    const load=(key,mode='Load',type=file)=>s.call('Resources',mode,null,[key],type);
    const get=(x,name)=>s.call(file,'get_'+name,x,[]);
    const op=(x,name,...args)=>s.call(operation,name,x,args);
    const read=x=>s.call(request,'get_asset',x,[]);
    return {s,load,get,op,read,frame:()=>s.tick(1/60)};
}

test('Resources, Inspector, typed folder and local Addressables share file identity',()=>{
    const {s,load,frame,get}=setup();
    const item=load('Bay/North');
    const list=load('Bay','LoadAll');
    assert.equal(item,s.decode({$textAsset:0}));
    assert.equal(item,list[0]);
    assert.equal(item,load('Bay/North','Load',''));
    assert.equal(item,s.call('Resources','Load',null,['Bay/North','TextAsset']));
    list.splice(0);
    assert.equal(load('Bay','LoadAll').length,2);
    assert.equal(load('missing'),null);
    assert.equal(load('missing','LoadAll').length,0);
    assert.equal(load('Bay/North','Load','Texture2D'),null);
    const api='AddressableAssets.Addressables';
    const pending=s.call(api,'LoadAssetAsync',null,['north'],file);
    frame();
    assert.equal(s.call(pending.$type,'get_Result',pending,[]),item);
    s.call(api,'Release',null,[pending]);
    assert.equal(s.addresses.count(),0);
    assert.equal(get(item,'text'),'Quay · 東京 🌕\n');
});

test('TextAsset bytes preserve the importer data and copies are independent',()=>{
    const {s,load,get}=setup();
    const utf8=load('Bay/North'),utf16=load('Chart');
    assert.equal(s.call('System.Object','ToString',utf16,[]),'West');
    assert.equal(get(utf16,'dataSize'),10);
    const b=get(utf16,'bytes');
    assert.deepEqual([...b],[255,254,87,0,101,0,115,0,116,0]);
    b[2]=0;assert.equal(get(utf16,'bytes')[2],87);
    assert.deepEqual([...get(utf8,'bytes')],[...Buffer.from(get(utf8,'text'))]);
    const clone=s.call('Object','Instantiate',null,[utf16],file);
    assert.notEqual(clone,utf16);
    assert.equal(clone.name,'Chart(Clone)');
    assert.equal(get(clone,'bytes')[2],87);
    for(const str of ['', '🚢\0\n', 'a\0b', 'туман', '路線']){
        const x=s.call(file,'.ctor',null,[str]);
        assert.equal(get(x,'dataSize'),Buffer.byteLength(str));
        assert.deepEqual([...get(x,'bytes')],[...Buffer.from(str)]);
        assert.equal(get(s.call(file,'.ctor',null,[]),'text'),'');
    }
    const cases=[['\uFEFFhi','hi','\uFEFFhi'],['A\uD800!?Z','A�?Z','A�?Z'],
        ['A\uDC00!?Z','A�!?Z','A�!?Z'],['\uD800\uD800a','�a','�a']];
    for(const [input,text,bytes] of cases){
        const x=s.call(file,'.ctor',null,[input]);
        assert.equal(get(x,'text'),text);
        assert.deepEqual([...get(x,'bytes')],[...Buffer.from(bytes)]);
    }
    s.call('Object','DestroyImmediate',null,[clone]);
    assert.throws(()=>get(clone,'text'));
    assert.equal(get(utf16,'text'),'West');
});

test('Asynchronous requests yield across an update and allow callback changes and nested loads',()=>{
    const hooks=[];
    const {s,frame,load,op,read}=setup(hooks);
    const listen=(obj,fn)=>op(obj,'add_completed',{id:hooks.push((_,args)=>fn(args[0]))-1});
    const first=load('Chart','LoadAsync'),second=load('missing','LoadAsync');
    assert.equal(op(first,'get_isDone'),0);
    assert.equal(read(first),load('Chart'));
    const events=[],ignored={id:hooks.push(()=>assert.fail('removed listener'))-1};
    op(first,'add_completed',ignored);
    op(first,'remove_completed',ignored);
    listen(first,x=>{
        assert.equal(x,first);assert.equal(op(x,'get_progress'),1);
        events.push('chart');
        const sub=s.call('Resources','LoadAsync',null,['Bay/North',file]);
        listen(sub,r=>{assert.equal(read(r),load('Bay/North'));events.push('north')});
    });
    op(second,'set_priority',10);
    listen(second,x=>{assert.equal(read(x),null);events.push('missing')});
    assert.deepEqual(events,[]);
    s.time.timeScale=0;
    frame();
    assert.deepEqual(events,['missing','chart']);
    listen(first,x=>{assert.equal(x,first);events.push('late')});
    assert.deepEqual(events,['missing','chart','late']);
    frame();frame();
    assert.deepEqual(events,['missing','chart','late','north']);
});

test('mixed computed and literal folder queries enumerate each source asset once',()=>{
    const row=i=>({$textAsset:i});
    const s=polyScene({v:1,scale:100,nodes:[],scenes:[{index:0,name:'Bay',path:'Bay.unity'}],
        textAssets:['Top','East','South'].map(name=>({name,text:name})),
        resources:{
            'all:TextAsset/Deck/East':[row(1)],
            'all:TextAsset/deck/east/chart':[row(1)],
            'all:TextAsset/deck/south/chart':[row(2)],
            'all:TextAsset/decklog':[row(0)]
        },resourceTrees:{TextAsset:['deck/east/chart','deck/south/chart','decklog']}},[]);
    const query=path=>s.call('Resources','LoadAll',null,[path],file);
    function expect(path,ids){
        const values=query(path);
        assert.equal(values.length,ids.length);
        ids.forEach((id,i)=>assert.equal(values[i],s.decode(row(id))));
    }
    expect('',[1,2,0]);
    const group=query('DeCk');
    expect('DeCk',[1,2]);
    assert.equal(query('Deck/East')[0],group[0]);
    expect('dEcK/EasT',[1]);
    assert.equal(query('deck/south/chart')[0],group[1]);
    group.shift();
    assert.equal(query('deck').length,2);
    expect('unknown',[]);
});
