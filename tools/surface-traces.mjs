// Independent reader for Unity's submitted vertex/index buffers. Private
// files contain colour, UV and vertex data. Only aggregate results leave
// the lab. Compare every slot, including empty glyphs and padding.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const hash=rows=>createHash('sha256').update(JSON.stringify(rows)).digest('hex');
const keys=['position','uv','color','topology'];
const idOf=m=>m.id+'-'+m.kind;

export function decodeSurface(row){
    const {vertices,indices,bytes}=row,raw=Buffer.from(bytes,'base64');
    assert.equal(raw.toString('base64'),bytes);
    assert(Number.isSafeInteger(vertices)&&vertices>0&&Number.isSafeInteger(indices)&&indices>=0&&indices%3===0);
    assert.equal(raw.length,24*vertices+4*indices);
    const result={vertices:[],uv:[],colors:[],indices:[]};
    for(let offset=0;offset<24*vertices;offset+=24){
        const [x,y,z,u,v]=[0,4,8,12,16].map(i=>raw.readFloatLE(offset+i));
        assert([x,y,z,u,v].every(Number.isFinite));
        result.vertices.push([x,y,z]);result.uv.push([u,v]);
        result.colors.push(raw.readInt32LE(offset+20));
    }
    for(let offset=24*vertices;offset<raw.length;offset+=4){
        const index=raw.readUInt32LE(offset);
        assert(index<vertices);
        result.indices.push(index);
    }
    return result;
}

function fingerprint(values){
    let a=0x811c9dc5,b=0x27d4eb2f;
    for(const x of values){
        a=Math.imul(a^x,16777619);
        b=Math.imul(b+x,0x85ebca77);
    }
    return (a>>>0).toString(16)+'-'+(b>>>0).toString(16);
}
export function referenceSurface(row){
    const stream=decodeSurface(row);
    return {id:row.id,kind:row.kind,vertices:row.vertices,indices:row.indices,
        position:fingerprint(stream.vertices.flat().map(x=>Math.round(x*1024))),
        uv:fingerprint(stream.uv.flat().map(x=>Math.round(x*65536))),
        color:fingerprint(stream.colors),topology:fingerprint(stream.indices)};
}
function index(items){
    const map=new Map();
    for(const item of items){
        assert.equal(item.id,item.id>>>0);
        assert(['world','canvas'].includes(item.kind));
        for(const k of ['vertices','indices'])assert(Number.isSafeInteger(item[k])&&item[k]>=0);
        assert(item.vertices>0&&item.indices%3===0);
        for(const key of keys)assert.match(item[key],/^[0-9a-f]{1,8}-[0-9a-f]{1,8}$/);
        const id=idOf(item);
        assert(!map.has(id),'Duplicate mesh sample');
        map.set(id,item);
    }
    return map;
}
export function compareSurfaces(samples,lines,step){
    assert.equal(lines.filter(l=>l==='Surface checkpoint '+step).length,1,'Expected one mesh checkpoint');
    const a=index(samples.map(referenceSurface));
    const b=index(lines.filter(l=>l.startsWith('Surface data '+step+' ')).map(l=>{
        const [,id,kind,payload]=l.match(/^Surface data \d+ (\d+) (canvas|world) (\{.*\})$/);
        return {...JSON.parse(payload),id:Number(id),kind};
    }));
    const summary=map=>{
        const list=Array.from(map.values()).sort((x,y)=>idOf(x).localeCompare(idOf(y)));
        const total=k=>list.reduce((s,x)=>s+x[k],0);
        return {meshes:list.length,vertices:total('vertices'),indices:total('indices'),
            sha256:hash(list.map(m=>[m.id,m.kind,m.vertices,m.indices,...keys.map(k=>m[k])]))};
    };
    const compared=Array.from(a.values()).filter(m=>b.has(idOf(m)));
    const matches=Object.fromEntries(keys.map(k=>[k,0]));
    let exact=0;
    for(const x of compared){
        const y=b.get(idOf(x));
        let ok=x.vertices===y.vertices&&x.indices===y.indices;
        for(const k of keys){
            if(x[k]===y[k]&&(k==='topology'?x.indices===y.indices:x.vertices===y.vertices))matches[k]++;
            else ok=false;
        }
        if(ok)exact++;
    }
    return {unity:summary(a),lens:summary(b),compared:compared.length,matches,exact};
}

export function verifySurfaces(v){
    for(const sample of [v.unity,v.lens]){
        for(const k of ['meshes','vertices','indices'])assert(Number.isSafeInteger(sample[k])&&sample[k]>=0);
        assert.equal(sample.indices%3,0);
        assert(sample.vertices>=sample.meshes);
        assert.match(sample.sha256,/^[a-f0-9]{64}$/);
    }
    assert(Number.isInteger(v.compared)&&Number.isInteger(v.exact));
    assert(v.exact>=0&&v.exact<=v.compared&&v.compared<=Math.min(v.unity.meshes,v.lens.meshes));
    for(const k of keys)assert(Number.isInteger(v.matches[k])&&v.exact<=v.matches[k]&&v.matches[k]<=v.compared);
    const exact=v.exact===v.unity.meshes&&v.exact===v.lens.meshes;
    assert.equal(v.unity.sha256===v.lens.sha256,exact);
    if(exact)assert.deepEqual(v.unity,v.lens);
    return exact;
}
