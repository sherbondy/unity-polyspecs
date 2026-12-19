import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {readFileSync} from 'node:fs';
import {crc32} from 'node:zlib';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';

const src=name=>readFileSync(new URL('../Playground/Packages/com.polyspecs.bridge/Runtime~/'+name+'.js',import.meta.url),'utf8');
const functions=runInNewContext(['utf8','unityArchive','serializedFile','archiveSchemas'].map(src).join('\n')+
    '\n;({polyUnityArchive,polySerializedFile,polyArchiveSchemas})');
const {polyUnityArchive,polySerializedFile,polyArchiveSchemas}=functions;
const fail=message=>{throw Error(message);};
const text=data=>Buffer.from(data).toString('utf8');
const codec=polyUnityArchive({crc(bytes,dst){new DataView(dst.buffer).setUint32(0,crc32(bytes),true);return 4;}},text,fail);
const reader=polySerializedFile(codec,text,fail,polyArchiveSchemas());

test('UnityFS 9 block offsets address physical bytes independently of logical order and alignment',()=>{
    const part=131072,total=part*2+257;
    const src=Uint8Array.from({length:total},(_,i)=>((i>>>13)+i*17)&255);
    const data={format:9,data:src,hash:new Uint8Array(16),player:'5.x.x',engine:'6000.7.1f1',
        files:[{kind:4,pos:0,len:total,path:'CAB-large'}]};
    const expected=crc32(src),packed=Buffer.from(codec.repack(data,0));
    assert.equal(packed.readUInt32BE(8),9);
    const {format,blocks,files,extract}=codec.read(packed,expected);
    assert.equal(format,9);
    assert.equal(files.length,1);
    assert.deepEqual(Buffer.from(extract(files[0])),Buffer.from(src));
    assert.deepEqual(Array.from(blocks,k=>k.pos),[0,part,part*2]);
    // Insert a physical gap and move the first two blocks. Directory entries
    // and their CRC still describe the same uncompressed content.
    const payload=Math.ceil((64+packed.readUInt32BE(37))/16)*16;
    const file=Buffer.concat([packed.subarray(0,payload),packed.subarray(payload+part,payload+2*part),
        Buffer.alloc(16,0x84),packed.subarray(payload,payload+part),packed.subarray(payload+part*2)]);
    file.writeUInt32BE(file.length,33);
    const at=n=>64+20+n*18+10+4;
    file.writeUInt32BE(part+16,at(0));
    file.writeUInt32BE(0,at(1));
    file.writeUInt32BE(2*part+16,at(2));
    const shifted=Buffer.concat([Buffer.alloc(53),file]);
    const moved=codec.read(shifted,expected,53);
    assert.deepEqual(Buffer.from(moved.data),Buffer.from(src));
    const tail=Buffer.from(file);
    tail.writeUInt32BE(part+16,at(1));
    assert.throws(()=>codec.read(tail),/Overlapping/);
    tail.writeUInt32BE(file.length,at(1));
    assert.throws(()=>codec.read(tail),/oversized/);
    tail.writeUInt32BE(0x200000,at(1)-4);
    assert.throws(()=>codec.read(tail),/too large/);
    file[payload]^=1;
    assert.throws(()=>codec.read(file,expected),/CRC/);
});

if(process.env.POLYSPECS_ARCHIVE_DRIVER){
    const native=createRequire(import.meta.url)(resolve(process.env.POLYSPECS_ARCHIVE_DRIVER));
    const host=polyUnityArchive(native,text,fail);
    for(const format of [8,9])test('native UnityFS '+format+' repacks cross block boundaries without changing bytes',()=>{
        const part=131072,src=Buffer.alloc(part*3+17),digest=Buffer.alloc(16);
        // Exercise an incompressible chunk alongside runs and a very short tail.
        let state=0x46012;
        for(let i=0;i<part;i++){
            state=(Math.imul(1664525,state)+1013904223)>>>0;
            src[i+part]=state>>>24;
        }
        src.fill(0xab,part*2);
        assert.equal(native.hash(src,digest),16);
        const file={kind:4,pos:part-3,len:part+33,path:'CAB-shared'};
        const source={format,data:src,hash:digest,player:'5.x.x',engine:'6000.7.1f1',files:[file]};
        const compressed=host.repack(source,2);
        assert(compressed.length<part*2);
        const container=Buffer.concat([Buffer.alloc(37),compressed,Buffer.alloc(23)]);
        const loaded=host.read(container,crc32(src),37);
        assert.equal(loaded.blocks.length,4);
        assert.equal(loaded.format,format);
        assert.deepEqual(Buffer.from(loaded.hash),digest);
        assert.deepEqual(Buffer.from(loaded.extract(loaded.files[0])),src.subarray(file.pos,file.pos+file.len));
        assert.deepEqual(Buffer.from(host.read(host.repack(loaded,0),crc32(src)).data),src);
        assert.throws(()=>host.read(container,1,37),/CRC/);
        assert.throws(()=>native.crc(new Float32Array(2),Buffer.alloc(4)),/Uint8Array/);
        assert.equal(native.lz4(src,src),-1);
    });
}

