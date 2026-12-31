import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';

const code=readFileSync('Playground/Packages/com.polyspecs.bridge/Runtime~/lens.js','utf8');
function section(start,end){
    const a=code.indexOf(start),b=code.indexOf(end,a+1);
    assert(a>=0&&b>a,start);
    return code.slice(a,b);
}

// Exercise the production builder and mesh cache without a Lens process.
// A native builder can split the palettes and change the size of the
// addressable vertex buffer when it receives bones. Reusing original
// influences after that conversion must fail this test.
function backend(skinned=true){
    const builders=[],meshes={};
    class MeshBuilder{
        constructor(layout){this.layout=layout;builders.push(this)}
        appendVerticesInterleaved(data){assert(!this.bound);this.data=Array.from(data)}
        appendIndices(data){assert(!this.bound);this.indices=Array.from(data)}
        setVertexInterleaved(){throw Error('cannot address the converted bone palette')}
        eraseVertices(){assert(!this.bound);this.data=[]}
        getVerticesCount(){return this.bound?this.indices.length:4}
        setBones(names,maps){
            assert.equal(this.indices.length,6);
            assert.equal(this.data.length,4*16);
            assert.equal(names[41],'Joint41');
            assert.equal(maps.length,42);
            this.bound=true;
        }
        isValid(){return this.bound===true||!skinned}
        updateMesh(){this.updates=(this.updates||0)+1}
        getMesh(){return this}
    }
    const api=runInNewContext(
        section('function vertices(doc,','function editableSurface(')+
        section('function morphSurface(', 'function clothSurface(')+
        'function draw(state,item,part,n){const doc=state.doc,variant="surface",plain=false;'+
        section('const uv=part.uv;\n        if(part.slice)', '// Strip indices')+
        '({draw,morphSurface})',{
            meshes,MeshBuilder,Base64:{},native:null,MeshIndexType:{},MeshTopology:{},
            mat4:class{},vec4:class{},polyDecode:()=>({
                vertices:Array.from({length:4},(_,i)=>[i,0,0,0,1,0,.5,.25]).flat(),
                tangent:Array(16).fill(.125),indices:[0,1,2,1,3,2],
                skin:skinned?{bones:Array(4).fill([41,0,0,0]).flat(),
                    weights:Array(4).fill([1,0,0,0]).flat(),
                    inverse:Array.from({length:42},()=>Array(16).fill(0))}:null
            })
        });
    const visual={},item={visual},n={};
    const state={doc:{meshes:[{morph:{}}]},morphs:{
        prepare(){return []},
        deform(dst,src,sets,weights){
            for(let i=0;i<src.length;i++)dst[i]=src[i];
            dst[0]=src[0]+weights[0];
            return dst;
        }
    }};
    function frame(uv){
        const part={mesh:0,uv};
        api.draw(state,item,part,n);
        if(n.morph)api.morphSurface(state,n,item,part);
        const bind=item.skinMesh===null;
        item.skinMesh=0;
        return {mesh:visual.mesh,bind};
    }
    return {frame,n,builders,meshes};
}

test('skinned UV updates bind full source buffers, including tangents and sparse joint IDs',()=>{
    const {frame,builders,meshes}=backend();
    const uv=[1,1,0,0];
    const a=frame(uv);
    assert.equal(a.mesh.getVerticesCount(),6);
    assert.equal(frame(uv.slice()).bind,false);
    assert.equal(builders.length,1);
    for(let i=1;i<8;i++){
        uv[2]=i;
        const {mesh,bind}=frame(uv);
        assert(bind);
        assert.equal(mesh.data[6],i+.5);
        assert.deepEqual(mesh.data.slice(8,12),[.125,.125,.125,.125]);
        assert(Math.abs(mesh.data[12]-41.99998)<1e-5);
        assert.equal(frame([...uv]).mesh,mesh);
    }
    assert.equal(a.mesh.data[6],.5);
    assert.equal(builders.length,8);
    assert.equal(Object.keys(meshes).length,1);
});

