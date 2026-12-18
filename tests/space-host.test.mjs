import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=name=>readFileSync(new URL('../Playground/Packages/com.polyspecs.bridge/Runtime~/'+name+'.js',import.meta.url),'utf8');
const M=Function(source('math')+';return polyMath()')();
const {v,q,inv,add,sub,scale,len,euler,product,rotate}=M;
class vec3{constructor(x,y,z){Object.assign(this,{x,y,z})}}
class quat{constructor(w,x,y,z){Object.assign(this,{x,y,z,w})}}
class Matrix{
    constructor(p=v(),r=q(),s=1){Object.assign(this,{p,r,s})}
    static compose(p,r,sc){
        assert.equal(sc.x,1);assert.equal(sc.y,1);assert.equal(sc.z,1);
        return new Matrix(p,r);
    }
    multiplyPoint(p){return add(this.p,this.multiplyDirection(p))}
    multiplyDirection(d){return scale(rotate(this.r,d),this.s)}
    mult(m){return new Matrix(this.multiplyPoint(m.p),product(this.r,m.r),this.s*m.s)}
    inverse(){return new Matrix(rotate(inv(this.r),scale(this.p,-1/this.s)),inv(this.r),1/this.s)}
}
const space=Function('vec3','quat','mat4',source('spaceCoords')+';return polySpaceCoordinates')(vec3,quat,Matrix);
function mounted(matrix=new Matrix(v(),q(),100)){
    const root={matrix,getWorldTransform(){return this.matrix},getInvertedWorldTransform(){return this.matrix.inverse()}};
    return {root,coords:space(M,()=>root)};
}
const right=v(1,0,0),up=v(0,1,0),forward=v(0,0,1);
function near(a,b,eps=.00001){assert(len(sub(a,b))<=eps,JSON.stringify({a,b}))}
function nearPose(actual,expected){
    near(actual.position,expected.position);
    for(const dir of [right,up,forward])near(rotate(actual.rotation,dir),rotate(expected.rotation,dir));
}
const pose={position:v(-.2,.05,.6),rotation:euler(27,91,34)};
test('anchor conversions change handedness once and pass a unit basis in world centimetres',()=>{
    const {root,coords}=mounted();
    const p=coords.transform({position:v(.3,.2,1.25),rotation:euler(0,90,0)});
    near(p.p,v(30,20,-125));
    near(p.multiplyDirection(v(0,0,-1)),right);
    near(coords.to(v(1,0,2)),v(100,0,-200));
    for(let i=0;i<70;i++){
        root.matrix=new Matrix(v(i-31,-7,i*4.5),euler(11*i,7*i,5*i),[1,25,100,167][i%4]);
        const input={position:v(i*.05,-1.1,-2.8),rotation:euler(37*i,17*i,-23*i)};
        const actual=coords.transform(input);
        assert.equal(actual.s,1);
        nearPose(coords.pose(actual),input);
        near(coords.from(coords.to(input.position)),input.position);
    }
});

const states={Initializing:0,Ready:1,Tracking:2,Lost:3,Error:4};
const createHost=Function('AnchorComponent','AnchorModule','isNull',source('lensAnchors')+';return polyLensAnchors')(
    undefined,{AnchorTrackingState:states},x=>!x||x.dead);
