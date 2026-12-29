// Unity XR Hands shape and pose semantics, computed from tracking-space poses.
// The provider's calibration travels with the exported asset. Never manufacture
// a successful test from an absent input joint.
function polyHandShapes(M,S) {
    const {v,unit,rotate,add,sub,len,cross,dot,inv,clamp,deg,rad}=M;
    const xr=S.doc.xr;
    const names=['FullCurl','BaseCurl','TipCurl','Pinch','Spread'];
    const angle=(a,b)=>Math.acos(clamp(dot(a,b)/(len(a)*len(b)),-1,1))*deg;
    const ratio=(value,limits,k)=>(value-limits[k])/(limits[k+1]-limits[k]);
    const project=(a,b,q)=>rotate(inv(q),sub(b.position,a.position));
    function bend(a,b,c){
        const before=sub(b.position,a.position),after=sub(c.position,b.position);
        if(dot(cross(before,after),rotate(b.rotation,v(1)))<0)return 180;
        return 180-angle(before,after);
    }
    // The debug UI and gesture recognizers can ask for the same calibrated
    // shape in Dynamic and BeforeRender. A new pose array, calibration or
    // requested bit mask always gets a fresh calculation.
    const prior=[null,[],[]];
    function sample(side,finger,requested){
        const hand=S.spatial.readHand(side),limits=xr.limits?.[finger];
        if(!hand||!limits)return {types:0,values:[0,0,0,0,0]};
        const last=prior[side][finger];
        if(last&&last.hand===hand&&last.limits===limits&&last.requested===requested)return last.result;
        const result={types:0,values:[0,0,0,0,0]};
        prior[side][finger]={hand,limits,requested,result};
        const read=id=>hand[id];
        const set=(i,value)=>{
            if(!Number.isFinite(value))return;
            result.types|=1<<i;result.values[i]=clamp(value);
        };
        const end=(finger+1)*5,start=finger?end-4:2;
        const wrist=read(0);
        if(requested&7){
            const a=read(start),b=read(start+1),c=read(start+2),d=read(start+3),e=finger?read(end):null;
            const j0=a&&b&&c?bend(a,b,c):NaN,j1=b&&c&&d?bend(b,c,d):NaN,j2=c&&d&&e?bend(c,d,e):NaN;
            if(requested&1){
                const third=finger&&limits[4]>0&&limits[5]>0;
                const total=ratio(j0,limits,0)+ratio(j1,limits,2)+(third?ratio(j2,limits,4):0);
                set(0,1-total/(third?3:2));
            }
            if(requested&2){
                if(finger)set(1,1-ratio(j0,limits,6));
                else if(a&&b&&read(6)&&read(7)){
                    const p=project(a,b,wrist.rotation),q=project(read(6),read(7),wrist.rotation);
                    p.x=q.x=0;p.z=Math.abs(p.z);q.z=Math.abs(q.z);
                    set(1,p.y>q.y?0:ratio(angle(p,q),limits,6));
                }
            }
            if(requested&4){
                const base=clamp(ratio(finger?j1:j0,limits,8));
                const tip=clamp(ratio(finger?j2:j1,limits,10));
                set(2,1-(base+tip)/2);
            }
        }
        if(requested&8&&finger&&read(end)&&read(5)){
            set(3,1-ratio(len(sub(read(end).position,read(5).position)),limits,12));
        }
        if(requested&16&&finger<4){
            const [a,b,c,d]=(finger?[end-3,end-2,end+2,end+3]:[2,5,6,7]).map(read);
            if(a&&b&&c&&d){
                const p=project(a,b,wrist.rotation),q=project(c,d,wrist.rotation);
                p.y=q.y=0;p.z=Math.abs(p.z);q.z=Math.abs(q.z);
                set(4,(q.x-p.x)*(side===1?1:-1)>0?0:ratio(angle(p,q),limits,14));
            }
        }
        return result;
    }
    function calculate(side,finger,requested){
        const r=sample(side,finger,requested);
        return {types:r.types,values:r.values.slice()};
    }
    // Serialized inline gesture fields use Unity's m_ names. Imported
    // XRHandShape/XRHandPose assets use compact data from HandAssetCompiler.
    const field=(obj,k)=>k in obj?obj[k]:obj['m_'+k[0].toUpperCase()+k.slice(1)];
    function condition(rule,side){
        const targets=rule.targets||(rule.m_Targets||[]).map(t=>({shapeType:t.m_ShapeType,
            desired:t.m_Desired,lowerTolerance:t.m_LowerTolerance,upperTolerance:t.m_UpperTolerance}));
        const request=targets.reduce((mask,r)=>mask|1<<r.shapeType,0);
        const data=sample(side,field(rule,'fingerID'),request);
        return targets.every(r=>{
            const x=data.values[r.shapeType];
            return !!(data.types&1<<r.shapeType)&&x>=r.desired-r.lowerTolerance&&x<=r.desired+r.upperTolerance;
        });
    }
    function orientation(def,root,side,override){
        const origin=S.map[xr.space],head=S.map[xr.head];
        if(!def||!origin||!head||!root)return false;
        const space=S.world(origin),camera=S.world(head);
        const link=override||field(def,'targetTransform');
        const target=link&&link.$node&&!link.$node.dead?S.world(link.$node):null;
        const userSide=side===1?1:-1;
        const forward=v(0,0,1),up=v(0,1),right=v(1),palm=v(0,-1);
        const pose=add(space.p,rotate(space.q,root.position));
        function check(condition,target){
            const [axis,alignment,reference,tolerance,horizontal]=Array.isArray(condition)?condition:
                [condition.m_HandAxis,condition.m_AlignmentCondition,condition.m_ReferenceDirection,condition.m_AngleTolerance,condition.m_IgnorePositionY];
            const local=rotate(root.rotation,[palm,v(userSide),forward][axis]);
            let world;
            if(target)world=reference===0?sub(target.p,pose):rotate(target.q,[null,forward,up,right][reference]);
            else world=reference===0?rotate(space.q,up):reference===1?sub(camera.p,pose):
                rotate(camera.q,[null,null,forward,palm,v(-userSide)][reference]);
            const ref=rotate(inv(space.q),world);
            if(horizontal)ref.y=local.y=0;
            if(len(ref)<1e-8||len(local)<1e-8)return false;
            const d=dot(unit(local),unit(ref));
            if(alignment===1)return Math.abs(d)<Math.sin(clamp(tolerance,0,90)*rad);
            return (alignment===0?d:-d)>Math.cos(tolerance*rad);
        }
        return (field(def,'userConditions')||[]).every(c=>check(c,null))&&
            (!target||(field(def,'targetConditions')||[]).every(c=>check(c,target)));
    }
    function matches(asset,side,override=null){
        if(!S.spatial.tracked(side)||!asset)return false;
        const method=S.doc.types?.$handConditions?.[asset.$type];
        if(method!=null){
            const subsystem=S.spatial.provider?.current;
            if(!subsystem?.running)return false;
            const hand=side===1?subsystem.leftHand:subsystem.rightHand;
            // A gesture's target applies only to this evaluation. Do not
            // mutate the shared pose or its authored orientation object.
            const pose=override&&asset.m_RelativeOrientation?
                {...asset,m_RelativeOrientation:{...asset.m_RelativeOrientation,m_TargetTransform:override}}:asset;
            return !!S.run(method,[pose,{$type:'XR.Hands.XRHandJointsUpdatedEventArgs',
                hand:M.copy(hand),'<subsystem>k__BackingField':subsystem}]);
        }
        if(asset.handShape)return matches(asset.handShape,side)&&orientation(asset.relativeOrientation,S.spatial.readHand(side)?.[0],side,override);
        return !!asset.fingerShapeConditions&&asset.fingerShapeConditions.every(c=>condition(c,side));
    }
    function call(type,name,x,args){
        const [a,b,c]=args;
        if(type.endsWith('.XRFingerShapeMath'))return calculate(a.side,b,c);
        if(type.endsWith('.XRFingerShape')){
            if(name==='get_types')return x.types||0;
            const id=names.indexOf(name.slice(6));
            const valid=id!==-1&&!!(x.types&1<<id);
            S.write(a,valid?x.values[id]:0);
            return +valid;
        }
        if(name==='CheckConditions'){
            if(type.endsWith('.XRHandRelativeOrientation'))return +orientation(x,a,b,null);
            return +matches(x,a.hand.side);
        }
        if(name==='CheckCondition')return +condition(x,a.hand.side);
        if(name.startsWith('get_'))return field(x,name.slice(4));
        if(name.startsWith('set_')){x[name.slice(4)]=a;return}
        throw Error('Unbound gesture operation '+name);
    }
    return {call,matches,calculate};
}