function compactFile({link=0,cycle=false,missing=false,broken=false,align=true}={}){
    const parts=[],u8=n=>Buffer.from([n]),i32=n=>{const b=Buffer.alloc(4);b.writeInt32LE(n);return b};
    const word=n=>Buffer.alloc(16,n);
    function tree(id,nodes,keys){
        let strings='';
        function index(s){const o=strings.length;strings+=s+'\0';return o}
        const bytes=nodes.map(([level,type,name,n,shared,aligned],i)=>{
            const b=Buffer.alloc(32);
            b.writeUInt16LE(1);b[2]=level;b[3]=shared===undefined?0:32;
            b.writeInt32LE(index(type),4);b.writeInt32LE(index(name),8);
            b.writeInt32LE(n,12);b.writeInt32LE(i,16);
            if(aligned)b.writeInt32LE(16384,20);
            if(shared!==undefined)b.writeInt32LE(shared,24);
            return b;
        });
        const block=Buffer.concat([Buffer.from('mhtt'),i32(broken?73:33),i32(nodes.length),i32(strings.length),
            ...bytes,Buffer.from(strings),i32(keys.length),...keys.map(word)]);
        parts.push(word(id),i32(block.length),block);
    }
    parts.push(Buffer.from('6000.7.1f1\0'),i32(2),u8(1),i32(1),i32(1),u8(0),u8(255),u8(255),word(8));
    tree(1,[[0,'GameObject','Base',12],[1,'Point','left',1,link,align],[1,'Point','right',1,0,align],
        [1,'int','total',4]],[missing?7:2]);
    parts.push(i32(0),i32(1));
    const pos=Buffer.concat(parts).length;
    parts.push(Buffer.alloc((4-pos%4)%4),i32(42),i32(1),i32(0),i32(0),i32(12),i32(0));
    parts.push(i32(0),i32(0),i32(0),i32(1));
    tree(2,[[0,'Point','Base',1],[1,cycle?'Point':'UInt8','x',1,cycle?0:undefined]],cycle?[1]:[]);
    const metadata=Buffer.concat([...parts,u8(0)]);
    const header=Buffer.alloc(48),offset=Math.ceil((48+metadata.length)/16)*16;
    header.writeUInt32BE(26,8);header.writeUInt32BE(metadata.length,20);
    header.writeUInt32BE(offset+12,28);header.writeUInt32BE(offset,36);
    return Buffer.concat([header,metadata,Buffer.alloc(offset-48-metadata.length),i32(6),i32(7),i32(13)]);
}

test('format 26 resolves shared field names and per-use alignment before object decoding',()=>{
    const data=reader.metadata(compactFile());
    assert.equal(data.format,26);
    const row=data.objects.get('42:1');
    const v=reader.readObject(row);
    assert.deepEqual([v.left.x,v.right.x,v.total],[6,7,13]);
    assert.notEqual(v.left,v.right);
    assert.equal(row.info.flat.length,6);
    assert(!row.info.flat.some(n=>n[5]&32));
    const bad=reader.metadata(compactFile({align:false}));
    assert.throws(()=>reader.readObject(bad.objects.get('42:1')),/trailing bytes/);
});

test('compact type dictionaries cannot resolve invalid indices, cycles or foreign references',()=>{
    reader.metadata(compactFile());
    assert.throws(()=>reader.metadata(compactFile({link:1})),/index/);
    assert.throws(()=>reader.metadata(compactFile({missing:true})),/Missing/);
    assert.throws(()=>reader.metadata(compactFile({cycle:true})),/cyclic/);
    assert.throws(()=>reader.metadata(compactFile({broken:true})),/encoding/);
    const bytes=compactFile();
    for(const n of [0,12,48,120,bytes.length-1])assert.throws(()=>reader.metadata(bytes.subarray(0,n)));
    bytes.writeUInt32BE(27,8);
    assert.throws(()=>reader.metadata(bytes),/version/);
});