function device({saved=new Map(),session={},start}={}){
    const {root,coords}=mounted();
    const stats={open:0,close:0,created:0,resolved:0,saved:0,erased:0,deleted:0};
    const anchors={
        async createWorldAnchor(matrix){return {matrix,id:'native-'+ ++stats.created}},
        async resolveAnchor(id){
            stats.resolved++;
            if(!saved.has(id))throw Error('Missing');
            return saved.get(id);
        },
        async saveAnchor(a){stats.saved++;saved.set(a.id,a)},
        async deleteAnchor(a){stats.erased++;saved.delete(a.id)},
        async close(){stats.close++},...session
    };
    const nodes=[];
    function child(parent){
        assert.equal(parent,null);
        const tracker={state:states.Initializing};
        const node={
            tracker,
            createComponent(kind){assert.equal(kind,'Component.AnchorComponent');return tracker},
            getTransform(){return {getWorldTransform:()=>tracker.anchor.matrix}},
            destroy(){assert(!this.dead);this.dead=true;stats.deleted++}
        };
        nodes.push(node);
        return node;
    }
    const api=createHost(coords,child,()=>({openSession(){stats.open++;return start?start(anchors):Promise.resolve(anchors)}}));
    return {api,stats,nodes,saved,root};
}
test('tracking starts only after localization and rereads the current mount after a recenter',async()=>{
    const {api,stats,nodes,root}=device();
    const [a,b]=await Promise.all([api.create(pose),api.create(pose)]);
    assert.equal(stats.open,1);assert.equal(nodes.length,2);
    assert.equal(api.read(a).state,'pending');
    nodes[0].tracker.state=states.Ready;
    assert.equal(api.read(a).state,'pending');
    nodes[0].tracker.state=states.Tracking;
    nearPose(api.read(a).pose,pose);
    root.matrix=new Matrix(v(50,0,0),q(),100);
    nearPose(api.read(a).pose,{...pose,position:add(pose.position,v(-.5,0,0))});
    nodes[0].tracker.state=states.Lost;
    assert.deepEqual(api.read(a),{state:'lost'});
    nodes[0].tracker.state=states.Error;
    assert.deepEqual(api.read(a),{state:'error'});
    api.release(a);api.release(a);
    assert.equal(stats.deleted,1);
    await assert.rejects(api.save(a));
    api.close();api.close();
    assert.equal(stats.close,1);assert.equal(stats.deleted,2);
    assert.equal(stats.erased,0);assert.equal(stats.saved,0);
    assert.equal(api.read(b).state,'error');
});
test('a save outlives a tracker and a session. Deletion is per ID and never wipes an area',async()=>{
    const {api,saved}=device();
    const pair=await Promise.all([api.create(pose),api.create(pose)]);
    const ids=await Promise.all(pair.map(api.save));
    assert.equal(saved.size,2);
    api.close();
    const next=device({saved});
    const a=await next.api.resolve(ids[0]);
    a.tracker.state=states.Tracking;
    nearPose(next.api.read(a).pose,pose);
    await next.api.erase(ids[1]);
    assert.equal(saved.size,1);
    await assert.rejects(next.api.resolve(ids[1]));
    await next.api.erase(ids[0]);
    assert.equal(next.stats.resolved,3);
    next.api.close();
    assert.equal(saved.size,0);
});
function deferred(){
    let resolve;
    const promise=new Promise(f=>{resolve=f});
    return {promise,resolve};
}
test('pending sessions close exactly once. A rejected open can be retried',async()=>{
    const gate=deferred();
    const d=device({start:async a=>{await gate.promise;return a}});
    const p=d.api.create(pose);
    d.api.close();gate.resolve();
    await assert.rejects(p);
    await assert.rejects(d.api.create(pose));
    assert.equal(d.stats.close,1);
    assert.equal(d.stats.created,0);
    let first=true;
    const retry=device({start:async a=>{if(first){first=false;throw Error('Denied')}return a}});
    await assert.rejects(retry.api.create(pose));
    const b=await retry.api.create(pose);
    assert.equal(retry.stats.open,2);assert(b.id);
    retry.api.close();
});
test('late create, save and resolve results cannot resurrect tracking after shutdown',async()=>{
    for(const name of ['createWorldAnchor','resolveAnchor','saveAnchor']){
        const gate=deferred(),started=deferred();
        const d=device({session:{[name]:async()=>{started.resolve();return gate.promise}}});
        const p=name==='createWorldAnchor'?d.api.create(pose):
            name==='resolveAnchor'?d.api.resolve('pending'):d.api.save(await d.api.create(pose));
        await started.promise;
        d.api.close();
        gate.resolve({id:'late'});
        if(name==='saveAnchor')assert.equal(await p,'native-1');
        else await assert.rejects(p);
        assert.equal(d.stats.close,1);
        assert(d.nodes.every(n=>n.dead));
    }
});

