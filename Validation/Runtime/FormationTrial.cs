using System;
using Unity.Collections;
using Unity.Jobs;
using Unity.Mathematics;
using UnityEngine;
using Random=Unity.Mathematics.Random;

// A compact formation controller. A steering job computes a new pose for
// each pilot. A dependent job derives a tracking target for the next step.
public sealed class FormationTrial : MonoBehaviour
{
    public int count,phase,checks;
    public float[] samples=new float[6144];
    public int[] phaseChecks=new int[48],phaseValues=new int[48];
    public bool complete;
    [NonSerialized] public string failure;
    public Transform[] pilots;
    const int Size=8;

    struct Flyer {
        public float3 position;
        public quaternion rotation;
        public float2 trim;
        public float speed;
        public int2 group;
    }
    struct Guide : IJobParallelFor {
        [ReadOnly] public NativeArray<Flyer> start;
        [WriteOnly] public NativeArray<Flyer> end;
        public RigidTransform lead;
        public float seconds;
        public float3 center;
        public void Execute(int index){
            var item=start[index];
            float side=item.group.x==0?-1:1;
            var slot=math.float3(side*(.32f+item.group.y*.41f),item.trim.x,-.45f*item.group.y);
            var target=math.transform(lead,slot);
            float3 offset=target-item.position;
            float3 wing=math.normalizesafe(item.position-center,math.right());
            var direction=math.normalizesafe(offset+wing*.08f,math.forward(item.rotation));
            if(math.any(math.abs(item.position.xy)>new float2(3f,1.5f))){
                var normal=math.normalizesafe(new float3(-item.position.xy,0));
                if(math.dot(direction,normal)<0)direction=math.reflect(direction,normal);
            }
            var aim=quaternion.LookRotationSafe(direction,math.up());
            var tilt=quaternion.RotateZ(side*(.1f+item.trim.y));
            var heading=math.mul(aim,tilt);
            item.rotation=math.slerp(item.rotation,heading,math.saturate(seconds*6f));
            float pace=math.sqrt(math.dot(offset,offset));
            float weight=1f-math.exp(-seconds*4f);
            item.speed=math.lerp(item.speed,math.clamp(pace,.32f,2.5f),weight);
            item.position+=math.forward(item.rotation)*(item.speed*seconds);
            end[index]=item;
        }
    }
    struct Focus : IJob {
        [ReadOnly] public NativeArray<Flyer> start;
        [WriteOnly] public NativeArray<float3> center;
        public void Execute(){
            float3 sum=float3.zero;
            for(int i=0;i<start.Length;i++)sum+=start[i].position;
            center[0]=sum/start.Length;
        }
    }