test('skinned blend shapes replace the palette on pose or UV changes and return to the unmodified mesh',()=>{
    const {frame,n,meshes,builders}=backend();
    const uv=[1,1,0,0];
    const base=frame(uv).mesh;
    n.morph={version:0,weights:[2]};
    const a=frame(uv);
    assert(a.bind);
    assert.equal(a.mesh.data[0],2);
    assert.equal(frame(uv.slice()).mesh,a.mesh);
    n.morph.weights[0]=5;n.morph.version++;
    const b=frame(uv);
    assert(b.bind);
    assert.equal(b.mesh.data[0],5);
    assert.equal(a.mesh.data[0],2);
    uv[3]=.5;
    const c=frame(uv);
    assert.equal(c.mesh.data[7],.75);
    assert.equal(c.mesh.data[0],5);
    assert.equal(builders.length,4);
    delete n.morph;
    assert.equal(frame(uv).mesh.data[0],0);
    assert.equal(base.data[0],0);
    assert.equal(Object.keys(meshes).length,2);
});

test('unskinned scrolling and morphs keep a mutable builder per stream',()=>{
    const {frame,n}=backend(false);
    frame([1,1,0,0]);
    const a=frame([1,1,1,0]).mesh;
    const b=frame([1,1,2,0]).mesh;
    assert.equal(a,b);
    assert.equal(b.data[6],2.5);
    n.morph={version:1,weights:[1]};
    const c=frame([1,1,2,0]).mesh;
    n.morph.weights[0]=3;n.morph.version++;
    assert.equal(frame([1,1,2,0]).mesh,c);
    assert.equal(c.data[0],3);
    assert.equal(c.updates,2);
});

// A triangle list may exceed 65,535 entries even when all of its
// individual indices fit in UInt16. Exercise the actual decoder and
// the Lens adapter together with a restricted copy-on-upload builder.
function largeMesh(vertices=65535,triangles=52171,rig=false){
    const v=Buffer.alloc(40+14*vertices),i=Buffer.alloc(6*triangles);
    v.writeFloatLE(1,20);v.writeFloatLE(1,32);
    for(let j=0;j<vertices;j++){
        const p=40+14*j;
        v.writeUInt16LE(j,p);v[p+7]=127;v.writeUInt16LE(j,p+10);
    }
    for(let j=0;j<triangles*3;j++)i.writeUInt16LE((j*37+vertices-1)%vertices,2*j);
    if(!rig)return {v,i};
    const weights=Buffer.alloc(vertices*12),tangent=Buffer.alloc(vertices*4);
    for(let j=0;j<vertices;j++){
        const offset=j*12;
        weights[offset]=1;weights.writeUInt16LE(43690,offset+1);weights.writeUInt16LE(21845,offset+4);
        tangent[4*j]=127;tangent[4*j+3]=127;
    }
    return {v,i,tangent,skin:{weights,inverse:[0,1].map(()=>[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1])}};
}
function uploadFixture(mesh,rig=false){
    const stride=rig?16:8,output=new Float32Array((mesh.v.length-40)/14*stride);
    const faces=new Uint16Array(mesh.i.length/2),calls=[];
    let written=0,used=0;
    class Writer{
        appendVerticesInterleaved(batch){
            assert(Array.isArray(batch)&&batch.length<=16384&&batch.length%stride===0);
            assert.equal(used,0);
            calls.push('vertices');output.set(batch,written);written+=batch.length;
        }
        appendIndices(batch){
            assert(Array.isArray(batch)&&batch.length<=12288&&batch.length%(mesh.mode===3?2:mesh.mode?1:3)===0);
            assert.equal(written,output.length);
            calls.push('indices');faces.set(batch,used);used+=batch.length;
        }
        setBones(){assert.equal(used,faces.length);calls.push('bones')}
        isValid(){return written===output.length&&used===faces.length}
        updateMesh(){calls.push('done')}
    }
    const codec=readFileSync('Playground/Packages/com.polyspecs.bridge/Runtime~/codec.js','utf8');
    const api=runInNewContext(codec+'\n'+section('function vertices(doc,','function editableSurface(')+'({geometry,polyDecode})',
        {MeshBuilder:Writer,Base64:{decode:x=>x},MeshIndexType:{},MeshTopology:{Triangles:0,Points:3,Lines:4,LineStrip:5},mat4:class{},vec4:class{},meshes:{},native:null});
    const build=(plain=false)=>api.geometry({meshes:[mesh]},0,[2,1,.25,0],false,plain);
    return {calls,faces,output,build,api};
}
test('65535 vertices and 156513 indices upload in ordered batches with no local renumbering',()=>{
    const mesh=largeMesh(),{build,calls,faces,output}=uploadFixture(mesh);
    assert.equal(build(),build());
    assert.equal(calls.filter(x=>x==='vertices').length,64);
    assert.equal(calls.filter(x=>x==='indices').length,13);
    assert.equal(calls.at(-1),'done');
    for(let j=0;j<faces.length;j++)assert.equal(faces[j],mesh.i.readUInt16LE(j*2));
    for(let j=0;j<65535;j++){
        const x=Math.fround(j/65535);
        assert.equal(output[8*j],x);
        assert.equal(output[8*j+6],Math.fround(x*2+.25));
    }
});
test('chunk boundaries preserve every tangent, bone and weight before one palette conversion',()=>{
    const mesh=largeMesh(3073,4097,true),{output,build,calls,api}=uploadFixture(mesh,true);
    const packed=api.polyDecode(mesh,x=>x,null,true),plain=api.polyDecode(mesh,x=>x);
    assert(ArrayBuffer.isView(packed.vertices)&&ArrayBuffer.isView(packed.indices));
    assert(Array.isArray(plain.vertices)&&Array.isArray(plain.indices));
    assert.deepEqual(Array.from(packed.skin.weights),Array.from(plain.skin.weights));
    build();
    assert.deepEqual(calls,['vertices','vertices','vertices','vertices','indices','indices','bones','done']);
    for(let j=0;j<3073;j++){
        const k=j*16;
        assert.equal(output[k+8],1);assert.equal(output[k+11],-1);
        assert.equal(output[k+12],Math.fround(1+2/3));assert.equal(output[k+13],Math.fround(1/3));
    }
});
test('a corrupt final triangle or influence cannot publish even the first batch',()=>{
    const mesh=largeMesh(3073,4097,true),fixture=uploadFixture(mesh,true);
    const last=mesh.i.length-2;
    mesh.i.writeUInt16LE(3073,last);
    assert.throws(fixture.build,/Index outside mesh/);
    mesh.i.writeUInt16LE(3072,last);mesh.skin.weights[3072*12]=2;
    assert.throws(fixture.build,/Invalid joint index/);
    assert.deepEqual(fixture.calls,[]);
});