// A registry with a null slot and distinct IDs above 2^53 whose low
// words differ by one. The records point at each other.
function registryRow({version=3,duplicate=false,missing=false,zero=false,delta=0,slot=0,extra=0}={}){
    const n=x=>{const b=Buffer.alloc(4);b.writeInt32LE(x);return b;};
    const s=x=>Buffer.concat([n(x.length),Buffer.from(x),Buffer.alloc((4-x.length%4)%4)]);
    const rid=x=>Buffer.concat([n(x),n(2**24)]);
    const names=['Rider','Travel','Game'],table=Buffer.concat([n(1),...names.map(s),n(3),
        n(-2),n(-1),n(-1),n(zero?1:0),
        rid(1),n(slot),n(12+delta),rid(duplicate?1:2),n(0),n(12),n(20),rid(2),n(30),rid(1)]);
    const bytes=Buffer.concat([n(version),n(table.length+extra),table,rid(1)]);
    const part=(t,k,flags=0,children=[])=>({t,k,flags,children});
    const id=flags=>part('managedReference','next',flags,[part('SInt64','rid')]);
    const root=part('MonoBehaviour','Base',0,[id(18)]);
    const linked=part('Rider','Base',0,[part('int','fare',16),id(2)]);
    const managed=new Map(missing?[]:[[JSON.stringify(names),{names,root:linked}]]);
    return {info:{root,managed},bytes};
}
test('managed reference registries preserve exact IDs and fields without claiming user key names',()=>{
    const value=reader.readObject(registryRow()),records=reader.references(value);
    assert.equal(value.next.rid.join(':'),records[0].id);
    assert.deepEqual(Array.from(records,r=>r.fields.fare),[20,30]);
    assert.equal(records[0].fields.next.rid.join(':'),records[1].id);
    assert.equal(records[1].fields.next.rid.join(':'),records[0].id);
    assert.deepEqual(Object.keys(value),['next']);
    assert.notEqual(records,reader.references(reader.readObject(registryRow())));
});
test('reject corrupt registry versions, missing schemas, inconsistent offsets and duplicate IDs',()=>{
    for(const [change,error] of [[{version:4},/Unsupported/],[{missing:true},/schema/],[{zero:true},/null/],
        [{duplicate:true},/Duplicate/],[{slot:1},/index/],[{delta:1},/size/],[{extra:1},/size/]]){
        assert.throws(()=>reader.readObject(registryRow(change)),error);
    }
    const item=registryRow();
    for(let i=0;i<item.bytes.length;i++)assert.throws(()=>reader.readObject({...item,bytes:item.bytes.subarray(0,i)}));
});

// The file supplies values and type IDs. Only compiler output may name
// writable members or invoke constructors and serialization callbacks.
function linkedData(){
    const archive={scripts:{'Game:Travel.Route':'Travel.Route'},managed:{'Game:Travel.Rider':'Travel.Rider'},
        contracts:{'Travel.Passenger':{'Travel.Rider':true}},
        fields:{'Travel.Route':[['owner',['ref','Travel.Passenger']],['fare','Int32','oldFare']],
            'Travel.Rider':[['fare','Int32'],['next',['ref','Travel.Passenger']]]}};
    const hooks={$archives:archive,$data:{'Travel.Rider':{ctor:42}},$bases:{'Travel.Route':['Travel.Itinerary']}};
    const log=[],S={doc:{types:hooks},run:id=>log.push(id),invoke:(host,k)=>log.push(k),
        trackReferences:(host,items)=>log.push(items.length),afterFields:host=>log.push(host.owner.next.next===host.owner)};
    const data=runInNewContext(src('bundleData')+'\npolyBundleData(M,S,require)',{M:{},S,require:(ok,msg)=>{if(!ok)fail(msg)}});
    const graph={assets:[],callbacks:[]},raw=reader.readObject(registryRow());
    return {data,archive,S,graph,log,rows:reader.references(raw),value:{owner:raw.next,oldFare:25}};
}
test('assets use linked fields and callbacks, including renamed fields and cycles above 2^53',()=>{
    const {data,graph,log,rows,value}=linkedData();
    const script={m_AssemblyName:'Game.dll',m_Namespace:'Travel',m_ClassName:'Route'};
    const type=data.typeOf(script);
    assert.equal(type,'Travel.Route');
    assert(data.matches(type,'Travel.Itinerary')&&data.matches(type,'ScriptableObject'));
    assert(!data.matches(type,'Travel.Other'));
    assert.equal(data.typeOf({...script,m_AssemblyName:'Other'}),null);
    const item=data.allocate(type,'Route');
    Object.assign(value,JSON.parse('{"$type":"Intruder","$asset":false,"$init":23,"__proto__":{"value":9},"callback":42}'));
    data.hydrate(item,value,null,graph,rows);
    assert.equal(item.owner.next.fare,30);
    assert.equal(item.$type,type);assert.equal(item.$asset,true);assert.equal(item.fare,25);
    assert.equal(Object.getPrototypeOf(item),null);
    assert(!Object.hasOwn(item,'__proto__')&&!Object.hasOwn(item,'callback'));
    assert.deepEqual(log,['$init',42,42,2]);
    graph.assets.push(item);
    data.finish(graph);
    assert.deepEqual(log,['$init',42,42,2,true,'OnEnable']);
});
test('unknown managed classes and unresolved identities cannot produce live objects',()=>{
    for(const field of ['identity','link']){
        const {data,graph,log,rows,value}=linkedData();
        const asset=data.allocate('Travel.Route','Path');
        if(field==='identity')rows[0].names=['Wrong','Travel','Game'];
        else value.owner={rid:[0,0]};
        assert.throws(()=>data.hydrate(asset,value,null,graph,rows),/managed type|does not match/);
        assert(!log.includes('OnEnable'));
    }
});

