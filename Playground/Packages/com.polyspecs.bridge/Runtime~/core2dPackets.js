// Optional Physics Core 2D native module. Each scalar occupies one aligned
// word. Keep opaque IDs in their original integer fields, including high
// bit collision categories, and never serialize handle bit patterns as floats.
function polyCore2DPackets(M,S){
    const session=S.adapter.openCore2D?.();
    const fail=(message,type='InvalidOperationException')=>{throw S.exception('Physics Core 2D: '+message,'System.'+type)};
    if(typeof session!=='function')fail('Native module unavailable','PlatformNotSupportedException');
    const ops=Object.freeze({"Open":1,
        "Close":2,
        "Step":3,
        "WorldStats":4,
        "Gravity":5,
        "Sleep":6,
        "Continuous":7,
        "RestitutionThreshold":8,
        "RestitutionSteps":9,
        "Propagate":10,
        "HitThreshold":11,
        "Tune":12,
        "RecycleDistance":13,
        "SpeedLimit":14,
        "BodyMoves":15,
        "Impacts":16,
        "Contacts":17,
        "Sensors":18,
        "Thresholds":19,
        "WarmStart":20,
        "PairRule":21,
        "WorldBounds":22,
        "WorldChecksum":23,
        "HasContact":24,
        "ContactData":25,
        "DrawList":26,
        "CreateBody":32,
        "DestroyBody":33,
        "BodyPose":34,
        "BodyMass":35,
        "BodyInfo":36,
        "BodyBox":37,
        "BodyTransform":38,
        "TargetPose":39,
        "Velocity":40,
        "Spin":41,
        "ApplyForce":42,
        "CenterForce":43,
        "Torque":44,
        "Impulse":45,
        "CenterImpulse":46,
        "AngularImpulse":47,
        "ClearForces":48,
        "LocalPoint":49,
        "WorldPoint":50,
        "LocalVector":51,
        "WorldVector":52,
        "LocalVelocity":53,
        "WorldVelocity":54,
        "Awake":55,
        "WakeContacts":56,
        "AllowSleep":57,
        "EnableBody":58,
        "BodyGravity":59,
        "Drag":60,
        "SpinDrag":61,
        "SleepThreshold":62,
        "SafetyFactor":63,
        "MotionLocks":64,
        "Bullet":65,
        "ContactRecycling":66,
        "BodyType":67,
        "RefreshMass":68,
        "SetMass":69,
        "BodyShapes":70,
        "BodyContacts":71,
        "BodyJoints":72,
        "ReadForces":73,
        "FastRotation":74,
        "SetTotalForce":75,
        "SetTotalTorque":76,
        "BodyContactEvents":77,
        "BodyHitEvents":78,
        "CreateShape":96,
        "DestroyShape":97,
        "ShapeInfo":98,
        "ShapeMass":99,
        "ShapeBounds":100,
        "SetDensity":101,
        "SetMaterial":102,
        "SetFilter":103,
        "SensorEvents":104,
        "ContactEvents":105,
        "HitEvents":106,
        "TestPoint":107,
        "ClosestPoint":108,
        "ShapeContacts":109,
        "SensorOverlaps":110,
        "ShapeGeometry":111,
        "ShapeRay":112,
        "SetGeometry":113,
        "ShapeMeasures":114,
        "ShapeProjection":115,
        "ToggleSensor":116,
        "ShapeCallbacks":117,
        "OverlapBox":128,
        "OverlapProxy":129,
        "CastRay":130,
        "CastShape":131,
        "Explosion":132,
        "PolygonHull":133,
        "CreateJoint":152,
        "DestroyJoint":153,
        "JointData":154,
        "JointPose":155,
        "JointSettings":156,
        "JointAnchorA":157,
        "JointAnchorB":158,
        "JointCollision":159,
        "JointWake":160,
        "JointForceLimit":161,
        "JointTorqueLimit":162,
        "JointTuning":163,
        "ConfigureJoint":164,
        "JointSpringReaction":165,
        "MathAtan2":180,
        "MathCosSin":181,
        "MathSpringDamper":182,
        "RotateCreateAngle":183,
        "RotateGetAngle":184,
        "RotateGetRelativeAngle":185,
        "RotateUnwindAngle":186,
        "RotateIntegrateRotation":187,
        "RotateLerpRotation":188,
        "RotateAngularVelocity":189,
        "RotateNormalize":190,
        "RotateMultiplyRotation":191,
        "RotateInverseMultiplyRotation":192,
        "RotateRotateVector":193,
        "RotateInverseRotateVector":194,
        "RotateRotate":195,
        "TransformTransformPoint":196,
        "TransformInverseTransformPoint":197,
        "TransformMultiplyTransform":198,
        "TransformInverseMultiplyTransform":199,
        "GeometryMass":210,
        "GeometryBox":211,
        "GeometryPoint":212,
        "GeometryNear":213,
        "GeometryRay":214,
        "GeometryCast":215,
        "BoxRay":216,
        "PairManifold":220,
        "LineDistance":221,
        "ProxyDistance":222,
        "PairCast":223,
        "TimeOfImpact":224,
        "CheckedHull":225,
        "Compose":226,
        "TreeOpen":227,
        "TreeClose":228,
        "TreeInsert":229,
        "TreeDelete":230,
        "TreeMove":231,
        "TreeFilter":232,
        "TreeClear":233,
        "TreeInfo":234,
        "TreeOverlap":235,
        "TreeRay":236,
        "TreeCast":237,
        "FloatShapes":238,
        "WindShapes":239,
        "WorldPeaks":240,
        "WorldTimings":241,
        "WorldCounters":242,
        "WorldLimit":243,
        "MoveCharacter":244,
        "Capture":245,
        "Restore":246,
        "Release":247,
        "ResetWorld":248,
        "Slice":249,
        "Fragment":250,
        "FragmentMasked":251});
    const cache=[],limit=16*1024*1024;
    let buffer=new ArrayBuffer(1024),u=new Uint32Array(buffer),f=new Float32Array(buffer),n=0;
    let output=new ArrayBuffer(1024),bits=new Uint32Array(output),floats=new Float32Array(output),size=0,start=0;
    function room(m){
        if(n+m<=u.length)return;
        if(n+m>limit)fail('Input too large','ArgumentOutOfRangeException');
        const old=u;
        u=new Uint32Array(Math.min(limit,Math.max(n+m,u.length*2)));u.set(old);
        f=new Float32Array(buffer=u.buffer);
    }
    function begin(name){
        if(!ops[name])fail('Unknown operation '+name,'NotSupportedException');
        n=1;u[0]=ops[name];size=start=0;
        return packet;
    }
    function word(x){room(1);u[n++]=x;return packet}
    function flag(x){return word(x?1:0)}
    function real(x){room(1);f[n++]=x;return packet}
    function point(v){room(2);f[n++]=v?.x??0;f[n++]=v?.y??0;return packet}
    function rotation(v){return point(v?.direction)}
    function frame(t){return point(t?.position).rotation(t?.rotation)}
    function id(v){
        const h=v?.m_PhysicsHandle??v;
        return word(h?.m_Index1).word((h?.m_World0<<16)|(h?.m_Generation&65535));
    }
    const worldToken=v=>((v?.m_Index1<<16)|(v?.m_Generation&65535))>>>0;
    function world(v){return word(worldToken(v))}
    function wide(x){
        if(!x?.$i64&&typeof x!=='number')fail('Missing integer value','ArgumentException');
        return word(x?.$i64?x.hi:Math.floor(x/4294967296)).word(x?.$i64?x.lo:x);
    }
    function send(expected,allowStale=false,contacts){
        // Exact-length input lets the receiver reject truncated and
        // overlong commands before it writes to a world. Reuse fixed sizes.
        const a=n<257?(cache[n]??(cache[n]=new Uint32Array(n))):new Uint32Array(n);
        a.set(u.subarray(0,n));
        if(contacts){
            // Consume both handles and the manifold before entering game
            // code. A callback may use the normal packet buffers for reads.
            const op=u[0];
            size=session(a.buffer,output,contacts.words.buffer,()=>{
                bits.set(contacts.words);
                size=contacts.words.length;start=0;
                return contacts.read(reply);
            });
            u[0]=op;
        }else size=session(a.buffer,output);
        if(size>bits.length){
            if(expected!=null||size>limit)fail('Invalid output size '+size);
            // Only variable-length, read-only queries may be repeated.
            bits=new Uint32Array(Math.min(limit,Math.max(bits.length*2,size)));
            floats=new Float32Array(output=bits.buffer);
            const again=session(a.buffer,output);
            if(size!==again)fail('Query result changed while reading');
        }
        if(!Number.isInteger(size))fail('Missing response');
        if(size<0){
            if(size===-2&&allowStale){size=0;return null}
            const errors=['','Invalid packet','Invalid or destroyed object','Invalid argument','World allocation failed','Unsupported operation'];
            fail((errors[-size]||'Native error')+' (#'+u[0]+')',size===-3?'ArgumentException':size===-5?'NotSupportedException':undefined);
        }
        if(expected!=null&&expected!==size)fail('Wrong reply length for #'+u[0]);
        start=0;
        return reply;
    }
    function finish(){if(start!==size)fail('Incomplete reply for #'+u[0])}
    function next(){if(start>=size)fail('Short reply for #'+u[0]);return start++}
    const integer=()=>bits[next()],number=()=>floats[next()],vector=()=>M.v2(number(),number());
    const value=(type,fields)=>Object.assign({$type:'Unity.U2D.Physics.'+type,$struct:true},fields);
    function readWorld(){
        const x=integer();
        return value('PhysicsWorld',{m_Index1:x>>>16,m_Generation:x&65535});
    }
    function readId(type){
        const i=integer(),x=integer();
        const handle=value('PhysicsHandle',{m_Index1:i|0,m_World0:x>>>16,m_Generation:x&65535});
        return type?value(type,{m_PhysicsHandle:handle}):handle;
    }
    function read64(){
        const high=integer();
        return S.i64.make(integer(),high);
    }
    const readRotation=()=>value('PhysicsRotate',{direction:vector()});
    const readFrame=()=>value('PhysicsTransform',{position:vector(),rotation:readRotation()});
    const reply={remaining:()=>size-start,finish,word:integer,flag:()=>!!integer(),real:number,point:vector,
        rotation:readRotation,frame:readFrame,world:readWorld,id:readId,wide:read64};
    const packet={word,flag,real,point,rotation,frame,id,world,wide,send};
    return {begin,value,worldToken};
}