// A mesh Shader Graph owns its texture scale and offset. The material
// writes null, while the same absent value on a plain part is undefined.
for(const skinned of [false,true])for(const blend of [false,true]){
    test(`unchanged Shader Graph UVs keep the native buffer (skin ${skinned}, morph ${blend})`,()=>{
        const {frame,n,builders}=backend(skinned);
        if(blend)n.morph={version:0,weights:[2]};
        const first=frame(null).mesh;
        const count=builders.length,updates=first.updates;
        for(let i=0;i<120;i++){
            const next=frame(i%3?null:undefined);
            assert.equal(next.mesh,first);
            assert.equal(next.bind,false);
        }
        assert.equal(builders.length,count);
        assert.equal(first.updates,updates);
        const moved=frame([2,1,.25,.5]).mesh;
        assert.equal(moved.data[6],1.25);
        const reset=frame(null).mesh;
        assert.equal(reset.data[6],.5);
        const stable=reset.updates;
        assert.equal(frame(null).mesh,reset);
        assert.equal(frame().mesh,reset);
        assert.equal(reset.updates,stable);
    });
}

test('packed primitive topology maps to the Lens enum on both plain and shaded draws',()=>{
    for(const plain of [true,false])for(const [mode,topology,length] of [[0,0,6],[3,4,8],[4,5,12289],[5,3,1]]){
        const {v,i}=largeMesh(12,4098),mesh={v,i:i.subarray(0,length*2),mode};
        const {build,faces}=uploadFixture(mesh);
        assert.equal(build(plain).topology,topology);
        for(let j=0;j<length;j++)assert.equal(faces[j],mesh.i.readUInt16LE(j*2));
    }
    const {v,i}=largeMesh(4,2),{api}=uploadFixture({v,i});
    for(const [mode,length] of [[1,6],[2,4],[3,6],[3,2],[4,2],[5,3],[6,12],['3',4]])
        assert.throws(()=>api.polyDecode({v,i:i.subarray(0,length),mode},x=>x),/Bad mesh record/);
});
