// Session-space value snapshots. These must never retain a scene node
// or a reference to a native component. Strides use the 64-bit XR ABI.
function polyARRecords(M,S,C){
    const {values:V,relative,parent,scenePose,enabled}=C;
    const {id,sub,value,format,status,guid}=V;
    const {v,v2,q,copy,add,rotate}=M;
    const array='Unity.Collections.NativeArray`1',changes=sub+'TrackableChanges`1';
    const plane=sub+'BoundedPlane',anchor=sub+'XRAnchor',ray=sub+'XRRaycast',image=sub+'XRTrackedImage';
    const cloud=sub+'XRPointCloud';
    const save=sub+'XRSaveAnchorResult',load=sub+'XRLoadAnchorResult';
    const types={Plane:plane,Raycast:ray,Anchor:anchor,TrackedImage:image,PointCloud:cloud};
    const strides={[cloud]:72,[plane]:120,[ray]:96,[image]:96,[anchor]:88,[save]:40,[load]:112,[sub+'XREraseAnchorResult']:24};
    const shapes={[plane]:['trackableId','subsumedById','pose','center','size','alignment','classifications','trackingState','nativePtr'],
        // As in the player, XRTrackedImage equality and hash exclude the native pointer and parent ID.
        [image]:['trackableId','sourceImageId','pose','size','trackingState'],
        [cloud]:['trackableId','pose','trackingState','nativePtr'],
        [anchor]:['trackableId','pose','trackingState','nativePtr','sessionId','parentId'],
        [ray]:['trackableId','pose','trackingState','nativePtr','distance','hitTrackableId']};
    const owns=type=>type===plane||type===anchor||type===ray||type===image||type===cloud;
    const handles=type=>owns(type)||type===save||type===load||type===changes;
    const fail=(type,reason)=>{throw S.exception(reason,'System.'+type+'Exception')};
    const invalid=why=>fail('InvalidOperation',why);
    const record=t=>t?.$box?t.value:t;
    const vectorHash=p=>M.vector(p.z===undefined?'Vector2':'Vector3','GetHashCode',p,[]);
    const vectorText=p=>S.call(p.z===undefined?'Vector2':'Vector3','ToString',p,[]);
    const classes=['Ceiling','DoorFrame','Floor','WallArt','WallFace','WindowFrame','Couch','Seat','Table',
        'InvisibleWallFace','InnerWallFace'];
    function flags(value){
        if(!value)return 'None';
        if(value&0x7ffff800)return String(value>>>0);
        const names=classes.filter((c,i)=>value&(1<<i));
        if(value>>>31)names.push('Other');
        return names.join(', ');
    }
    function label(row){
        if(row.$type!==plane)return 'UnityEngine.'+row.$type;
        const alignment={0:'None',100:'HorizontalUp',101:'HorizontalDown',200:'Vertical',300:'NotAxisAligned'};
        const state=['None','Limited','Tracking'];
        return 'Plane:\n'+Object.entries({trackableId:format(row.trackableId),parentId:format(row.parentId),
            subsumedById:format(row.subsumedById),pose:S.call('Pose','ToString',row.pose,[]),
            center:vectorText(row.center),size:vectorText(row.size),alignment:alignment[row.alignment]??row.alignment,
            classifications:flags(row.classifications),trackingState:state[row.trackingState]??row.trackingState,
            nativePtr:row.nativePtr}).map(([k,x])=>'\t'+k+': '+x+'\n').join('');
    }
    function key(other){
        const row=record(other);
        const part=k=>{
            const x=row[k];
            if(typeof x==='number')return x;
            if(x.$type===V.track)return V.format(x);
            if(x.$type==='System.Guid')return x.id;
            if(k==='pose')return M.ar(x.position).concat(M.ar(x.rotation)).join(',');
            if(x.x!==undefined)return M.ar(x).join(',');
            return S.boxes.valueKey(x);
        };
        return row.$type+':'+shapes[row.$type].map(part).join('/');
    }
    function equal(a,b){
        a=record(a);b=record(b);
        if(!a||!b||a.$type!==b.$type)return false;
        return shapes[a.$type].every(k=>{
            const x=a[k],y=b[k];
            if(x===y)return true;
            if(k==='pose')return !!S.call('Pose','Equals',x,[y]);
            if(x?.x!==undefined)return !!M.vector('Vector2','Equals',x,[y]);
            return S.boxes.equal(x,y);
        });
    }
    function hash(obj){
        const item=record(obj);
        let h=0;
        for(const k of shapes[item.$type]){
            // XRAnchor compares parent IDs but doesn't fold them into its hash.
            if(k==='parentId')continue;
            const x=item[k],n=k==='pose'?S.call('Pose','GetHashCode',x,[]):k==='distance'?M.floatHash(x):
                x?.x!==undefined?vectorHash(x):S.boxes.hash(x);
            h=Math.imul(h,486187739)+n|0;
        }
        return h;
    }
    function initial(type,identity=false){
        const emptyPose={position:v(),rotation:identity?q():q(0,0,0,0)};
        if(type===changes)return value(type,{added:S.zero(array),updated:S.zero(array),removed:S.zero(array),isCreated:false});
        if(type===save||type===load){
            const f={resultStatus:status(identity?-2:0),savedAnchorGuid:guid()};
            if(type===save)f.trackableId=id();
            else f.xrAnchor=initial(anchor,identity);
            return value(type,f);
        }
        const f={trackableId:id(),pose:emptyPose,trackingState:0,nativePtr:0,parentId:id()};
        if(type===plane)Object.assign(f,{subsumedById:id(),center:v2(),size:v2(),alignment:0,classifications:0});
        if(type===ray)Object.assign(f,{distance:0,hitTrackableId:id()});
        if(type===anchor)f.sessionId=S.guids.value();
        if(type===image)Object.assign(f,{size:v2(),sourceImageId:S.guids.value()});
        return value(type,f);
    }
    function capture(c){
        const item=initial(types[c.kind]);
        item.trackableId=copy(c.trackableId);
        item.parentId=copy(c.parentId);
        item.trackingState=c.trackingState;
        item.pose=relative(parent(c.manager.$node),scenePose(c.$node));
        if(c.kind==='Plane'){
            item.classifications=c.classifications;
            item.center=copy(c.centerInPlaneSpace);
            item.size=copy(c.size);
            item.alignment=c.alignment;
        }
        if(c.kind==='Raycast'){
            item.distance=c.distance;
            item.hitTrackableId=copy(c.hitTrackableId||c.plane?.trackableId||id());
        }
        if(c.kind==='Anchor')item.sessionId=copy(c.sessionId||C.identifier());
        if(c.kind==='TrackedImage'){item.size=copy(c.size);item.sourceImageId=copy(c.sourceImageId)}
        return item;
    }

    function dispose(row){
        if(row?.isCreated){
            for(const x of [row.added,row.updated,row.removed])S.buffers.dispose(x);
            row.isCreated=false;
        }
    }
    function create(type,how,added,updated,removed,fill=initial(type)){
        const sizes=[added,updated,removed],names=['added','updated','removed'];
        const out=value(changes,{isCreated:true});
        try{
            for(let i=0;i<3;i++){
                const zero=i===2?id():fill,width=i===2?16:strides[type];
                const src=sizes[i],count=typeof src==='number'?src:src.length;
                const a=out[names[i]]=S.buffers.make(array,count,how,zero,width);
                if(Array.isArray(src))for(let j=0;j<count;j++)S.buffers.put(a,j,src[j]);
            }
            return out;
        }catch(e){dispose(out);throw e}
    }
    function delta(m,how){
        if(!enabled(m))invalid('Tracking subsystem is not running');
        const before=m.subsystem.reader,seen=new Map(),added=[],updated=[],removed=[];
        for(const [key,c] of m.rows){
            const prior=before?.get(key);
            if(!prior)added.push(capture(c));
            else if(prior.tick!==c.changeRevision||prior.instance!==c)updated.push(capture(c));
            seen.set(key,{tick:c.changeRevision,instance:c,id:copy(c.trackableId)});
        }
        if(before)for(const [key,row] of before)if(!seen.has(key))removed.push(row.id);
        const result=create(types[m.kind],how,added,updated,removed);
        // The manager and a direct subsystem caller each have one cursor.
        // Advance after allocation succeeds, never on a rejected request.
        m.subsystem.reader=seen;
        return result;
    }
    function boundary(m,key,how,ref){
        if(how!==3&&how!==4)invalid('GetBoundary requires TempJob or Persistent storage');
        if(!enabled(m))invalid('Plane subsystem is not running');
        const src=m.rows.get(format(key))?.boundary;
        const n=src?S.buffers.count(src):0;
        let target=S.get(ref);
        if(!target?.block?.live||S.buffers.count(target)!==n){
            const next=S.buffers.make(array,n,how,v2(),8);
            try{if(target?.block?.live)S.buffers.dispose(target)}
            catch(e){S.buffers.dispose(next);throw e}
            S.write(ref,next);
            target=S.get(ref);
        }
        for(let i=0;i<n;i++)S.buffers.put(target,i,S.buffers.get(src,i));
    }
    function changeCall(name,x,args,kind){
        const [a,b,c,d,e,f,g]=args;
        if(name==='Dispose')return dispose(x);
        if(name==='get_isCreated')return !!x.isCreated;
        if(name.startsWith('get_'))return copy(x[name.slice(4)]);
        if(name==='CopyFrom')return create(kind,d,S.buffers.toArray(a),S.buffers.toArray(b),S.buffers.toArray(c));
        if(name!=='.ctor')throw Error(changes+'.'+name);
        if(args.length===3)return value(changes,{added:copy(a),updated:copy(b),removed:copy(c),isCreated:true});
        if(args.length===7){
            const out=create(kind,g,b,d,f);
            try{
                for(const [target,source] of [[out.added,a],[out.updated,c],[out.removed,e]]){
                    if(source==null)continue;
                    let i=0;
                    for(const item of S.collections.items(source))S.buffers.put(target,i++,item);
                }
                return out;
            }catch(err){dispose(out);throw err}
        }
        if(args.length===9)return fromPointers(kind,args);
        return create(kind,d,a,b,c,e);
    }

    // Native plug-ins provide a stride and a default record so older,
    // shorter exports can be read without interpreting padding as fields.
    function fromPointers(type,args){
        const [a,b,c,d,e,f,fill,stride,allocator]=args;
        if(!S.pointers||!S.doc.ar.layouts?.[type])invalid('Missing trackable memory layout');
        const codec=polyStorageViews(S).codec;
        const shape=codec(S.doc.ar.layouts[type]),key=codec(S.doc.ar.layouts[V.track]);
        const out=create(type,allocator,b,d,f,fill);
        function transfer(target,pointer,count,step,item,base){
            if(!count)return;
            if(!Number.isSafeInteger(step)||step<=0)fail('ArgumentOutOfRange','Invalid trackable stride');
            const src=S.pointers.bytes(pointer,count*step);
            const view=new DataView(new ArrayBuffer(item.size));
            if(base)item.write(view,0,base);
            const data=new Uint8Array(view.buffer);
            for(let i=0;i<count;i++){
                data.set(src.subarray(i*step,i*step+Math.min(step,item.size)));
                S.buffers.put(target,i,item.read(view,0));
            }
        }
        try{
            transfer(out.added,a,b,stride,shape,fill);
            transfer(out.updated,c,d,stride,shape,fill);
            transfer(out.removed,e,f,key.size,key);
            return out;
        }catch(err){dispose(out);throw err}
    }

    function make(type,args,kind){
        const [a,b,c,d,e,f,g,h,i,j]=args;
        if(type===save)return value(type,{resultStatus:copy(a),trackableId:copy(b),savedAnchorGuid:copy(c)});
        if(type===load)return value(type,{resultStatus:copy(a),savedAnchorGuid:copy(b),xrAnchor:copy(c)});
        const row=initial(type);
        row.trackableId=copy(a);
        if(type===image){
            row.sourceImageId=copy(b);row.pose=copy(c);row.size=copy(d);
            row.trackingState=e;row.nativePtr=f;if(g)row.parentId=copy(g);
        }else if(type===plane){
            row.subsumedById=copy(b);row.pose=copy(c);row.center=copy(d);row.size=copy(e);
            row.alignment=f;row.trackingState=g;row.nativePtr=h;
            row.classifications=kind===sub+'PlaneClassification'?[0,16,4,1,256,128,2,32][i]??2147483648:i;
            if(j)row.parentId=copy(j);
        }else{
            row.pose=copy(b);row.trackingState=c;row.nativePtr=d;
            if(type===ray){
                row.distance=e;row.hitTrackableId=copy(f);
                if(g)row.parentId=copy(g);
            }else{
                if(e?.$type===V.track)row.parentId=copy(e);
                else if(e)row.sessionId=copy(e);
                if(f)row.parentId=copy(f);
            }
        }
        return row;
    }
    function call(type,name,target,args,generic){
        const x=record(S.get(target)),[a,b,c,d]=args;
        function finish(item){if(target?.$ref)S.write(target,item);return item}
        if(type===changes){
            const r=changeCall(name,x,args,generic);
            if(name==='Dispose'&&target?.$ref)S.write(target,x);
            return name==='.ctor'?finish(r):r;
        }
        if(name==='.ctor')return finish(make(type,args,generic));
        if(name==='get_defaultValue')return initial(type,true);
        if(name==='Equals')return +equal(x,a);
        if(name==='op_Equality')return +equal(a,b);
        if(name==='op_Inequality')return +!equal(a,b);
        if(name==='GetHashCode')return hash(x);
        if(name==='ToString')return label(x);
        if(name.startsWith('get_')&&Object.prototype.hasOwnProperty.call(x,name.slice(4)))return copy(x[name.slice(4)]);
        if(type===plane){
            switch(name){
                case 'get_extents':return v2(x.size.x*.5,x.size.y*.5);
                case 'get_width':return x.size.x;
                case 'get_height':return x.size.y;
                case 'get_normal':return rotate(x.pose.rotation,v(0,1,0));
                case 'get_classification':return 0;
                // Unity 6.7 BoundedPlane promotes its Vector2 centre to XY
                // for these two operations. ARPlane.center uses local XZ.
                case 'get_plane':{
                    const n=rotate(x.pose.rotation,v(0,1,0));
                    return {$type:'Plane',normal:n,distance:-(n.x*x.center.x+n.y*x.center.y)};
                }
                case 'GetCorners':{
                    const p=x.pose,center=add(p.position,rotate(p.rotation,v(x.center.x,x.center.y,0)));
                    const point=(sx,sz)=>add(center,rotate(p.rotation,v(sx*x.size.x*.5,0,sz*x.size.y*.5)));
                    S.write(a,point(-1,-1));S.write(b,point(-1,1));
                    S.write(c,point(1,1));S.write(d,point(1,-1));return;
                }
            }
        }
        throw Error(type+'.'+name);
    }
    return {call,capture,delta,boundary,dispose,key,equal,hash,label,initial,owns,handles,strides};
}
