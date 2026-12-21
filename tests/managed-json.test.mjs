import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

function saveGame(){
    const trace=[];
    const programs=[
        (_,args)=>{trace.push('new');args[0].p=36},
        (_,args)=>trace.push('b'+args[0].p),
        (_,args)=>trace.push('a'+args[0].p),
        ()=>trace.push('B'),
        (_,args)=>trace.push(args[0].main?.following?.following===args[0].main?'A':'empty'),
        ()=>{throw Error('unrelated type was constructed')}
    ];
    const s=polyScene({v:1,nodes:[],types:{$bases:{Page:['Base','ITask']}},storage:{
        Host:{before:3,after:4,fields:[['version','Int32'],['main','@Base'],['more','+@ITask'],['extra','@System.Object']]},
        Page:{managed:['Page','Survey','Sample'],ctor:0,before:1,after:2,fields:[['n','Int32'],['following','@Base'],['p','Int32']]},
        Other:{managed:['Other','Survey','Sample'],ctor:5,fields:[]},
        Hidden:{ctor:5,fields:[]},
        Inline:{fields:[['entry','Page'],['a','[Page'],['list','+Page']]},
        Nested:{fields:[['book','Host']]}
    }},programs);
    const json=(name,args,t)=>s.call('JsonUtility',name,null,args,t);
    return {trace,write:(val,pretty=false)=>json('ToJson',[val,pretty]),
        read:(text,type='Host')=>json('FromJson',[text],type),
        over:(text,val)=>json('FromJsonOverwrite',[text,val])};
}
const type={class:'Page',ns:'Survey',asm:'Sample'};
function fixture(){
    return {version:13,main:{rid:1000},more:[{rid:1001},{rid:-2},{rid:1000},{rid:1001}],extra:{rid:1001},
        references:{version:2,RefIds:[
            {rid:-2,type:{class:'',ns:'',asm:''},data:{}},
            {rid:1000,type,data:{n:1,following:{rid:1001},p:21}},
            {rid:1001,type,data:{n:2,following:{rid:1000},p:22}}
        ]}};
}
test('JsonUtility preserves a shared, cyclic graph and runs each callback once per round trip',()=>{
    const {trace,write,read,over}=saveGame();
    const doc=fixture(),str=JSON.stringify(doc);
    const obj=read(str);
    assert.deepEqual(trace,['new','new','a21','a22','A']);
    assert.equal(obj.main,obj.more[2]);assert.equal(obj.main.following,obj.extra);
    assert.equal(obj.main.following.following,obj.main);
    assert.equal(obj.extra,obj.more[0]);assert.equal(obj.more[0],obj.more[3]);assert.equal(obj.more[1],null);
    trace.length=0;
    assert.equal(write(obj),str);
    assert.deepEqual(trace,['B','b21','b22']);
    assert.deepEqual(JSON.parse(write(obj,true)),doc);
    const p=obj.main,l=obj.more;
    trace.length=0;
    over('{"version":14}',obj);
    assert.deepEqual(trace,['A']);
    assert.equal(obj.version,14);assert.equal(obj.main,p);assert.equal(obj.more,l);
    over(str,obj);
    assert.notEqual(obj.main,p);assert.equal(obj.more,l);
    assert.equal(obj.main.following,obj.extra);assert.equal(obj.main,obj.more[2]);
    const nested=read(JSON.stringify({book:{version:13,main:{rid:1000}},references:doc.references}),'Nested');
    assert.equal(nested.book.main.following.following,nested.book.main);
    assert.ok(JSON.parse(write(nested)).references);
    assert.equal(JSON.parse(write(nested)).book.references,undefined);
});
test('Save data cannot invoke unknown constructors, inject metadata or substitute incompatible types',()=>{
    for(const bad of [{...type,asm:'Foreign'},{...type,ns:'Other'},{...type,class:'Hidden'},
        {...type,class:'Object'},{...type,class:'Other'},{...type,class:'__proto__'},null]){
        const {read,trace}=saveGame();
        const input={main:{rid:1},references:{version:2,RefIds:[
            {rid:1,type:bad,data:{$type:'Page',$node:17}},{rid:3,type:{...type,class:'Other'},data:{}}
        ]}};
        assert.equal(read(JSON.stringify(input)).main,null);
        assert.deepEqual(trace,['empty']);
    }
    const {read}=saveGame(),copy=fixture();
    copy.references.RefIds.push(copy.references.RefIds[1]);
    assert.throws(()=>read(JSON.stringify(copy)),/Duplicate managed reference ID/);
    assert.equal(read('{"main":{"rid":false}}').main,null);
    assert.equal(read('{"version":42,"version":2}').version,42);
    assert.equal(read('{"version":42,"version":17,"__proto__":{"version":3}}').version,42);
    assert.throws(()=>read('{"version":1,"version":invalid}'),/Invalid JSON/);
});
test('Reference IDs may use the full signed 64-bit range and need not be sorted',()=>{
    const {read,write}=saveGame(),doc=fixture();
    doc.references.RefIds.reverse();
    const str=JSON.stringify(doc).replaceAll('1000','9223372036854775806').replaceAll('1001','9223372036854775807');
    const a=read(str);
    assert.equal(a.main.n,1);assert.equal(a.extra.n,2);assert.notEqual(a.main,a.extra);
    assert.deepEqual(JSON.parse(write(a)),fixture());
    const rows=[];
    for(let i=0;i<1200;i++)rows.push({rid:i,type,data:{n:i,following:{rid:(i+1)%1200}}});
    const cycle=read(JSON.stringify({main:{rid:0},references:{version:2,RefIds:rows}}));
    let c=cycle.main;
    for(let i=0;i<1200;i++){assert.equal(c.n,i);c=c.following}
    assert.equal(c,cycle.main);
    assert.equal(JSON.parse(write(cycle)).references.RefIds.length,1201);
});
test('Overwrite keeps same-length objects, resets resized entries and preserves list identity',()=>{
    const {read,over}=saveGame();
    const record=read('{"a":[{"n":8}],"list":[{"n":9}]}','Inline');
    const {a,list,entry}=record,left=a[0],right=list[0];
    over('{"entry":null,"a":[{}],"list":[{}]}',record);
    assert.equal(record.a,a);assert.equal(list,record.list);assert.equal(record.entry,entry);
    assert.equal(record.a[0],left);assert.equal(list[0],right);
    assert.equal(left.n,8);assert.equal(right.n,9);
    over('{"a":[{},{}],"list":[{},{}]}',record);
    assert.notEqual(record.a,a);assert.equal(list,record.list);
    assert.notEqual(record.a[0],left);assert.notEqual(list[0],right);
    assert.equal(record.a[0].n,0);assert.equal(list[0].p,36);
});

