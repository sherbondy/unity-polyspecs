import {test} from 'node:test';
import assert from 'node:assert/strict';
import {polyMath,polyScene} from '../tools/runtime.mjs';

const make=()=>polyScene({v:1,nodes:[]},[]);
const fields=(v)=>Object.entries(v).map(([k,x])=>[k,x]);
const xyz=(v)=>[v.x,v.y,v.z];
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' vs '+b);

for (const width of [2,3,4]) {
    test('Typed '+width+'-lane loads leave missing fields lazy and keep storage and copies independent',()=>{
        const r=make(),keys=['x','y','z','w'].slice(0,width);
        for(const owner of [Object.create({field:r.q()}),r.statics]){
            const key='field';
            const zero=r.vectorField(owner,key,width);
            assert.deepEqual(fields(zero),keys.map(k=>[k,0]));
            zero.x=33;
            assert.equal(r.vectorField(owner,key,width).x,0);
            assert.equal(Object.hasOwn(owner,key),false);
            const ref=r.ref(owner,key,r.vectorField(owner,key,width));
            assert.equal(r.get(ref).x,0);
            const stored=Object.fromEntries(keys.map((k,i)=>[k,[-0,Math.fround(1/3),Infinity,NaN][i]]));
            r.write(ref,stored);
            const byValue=r.vectorField(owner,key,width),local=r.vectorValue(byValue,width);
            assert.deepEqual(fields(byValue),fields(stored));
            assert.deepEqual(fields(local),fields(stored));
            byValue.y=1;
            local.y=2;
            assert.equal(byValue.y,1);
            r.get(ref).y=3;
            assert.equal(local.y,2);
            assert.equal(owner[key].y,3);
            r.set(owner,key,local);
            local.y=4;
            assert.equal(r.get(ref).y,2);
        }
        for(const owner of [null,undefined])assert.throws(()=>r.vectorField(owner,'v',width),
            e=>e.managed&&e.$type==='System.NullReferenceException');
    });
    test('Typed '+width+'-lane stores replace the value and leave live refs pointing at the field',()=>{
        const r=make(),keys=['x','y','z','w'].slice(0,width);
        const owner=Object.create(null),ref=r.ref(owner,'position');
        const reads=[],values=[-0,Math.fround(Math.PI),Infinity,-Infinity];
        const source=new Proxy({},{get(_,key){
            reads.push(key);
            return values[keys.indexOf(key)];
        }});
        r.setVector(owner,'position',source,width);
        assert.deepEqual(reads,keys);
        const old=r.get(ref);
        assert.deepEqual(fields(old),keys.map((k,i)=>[k,values[i]]));
        r.setVector(owner,'position',old,width);
        old.x=10;
        assert.ok(Object.is(r.get(ref).x,-0));
        const obj={x:1,y:2};
        r.setMember(owner,'a',obj);
        r.setMember(owner,'b',obj);
        owner.a.x=7;
        assert.strictEqual(owner.b,obj);
        assert.equal(owner.b.x,7);
        for(const set of [r.setMember,r.setVector])
            for(const target of [null,undefined])assert.throws(()=>set(target,'key',source,width),
                e=>e.managed&&e.$type==='System.NullReferenceException');
        assert.deepEqual(reads,keys);
    });
    test('Typed '+width+'-lane loads read each storage component once',()=>{
        const r=make(),trace=[],obj={get point(){
            trace.push('get');
            return new Proxy({},{get(_,key){trace.push(key);return 2}});
        }};
        assert.equal(r.vectorField(obj,'point',width).x,2);
        assert.deepEqual(trace,['get',...['x','y','z','w'].slice(0,width)]);
    });
}
test('Quaternion product and from-to use identical Single boundaries for compiled and late calls',()=>{
    const r=make(),m=polyMath();
    const list=[r.v(1,2,3),r.v(-1,-2,-3),r.v(1e-24,1e-25,0),r.v(),r.v(1/3,-6.929,3.831)];
    for(const a of list)for(const b of list){
        const q=r.rotationBetween(a,b);
        assert.deepEqual(fields(q),fields(r.call('Quaternion','FromToRotation',null,[a,b])));
        for(const other of [b,r.q(-.22,1/7,0,.751),r.q(0,0,0,0)]){
            assert.deepEqual(fields(r.rotationProduct(q,other)),fields(r.call('Quaternion','op_Multiply',null,[q,other])));
        }
        assert.deepEqual(fields(q),fields(m.single(m.fromTo(a,b))));
    }
});
test('Reference mutators, indexers, fallback constructors and damped velocity preserve aliasing',()=>{
    const r=make(),o={},u=r.ref(o,'u'),n=r.ref(o,'n'),v=r.ref(o,'v'),q=r.ref(o,'q');
    const vec=(name,target,...args)=>r.call('Vector3',name,target,args);
    const rot=(name,...args)=>r.call('Quaternion',name,q,args);
    vec('.ctor',u,0,4,0);
    vec('Set',n,2,3,0);
    vec('Set',v,0,0,4);
    vec('OrthoNormalize',null,u,n,v);
    assert.deepEqual(xyz(o.u),[0,1,0]);
    assert.deepEqual(xyz(o.n),[1,0,0]);
    assert.deepEqual(xyz(o.v),[0,0,1]);
    vec('set_Item',u,1,2);
    assert.equal(vec('get_Item',u,1),2);
    const snap=r.vectorField(o,'u',3);
    vec('Scale',u,r.v(-1,4,3));
    assert.equal(o.u.y,8);
    vec('Normalize',u);
    assert.equal(o.u.y,1);
    assert.equal(snap.y,2);
    assert.equal(vec('ToString',u),'(0.00, 1.00, 0.00)');
    vec('Set',v,0,0,0);
    const position=vec('SmoothDamp',null,r.v(),o.n,v,.3,10,.02);
    assert.ok(position.x>0&&o.v.x>0);
    rot('.ctor',1,2,3,4);
    rot('set_Item',3,5);
    assert.equal(rot('get_Item',3),5);
    rot('Set',0,0,0,7);
    rot('Normalize');
    assert.equal(o.q.w,1);
    rot('SetFromToRotation',o.n,o.u);
    const a=r.ref(o,'angle'),axis=r.ref(o,'axis');
    rot('ToAngleAxis',a,axis);
    near(o.angle,90);
    near(o.axis.z,1);
    rot('SetLookRotation',r.v(0,0,1));
    near(o.q.w,1);
    rot('set_eulerAngles',r.v(0,90,0));
    near(r.rotationProduct(o.q,r.v(0,0,1)).x,1);
});