    NativeArray<Flyer> current,next;
    NativeArray<float3> centroid;
    void Dispose(){
        if(current.IsCreated)current.Dispose();
        if(next.IsCreated)next.Dispose();
        if(centroid.IsCreated)centroid.Dispose();
    }
    void OnDestroy()=>Dispose();
    void Read(float value){
        if(!math.isfinite(value))throw new InvalidOperationException("Nonfinite sample at "+count);
        samples[count++]=value;
    }
    void Read(float2 v){Read(v.x);Read(v.y);}
    void Read(float3 v){Read(v.x);Read(v.y);Read(v.z);}
    void Read(float4 v){Read(v.x);Read(v.y);Read(v.z);Read(v.w);}
    void Check(bool valid){
        if(!valid)throw new InvalidOperationException("Formation check "+checks+" phase "+phase);
        checks++;
    }
    void Spawn(){
        Check(pilots.Length==Size);
        current=new NativeArray<Flyer>(Size,Allocator.Persistent);
        next=new NativeArray<Flyer>(Size,Allocator.Persistent,NativeArrayOptions.UninitializedMemory);
        centroid=new NativeArray<float3>(1,Allocator.Persistent);
        for(int i=0;i<Size;i++){
            var stream=Random.CreateFromIndex((uint)i+77u);
            float3 offset=stream.NextFloat3(-.18f,.18f);
            float2 trim=stream.NextFloat2Direction()*.13f;
            float3 spin=math.forward(stream.NextQuaternionRotation());
            int2 grid=new int2(i%2,i/2);
            var pilot=new Flyer{
                position=new float3((grid.x-.5f)*(1+grid.y),.17f*grid.y,-.2f*grid.y)+offset,
                rotation=quaternion.LookRotation(math.normalize(math.forward()+spin*.15f),math.up()),
                trim=trim,speed=stream.NextFloat(.25f,.95f),group=grid
            };
            current[i]=pilot;
            Check(math.abs(math.length(pilot.rotation.value)-1)<.00001f);
            Read(pilot.position);Read(pilot.rotation.value);Read(pilot.trim);Read(pilot.speed);
        }
        new Focus{start=current,center=centroid}.Schedule().Complete();
        Read(centroid[0]);
    }
    void Advance(int step){
        float t=step*.11f;
        math.sincos(t,out float x,out float z);
        var pitch=quaternion.RotateX(.075f*x);
        var yaw=quaternion.RotateY(.4f*z);
        var goal=new RigidTransform(math.mul(yaw,pitch),new float3(1.2f*x,.7f*math.sin(2*t),1.8f+z));
        var flight=new Guide{start=current,end=next,center=centroid[0],seconds=1f/(step%3==0?24:48),lead=goal};
        var move=flight.Schedule(Size,3);
        var focus=new Focus{start=next,center=centroid};
        focus.Schedule(move).Complete();
        var prior=current;current=next;next=prior;
        var center=centroid[0];
        Read(center);
        for(int i=0;i<Size;i++){
            var item=current[i];
            Check(math.all(math.isfinite(item.position))&&math.distance(item.position,center)<5);
            Check(item.speed>0&&math.abs(math.length(item.rotation.value)-1)<.00001f);
            var go=pilots[i];
            go.SetPositionAndRotation(item.position,item.rotation);
            float3 right=go.right,forward=go.forward;
            Read((float3)go.position);Read(right);Read(forward);Read(item.speed);
            Check(math.abs(math.dot(forward,right))<.00001f);
            var unroll=math.mul(math.conjugate(item.rotation),right);
            Read(unroll.xy);
        }
        var lead=current[0];
        var basis=math.orthonormalize(new float3x3(lead.rotation));
        var normal=math.projectsafe(center,basis.c0);
        Read(normal);Read(math.determinant(basis));
        float3 elevation=math.forward(lead.rotation);
        Read(math.degrees(math.asin(elevation.y))*.01f);
        Read(math.atan2(elevation.x,elevation.z));
    }
    // Project each root and wing tip into the formation camera, select
    // its sector, and pack visibility flags for a compact radar display.
    void Radar(){
        float angle=math.radians(56f);
        float focal=math.rcp(math.tan(angle*.5f));
        var camera=math.mul(float4x4.Translate(new float3(.15f,.1f,4)),float4x4.Scale(new float3(focal,focal,1)));
        float2 min=new float2(float.MaxValue),max=new float2(-float.MaxValue);
        int2 grid=new int2(64,32);
        int visible=0;
        for(int i=0;i<Size;i++){
            var v=current[i];
            var pose=float4x4.TRS(v.position,v.rotation,new float3(.5f,1,1));
            Matrix4x4 matrix=pose;
            float4x4 model=matrix;
            var lhs=math.mul(camera,model);
            var origin=lhs.c3;
            float4 offset=lhs.c0;
            float4 tip=origin+offset;
            float4 back=origin-offset;
            float4 projected=(new float4(tip.xy,back.xy)/new float4(tip.zz,back.zz))*.5f+.5f;
            min=math.min(min,math.min(projected.xy,projected.zw));
            max=math.max(max,math.max(projected.xy,projected.zw));
            var bounds=new float3x2(tip.xyz,back.xyz);
            var shown=bounds>new float3x2(0f);
            for(int column=0;column<2;column++){
                bool3 mask=shown[column];
                float3 p=bounds[column];
                bool3 inside=true;
                inside[2]=p[2]>0;
                inside[0]=math.abs(p.x)<p.z;
                inside[1]=math.abs(p.y)<p.z;
                Check(inside.z&&mask[2]);
                float2 raw=(p.xy/p.z)*.5f+.5f;
                bool inView=math.all(inside);
                Check(inView==(math.all(raw>0f)&&math.all(raw<1f)));
                if(inView)visible++;
                Read(raw);Read(inView?1:0);
                // Pin offscreen markers to the nearest radar cell.
                float2 uv=math.clamp(raw,0f,.99999f);
                var pixel=(int2)math.trunc(uv*(float2)grid);
                Check(math.all(pixel>new int2(-1))&&math.all(pixel<grid));
                float2 center=((float2)pixel+.5f)/(float2)grid;
                float2 delta=-center+uv;
                Check(math.all(math.abs(delta)<.02f));
                Read(uv);Read(center);Read(delta);
                Read(math.csum(math.select(new float3(0),p,mask)));
            }
            Read(math.cmin(projected));Read(math.cmax(projected));
            var rect=new int4((int2)math.round(projected.xy*64),(int2)math.round(projected.zw*64));
            rect[1]=rect[1]+1;
            int4 lanes=rect.xwyy+v.group.yxyx;
            int2 lane=lanes.yz;
            Read(lane.x);Read(lane.y);
            var packed=(uint4)lanes+((uint4)rect<<8);
            Read(packed.w);Read(packed.x);
        }
        Check(visible>0&&visible<Size*2);Read(visible);
        Read(min);Read(max);
        Read(math.atan(math.distance(min,max)));Read(math.log2(focal));
    }