test('JSON scene handles resolve exact live objects of an assignable type only',()=>{
    const s=polyScene({v:1,resourceIndex:true,files:true,entityBits:64,nodes:[{id:1,name:'Pilot'}],
        storage:{Session:{fields:[['actor','&GameObject'],['pivot','&Transform'],['source','&Object']]}}},[]);
    const node=s.map[1],actor=node.components.GameObject,pivot=node.components.Transform;
    const encode=()=>s.call('JsonUtility','ToJson',null,[{$type:'Session',actor,pivot,source:actor}]);
    const decode=str=>s.call('JsonUtility','FromJson',null,[str],'Session');
    const saved=encode(),raw=JSON.parse(saved),data=decode(saved);
    assert.equal(data.actor,actor);assert.equal(data.pivot,pivot);assert.equal(data.source,actor);
    assert(raw.actor.instanceID>0&&raw.actor.instanceID!==raw.pivot.instanceID);
    assert.equal(decode(JSON.stringify({pivot:raw.actor})).pivot,null);
    assert.equal(decode('{"actor":{"instanceID":9223372036854775807}}').actor,null);
    s.call('Object','DestroyImmediate',null,[actor]);
    assert.equal(decode(saved).actor,null);
    assert.equal(JSON.parse(encode()).actor.instanceID,0);
});

test('Nested curve, gradient, pose, mask, hash, grid bounds and corners round trip with Unity field names',()=>{
    const s=polyScene({v:1,nodes:[],curves:true,hashes:true,int64:true,values:true,
        storage:{MapData:{fields:[['curve','AnimationCurve'],['gradient','Gradient'],['pose','Pose'],['mask','LayerMask'],
            ['hash','Hash128'],['bounds','BoundsInt'],['box','RectInt'],['borders','RectOffset']]}}},[]);
    const read=(v,t='MapData')=>s.call('JsonUtility','FromJson',null,[JSON.stringify(v)],t);
    const write=obj=>JSON.parse(s.call('JsonUtility','ToJson',null,[obj]));
    const key=(time,value)=>({serializedVersion:'3',time,value,inSlope:0,outSlope:0,weightedMode:0,inWeight:0,outWeight:0});
    const curve={serializedVersion:'2',m_Curve:[key(0,-1),key(1,2)],m_PreInfinity:2,m_PostInfinity:2,m_RotationOrder:4};
    const hash={serializedVersion:'2',Hash:'0fd5a69a2a775acd50edd1b6dca8631d'};
    const pose={position:{x:2,y:3,z:4},rotation:{x:0,y:0,z:0,w:1}};
    const mask={serializedVersion:'2',m_Bits:4294967293};
    const box={x:1,y:2,width:3,height:4};
    const bounds={m_Position:{x:1,y:5,z:7},m_Size:{x:3,y:4,z:8}};
    const borders={m_Left:1,m_Right:5,m_Top:3,m_Bottom:2};
    const doc={curve,hash,pose,mask,box,bounds,borders};
    const first=read(doc),pack=write(first);
    assert.equal(first.mask,-3);
    assert.equal(first.borders.right,5);
    assert.equal(first.curve.preWrapMode,8);
    assert.equal(first.curve.postWrapMode,8);
    assert.equal(s.curves.evaluate(first.curve,.5),.5);
    for(const [key,item] of Object.entries(doc))assert.deepEqual(pack[key],item,key);
    assert.deepEqual(write(read(pack)),pack);
    assert.equal(pack.gradient.m_NumColorKeys,2);
    assert.equal(pack.gradient.ctime1,65535);
    assert.equal(pack.gradient.atime1,65535);
    const root=read({m_XMin:11,m_YMin:7,m_Width:5,m_Height:13},'RectInt');
    assert.equal(root.x,11);
    assert.equal(root.height,13);
});