test('Writing world transforms respects descendant changes even across a round trip',()=>{
    const r=polyScene({v:1,nodes:[
        {id:1,name:'Parent'}, {id:2,parent:1,name:'Pivot'}, {id:3,parent:2,name:'Tip'}
    ]},[]);
    const parent=r.map[1],pivot=r.map[2],child=r.component(r.map[3],'Transform');
    const call=(name,...a)=>r.call('Transform',name,child,a);
    const watch=()=>{call('set_hasChanged',0);assert.equal(call('get_hasChanged'),0)};
    const seen=()=>assert.equal(call('get_hasChanged'),1);
    watch();
    r.writePosition(parent,r.v(1,2,3));
    r.writePosition(parent,r.v());
    seen();
    watch();
    const q=r.rotation.Euler(22,85,10);
    r.writeRotation(pivot,q);
    r.writeRotation(pivot,r.q());
    seen();
    watch();
    r.writePose(parent,r.v(2,3,-4),q);
    r.writePose(parent,r.v(),r.q());
    seen();
    watch();
    r.writePose(parent,r.v(),r.q());
    assert.equal(call('get_hasChanged'),0);
    r.setLocalScale(parent,r.v(-1,2,.75));
    r.writeRotation(parent,q);
    const p=r.v(3,1,-2),turn=r.rotation.Euler(-38,12,93);
    r.writePose(pivot,p,turn);
    p.x=800;turn.w=800;
    const world=r.unityWorld(pivot);
    near(world.p.x,3);near(world.p.y,1);near(world.p.z,-2);
    near(Math.abs(r.rotation.Dot(world.q,r.rotation.Euler(-38,12,93))),1);
    const dir=r.unityProject(pivot,r.v(0,0,1),false,true,true);
    for(const key of ['x','y','z'])near(dir[key],call('get_forward')[key]);
});
test('Orthonormal basis assignment snapshots aliased inputs before either write',()=>{
    const r=make(),m=polyMath(),n=r.v(1,-2,3),t=r.v(1,1,0);
    for(const aliases of [[0,0],[0,1,0],[0,1,1],[0,0,0]]){
        const o=[n,t],refs=aliases.map(i=>r.ref(o,i));
        const expected=m.orthoNormalize(...aliases.map(i=>o[i]));
        r.writeAxes(...refs);
        for(const i of new Set(aliases))assert.deepEqual(fields(o[i]),fields(expected[aliases.lastIndexOf(i)]));
    }
});
test('Direct vector and rotation results use fresh Single storage, including clamped endpoints',()=>{
    const r=make(),p=r.v(3,0,4),q=r.v(-4,0,3);
    assert.equal(r.vectorOps.get_magnitude(p),5);
    assert.equal(r.vectorOps.get_sqrMagnitude(p),25);
    assert.equal(r.vectorOps.Dot(p,q),0);
    const dir=r.vectorOps.get_normalized(p);
    assert.deepEqual(xyz(dir),[Math.fround(.6),0,Math.fround(.8)]);
    assert.deepEqual(Object.keys(r.vectorOps.Lerp(r.v2(),r.v2(2,4),.5)),['x','y']);
    assert.deepEqual(xyz(r.vectorOps.Normalize(r.v(.000001))),[0,0,0]);
    const a=r.q(),b=r.rotation.LookRotation(p);
    for(const name of ['Slerp','SlerpUnclamped','Lerp','LerpUnclamped','RotateTowards']){
        for(const value of [-1,0,.625,1,2]){
            const out=r.rotation[name](a,b,value);
            const generic=r.call('Quaternion',name,null,[a,b,value]);
            assert.deepEqual(fields(out),fields(generic));
            out.y=7;
            assert.deepEqual(fields(a),fields(r.q()));
            assert.deepEqual(fields(b),fields(r.rotation.LookRotation(p)));
        }
    }
    const opposite=r.q(0,0,0,-1);
    assert.equal(r.rotation.op_Equality(a,opposite),0);
    assert.equal(r.rotation.Angle(a,opposite),0);
    const end=r.rotation.RotateTowards(a,opposite,0);
    end.w=3;
    assert.equal(opposite.w,-1);
});
test('negative parent axes reflect a direction, its own scale affects only vectors',()=>{
    const r=polyScene({v:1,nodes:[{id:1,name:'Mirror'},{id:2,name:'Child',parent:1}]},[]);
    const a=r.map[1],b=r.map[2],local=r.v(2,-4,3);
    r.setLocalScale(a,r.v(-5,6,-7));
    r.setLocalScale(b,r.v(-1,-3,-2));
    const dir=r.unityProject(b,local,false,true,true);
    assert.deepEqual(xyz(dir),[-2,-4,-3]);
    assert.deepEqual(xyz(r.unityProject(b,dir,true,true,true)),xyz(local));
    assert.deepEqual(xyz(r.unityProject(b,local,false,true,false)),[10,72,42]);
    const child=r.component(b,'Transform');
    assert.deepEqual(xyz(r.call('Transform','TransformDirection',child,[local])),xyz(dir));
    assert.deepEqual(xyz(r.call('Transform','InverseTransformDirection',child,xyz(dir))),xyz(local));
    assert.deepEqual(xyz(r.unityProject(a,local,false,true,true)),xyz(local));
});