    void Frames(){
        var baseRotation=quaternion.Euler(.13f,.23f,-.3f);
        var matrix=new float3x3(baseRotation);
        var affine=new AffineTransform(centroid[0],baseRotation,new float3(.5f,.75f,1));
        float3x4 frame=affine;
        var columns=new float3x4(matrix.c0,matrix.c1,matrix.c2,centroid[0]);
        var rotations=new float2x3(columns.c0.xy,columns.c1.xy,columns.c2.xy);
        for(int i=0;i<3;i++){
            Read(matrix[i]);Read(frame[i]);Read(rotations[i]);
        }
        var stream=new Random(121u);
        for(int i=0;i<Size;i++){
            stream.InitState((uint)(i+14));
            var q=stream.NextFloat3Direction();
            Read(q);Read((float3)stream.NextDouble3Direction());
            Read(stream.NextFloat2());Read(stream.NextInt(1,1024));Read(stream.NextUInt(300u));
            float3 local=math.mul(matrix,q);
            local.xz=local.xz*math.sign(stream.NextBool()?1f:-1f);
            local.xyz=local.yzx;
            Read(local.xzy);Read(local.yxz);Read(local.zxy);Read(local.zyx);
            float4 v=new float4(local,1);
            v[3]=stream.NextFloat();Read((-v).yzxw);Read(v.wwww);
            Read(math.log(1+v.w));Read(math.pow(v.w,2.2f));
            Read(math.modf(local.z*4,out float whole));Read(whole);
            var pos=current[i].position;
            var prev=pos;
            pos[1]=pos[1]+.25f;
            Read(pos[1]);Read(math.dot(-prev,local));
            Check(!pos.Equals(prev)&&!math.all(pos==prev));
            Check(prev.GetHashCode()==current[i].position.GetHashCode());
            Read((uint)prev.GetHashCode()&255u);
        }
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            if(phase==0)Spawn();
            else if(phase<=24)Advance(phase);
            else if(phase==25)Radar();
            else Frames();
            phaseChecks[phase]=checks;phaseValues[phase]=count;
            if(++phase==27){Dispose();complete=true;}
        }catch(Exception ex){failure=ex.ToString();Debug.LogError(failure);Dispose();}
    }
}