import {readFileSync} from 'node:fs';

const rows=new Map(readFileSync(new URL('../Validation/Fixtures/json-values.txt',import.meta.url),'utf8')
    .trim().split(/\r?\n/).map(line=>{
        const i=line.indexOf(' {');
        assert(i>0);
        return [line.slice(0,i),line.slice(i+1)];
    }));

test('Unity scalar conversions keep exact 64-bit values, quoted numbers and real tokens distinct',()=>{
    const names=['b','y','z','c','i','u','l','n','f','d','s','ok'];
    const types=['SByte','Byte','Int16','Char','Int32','UInt32','Int64','UInt64','Single','Double','str','bool'];
    const s=polyScene({v:1,nodes:[],int64:true,storage:{Values:{fields:names.map((n,i)=>[n,types[i]])}}},[]);
    const read=text=>s.call('JsonUtility','FromJson',null,[text],'Values');
    const write=data=>s.call('JsonUtility','ToJson',null,[data]);
    const parse=t=>JSON.parse(t.replace(/"([ln])":(-?[0-9]+)/g,'"$1":"$2"').replace(/:(-?Infinity|NaN)(?=[,}])/g,':"$1"'));
    let cases=0;
    for(const [token,record] of rows){
        if(token==='simple')break;
        const input='{'+names.map(n=>'"'+n+'":'+token).join(',')+'}';
        const serialized=write(read(input));
        assert.deepEqual(parse(serialized),parse(record),token);
        assert.deepEqual(parse(write(read(serialized))),parse(record),'round trip '+token);
        cases++;
    }
    assert.equal(cases,30);
    assert.throws(()=>read('{"u":0,"ok":[0,]}'),/Invalid JSON/);
    assert.throws(()=>read('{"f":12.534oops}'),/Invalid JSON/);
    assert.equal(read('{"y":18446744073709551614}').y,254);
});

test('SerializeReference tables match the Unity player for nested managed classes, cycles, lists and nulls',()=>{
    const s=polyScene({v:1,nodes:[],storage:{
        Leaf:{managed:['RoomStudy/Leaf','','Assembly-CSharp'],fields:[['m','Int32'],['next','@Leaf']]},
        Box:{fields:[['link','@Leaf']]},Nested:{fields:[['box','Box']]},Collection:{fields:[['nodes','+@Leaf']]}
    }},[]);
    for(const [label,type] of Object.entries({simple:'Box',loop:'Box',list:'Collection',def:'Collection',nested:'Nested'})){
        const record=rows.get(label);
        const value=s.call('JsonUtility','FromJson',null,[record],type);
        const saved=s.call('JsonUtility','ToJson',null,[value]);
        assert.equal(saved,record,label);
        if(label==='list')assert.equal(value.nodes[0],value.nodes[1]);
        if(label==='nested')assert.equal(value.box.link.next,value.box.link);
        if(label==='simple')assert.equal(value.link.next,null);
    }
});

test('Curve wrap flags, two key clocks and boxed root values agree with the Unity player',()=>{
    const s=polyScene({v:1,nodes:[],values:true,curves:true,storage:{Curves:{fields:[['c','AnimationCurve'],['g','Gradient']]}}},[]);
    const read=(label,type=label)=>s.call('JsonUtility','FromJson',null,[rows.get(label)],type);
    const write=data=>JSON.parse(s.call('JsonUtility','ToJson',null,[data]));
    const custom=read('custom','Curves');
    assert.equal(custom.c.preWrapMode,2);
    assert.equal(custom.c.postWrapMode,4);
    assert.equal(custom.g.alphaKeys.length,2);
    assert.equal(custom.g.colorKeys.length,3);
    assert.deepEqual(write(custom),JSON.parse(rows.get('custom')));
    for(const type of ['Rect','BoundsInt','RectInt','LayerMask','Pose','Matrix4x4','Quaternion','Vector2Int','Vector3Int','Bounds']){
        const value=read(type);
        const boxed={$type:type,$box:true,value};
        assert.deepEqual(write(boxed),JSON.parse(rows.get(type)),type);
    }
    for(const name of ['Int32','Single','String','Int32[]','List`1']){
        const obj={$type:'System.'+name,$box:true,value:17};
        assert.deepEqual(write(obj),JSON.parse(rows.get(name)),name);
    }
});