test('bundled listeners select a compiled overload and retain arguments without dispatching at load time',()=>{
    const {data,log,graph,archive}=linkedData();
    archive.fields['Travel.Route']=[['ticket',['event','Events.UnityEvent','System.Int32']]];
    archive.listeners={'Travel.Route':{'Mark(System.Int32)':{id:2,args:1},'Mark(System.Single)':{id:4,args:1}}};
    const host=data.allocate('Travel.Route','Now');
    const base={m_MethodName:'Mark',m_Target:7,m_CallState:2,m_Mode:0,id:42,builtin:['GameObject','SetActive']};
    const saved={m_PersistentCalls:{m_Calls:[base,{...base,m_Mode:4,m_CallState:0,m_Arguments:{m_FloatArgument:.75}}]}};
    data.hydrate(host,{ticket:saved},key=>key===7?host:null,graph);
    const list=host.ticket.signals.Invoke;
    assert.equal(list.length,2);
    assert.equal(list[0].receiver,host);
    assert.equal(list[0].id,2);
    assert.equal(list[0].builtin,undefined);
    assert(!Object.hasOwn(list[0],'constant'));
    assert.equal(list[1].id,4);
    assert.equal(list[1].constant,.75);
    assert.equal(list[1].state,0);
    assert.deepEqual(log,['$init']);
    for(const wrong of [{m_Mode:7},{m_CallState:3},{m_MethodName:'Unknown'},{m_MethodName:'__proto__'}]){
        saved.m_PersistentCalls.m_Calls=[{...base,...wrong}];
        assert.throws(()=>data.hydrate(host,{ticket:saved},()=>host,graph),/listener/);
    }
    assert.equal(list,host.ticket.signals.Invoke);
});

test('player wrap modes, layer bit 31 and exact Hash128 bytes survive bundle hydration',()=>{
    const {data,archive,S,graph}=linkedData();
    S.curves={decode:row=>row};
    S.hashes={read:bytes=>Buffer.from(bytes).toString('hex')};
    archive.fields['Travel.Route']=[['curve','AnimationCurve'],['layers','LayerMask'],['id','Hash128']];
    const host=data.allocate('Travel.Route','Loop');
    const id=Object.fromEntries(Array.from({length:16},(_,i)=>['bytes['+i+']',255-i]));
    for(const [wire,wrap] of [4,2,8,0].entries()){
        const row={curve:{m_Curve:[],m_PreInfinity:wire,m_PostInfinity:wire},layers:{m_Bits:0x80000000},id};
        data.hydrate(host,row,null,graph);
        assert.equal(host.curve.pre,wrap);
        assert.equal(host.curve.post,wrap);
        assert.equal(host.layers,-2147483648);
        assert.equal(host.id,'fffefdfcfbfaf9f8f7f6f5f4f3f2f1f0');
    }
    delete id['bytes[8]'];
    assert.throws(()=>data.hydrate(host,{id},null,graph),/numeric asset field/);
});