const orientations={Horizontal:22,Vertical:38};
const modes={None:0,Horizontal:12,Vertical:23,Both:42};
const classifications={None:0,Floor:2,Wall:4,Seat:7,Ceiling:12,Table:16,Window:20,Door:25};
function detector(supported=true){
    const hooks=new Map(),logs=[],rays={};
    const options={nativePlaneTrackingType:modes.None,enablePlaneClassification:false,pointCloudEnabled:true};
    const tracking={worldTrackingCapabilities:{planesTrackingSupported:supported},
        get worldOptions(){return options},
        set worldOptions(_){throw Error("Overwriting 'world' property is not allowed")}};
    const script={
        createEvent(kind){return {kind,bind(fn){hooks.set(kind,fn)}}},
        removeEvent(hook){hooks.delete(hook.kind)}
    };
    const emit=(event,...planes)=>hooks.get('WorldTracking'+event+'Event')({getPlanes:()=>planes});
    const open=Function('vec3','NativePlaneTrackingType','TrackedPlaneOrientation','TrackedPlaneClassification',
        'WorldRaycast',source('lensPlanes')+';return polyLensPlanes')(vec3,modes,orientations,classifications,rays);
    const {root,coords}=mounted();
    const api=open(M,coords,script,tracking,msg=>logs.push(msg));
    return {api,logs,tracking,hooks,emit,root,rays};
}
test('optional semantic permissions cannot disable plane tracking or replace the world settings object',()=>{
    const {tracking,api,logs}=detector();
    const opts=tracking.worldOptions;
    Object.defineProperty(opts,'enablePlaneClassification',{get:()=>false,set(){throw Error('unavailable')}});
    assert.equal(api.configure(3),3);
    assert.equal(opts.nativePlaneTrackingType,modes.Both);
    assert.equal(api.configure(0),0);
    assert.equal(opts.nativePlaneTrackingType,modes.None);
    assert.equal(tracking.worldOptions,opts);
    assert.deepEqual(logs,[]);
});
function surface(id,rotation=q(),world=false){
    const transform=new Matrix(v(5,35,-45),rotation,1);
    const data=[v(-20,0,30),v(30,0,30),v(30,0,-10),v(-20,0,-10),v(30,0,30),v(0,0,5)];
    const pivot=v(5,0,10);
    const convert=p=>world?transform.multiplyPoint(p):p;
    return {id,orientation:orientations.Horizontal,isValid:true,classification:classifications.Table,
        isSame(other){return other.id===id},size:v(50,0,40),transform,pivot:convert(pivot),
        mesh:{getVertexDataForAttribute(key){assert.equal(key,'position');
            return new Float32Array(data.map(convert).flatMap(p=>[p.x,p.y,p.z]))}}};
}
test('native plane events retain identity through plane revisions, mode changes and removal',()=>{
    const {api,emit,tracking,hooks,root,rays,logs}=detector();
    const options=tracking.worldOptions;
    assert.equal(api.configure(7),3);
    assert.equal(options.nativePlaneTrackingType,modes.Both);
    assert(options.enablePlaneClassification);
    assert.equal(hooks.size,4);
    const a=surface('a'),b=surface('b',euler(90,35,0),true);
    b.classification=classifications.Wall;b.orientation=orientations.Vertical;
    emit('PlanesAdded',a,b);
    const [floor,wall]=api.scan();
    assert.deepEqual(floor.center,{x:.05,y:-.1});
    near(floor.pose.position,v(.05,.35,.45));
    assert.equal(floor.alignment,100);assert.equal(wall.alignment,200);
    assert.equal(wall.classifications,16);assert.equal(floor.classifications,256);
    for(const row of [floor,wall]){
        assert.deepEqual(row.size,{x:.5,y:.4});assert.equal(row.boundary.length,4);
        assert(Math.abs(row.center.x-.05)<.00001&&Math.abs(row.center.y+.1)<.00001);
    }
    const field=surface('a');field.classification=classifications.Floor;
    emit('PlanesUpdated',field);
    const updated=api.scan().find(row=>row.id===floor.id);
    assert.equal(updated.classifications,4);
    assert(updated.revision>floor.revision);
    rays.raycastPlanes=(from,to)=>{
        near(from,v());near(to,v(0,0,-10000));
        return [{plane:surface('a'),position:v(-10,20,-30)},{plane:surface('x'),position:v()}];
    };
    const hits=api.cast({origin:v(),direction:forward});
    assert.equal(hits.size,1);near(hits.get(floor.id),v(-.1,.2,.3));
    api.configure(2);assert.deepEqual(api.scan().map(row=>row.id),[wall.id]);
    root.matrix=new Matrix(v(),q(),50);
    assert.equal(api.scan()[0].size.x,1);
    api.configure(3);
    emit('PlanesRemoved',surface('a'));
    assert.equal(api.scan().length,1);
    emit('Reset');assert.deepEqual(api.scan(),[]);
    emit('PlanesAdded',a);assert.notEqual(api.scan()[0].id,floor.id);
    a.isValid=false;assert.deepEqual(api.scan(),[]);
    api.close();api.close();
    assert.equal(hooks.size,0);
    assert.deepEqual(options,{nativePlaneTrackingType:0,enablePlaneClassification:false,pointCloudEnabled:true});
    assert.deepEqual(logs,[]);
});
test('missing boundaries remain unavailable and unsupported hosts never report a fake plane',()=>{
    const d=detector(false);
    assert.equal(d.api.configure(3),0);
    assert.equal(d.api.configure(1),0);
    assert.equal(d.logs.length,1);assert.equal(d.hooks.size,0);
    assert.deepEqual(d.api.scan(),[]);
    const {api,emit,hooks}=detector();
    api.configure(1);
    const a=surface('a');
    a.mesh=null;
    emit('PlanesAdded',a);assert.deepEqual(api.scan()[0].boundary,[]);
    a.mesh={getVertexDataForAttribute(){return new Float32Array([1,2,3,4,5,6,7,8,NaN])}};
    emit('PlanesUpdated',a);assert.deepEqual(api.scan()[0].boundary,[]);
    api.configure(0);assert.equal(hooks.size,0);
    api.configure(3);assert.equal(hooks.size,4);
    api.close();
});
