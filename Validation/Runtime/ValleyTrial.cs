using System;
using UnityEngine;
using Unity.Collections;
using Unity.Mathematics;
using Box=Unity.Mathematics.Geometry.MinMaxAABB;
using Boundary=Unity.Mathematics.Geometry.Plane;
using Space=Unity.Mathematics.Geometry.Math;
using Part=Unity.Mathematics.math.ShuffleComponent;

// Sample periodic terrain, move its bounds, and pass packed attributes
// through persistent buffers. The same code runs in the reference player.
public sealed class ValleyTrial : MonoBehaviour
{
    public int count,phase,checks;
    public float[] samples=new float[4096];
    public int[] phaseChecks=new int[48],phaseValues=new int[48];
    public bool complete;
    [NonSerialized] public string failure;

    void Read(float v){
        if(!math.isfinite(v))throw new InvalidOperationException("Nonfinite sample at "+count);
        samples[count++]=v;
    }
    void Read(float2 v){Read(v.x);Read(v.y);}
    void Read(float3 v){Read(v.x);Read(v.y);Read(v.z);}
    void Read(float4 v){Read(v.x);Read(v.y);Read(v.z);Read(v.w);}
    void Check(bool valid){
        if(!valid)throw new InvalidOperationException("Valley check "+checks+" phase "+phase);
        checks++;
    }
    void Field(int k){
        var p=new float2(k*.03125f-.1875f,k*.075f+.59f);
        float2 period=new float2(8,16);
        var q=new float3(p,.34375f);
        var r=new float4(q,-.125f+.05f*k);
        var t=new float3(period,4);
        Read(noise.cnoise(p));Read(noise.cnoise(q));Read(noise.cnoise(r));
        Read(noise.pnoise(p,period));Read(noise.pnoise(q,t));Read(noise.pnoise(r,new float4(t,8)));
        Read(noise.snoise(p));Read(noise.snoise(q));Read(noise.snoise(r));
        float value=noise.snoise(q,out float3 gradient);
        Check(math.abs(value-noise.snoise(q))<1e-5f);
        Read(value);Read(gradient);
        var d=noise.cellular(p);var volume=noise.cellular(q);
        Check(d.x<=d.y&&volume.x<=volume.y);Read(d);Read(volume);
        Read(noise.cellular2x2(p));Read(noise.cellular2x2x2(q));
        Read(noise.psrdnoise(p,period));Read(noise.psrdnoise(p,period,.19f));
        Read(noise.psrnoise(p,period));Read(noise.psrnoise(p,period,.19f));
        Read(noise.srdnoise(p));Read(noise.srdnoise(p,.19f));
        Read(noise.srnoise(p));Read(noise.srnoise(p,.19f));
    }
    void Bounds(int k){
        float3 origin=new float3(1,.25f,k*.1f);
        var box=Box.CreateFromCenterAndExtents(origin,new float3(2,3,4));
        Check(box.IsValid&&box.Contains(origin));
        var other=Box.CreateFromCenterAndHalfExtents(origin,new float3(.6f,.8f,.7f));
        Check(box.Contains(other)&&box.Overlaps(other)&&!other.Contains(box));
        other.Expand(.2f);
        other.Encapsulate(origin+new float3(2,-1,0));
        box.Encapsulate(other);
        Read(box.Center);Read(box.SurfaceArea);Read(box.HalfExtents);
        var spin=quaternion.EulerXYZ(.13f*k,-.35f,.17f);
        var world=Space.Transform(new RigidTransform(spin,origin),box);
        var scaled=Space.Transform(float4x4.TRS(origin,spin,new float3(1,.5f,1.25f)),box);
        var local=Space.Transform(new float3x3(spin),box);
        Read(world.Center);Read(scaled.Center);Read(local.Center);Read(local.Extents);
        Read(scaled.HalfExtents);Read(world.HalfExtents);
        var n=math.normalize(new float3(1,k+1,.3f));
        var plane=Boundary.CreateFromUnitNormalAndPointInPlane(n,origin);
        var point=world.Center;
        var projected=plane.Projection(point);
        Check(math.abs(plane.SignedDistanceToPoint(projected))<1e-5f);
        Check(math.abs(plane.SignedDistanceToPoint(point)+plane.Flipped.SignedDistanceToPoint(point))<1e-5f);
        Read(projected);Read(plane.SignedDistanceToPoint(point));Read((float4)plane);Read(plane.Flipped.Normal);
        math.orthonormal_basis(n,out float3 a,out float3 b);
        Read(a);Read(b);Check(math.abs(math.dot(a,b))<1e-5f);
        float3 mixed=math.shuffle(a,b,Part.RightZ,Part.LeftY,Part.RightX);
        Read(mixed);
        float4 lead=new float4(a,1),tail=new float4(b,2);
        Read(math.shuffle(lead,tail,Part.RightZ,Part.LeftX,Part.RightW,Part.LeftY));
        var exp=math.unitexp(math.unitlog(spin));
        Read(exp.value);
    }
    void Packed(){
        var points=new NativeArray<half4>(16,Allocator.Temp);
        try{Fill(points);}finally{points.Dispose();}
    }
    void Fill(NativeArray<half4> points){
        for(int i=0;i<points.Length;i++){
            float4 coord=new float4(.01f*i-2,5.75f,-.123f*i,1e-5f);
            uint4 bits=math.f32tof16(coord);
            Read(bits.x);Read(bits.y);Read(bits.z);Read(bits.w);
            half4 p=math.half4(coord);
            points[i]=p;
            Check(p.z.value==bits.z&&p.x.value==bits.x);
            float4 round=math.f16tof32(bits);
            Check(math.all((float4)p==round));
            Read(round);Read((float4)p.yxwz);
        }
        for(int i=0;i<points.Length;i++){
            var a=points[i];
            var b=a;
            b.yx=a.zw;
            Check(math.all(b.yx==a.zw));
            Read((float4)b);
            half3 southern=math.half3(a.zy,(half)(i*.5f));
            half2 low=(half2)new float2(i*.75f,-.22f);
            southern.xy=low.yx;
            Read((float3)southern);Read((float2)low);
            Read((uint)a.GetHashCode()&65535u);
            Read(a[i%4].value);
        }
        Read(half.MaxValue);Read(half.MinValue);Read((float)half.MaxValueAsHalf);
    }
    // Exercise register intermediates, a stored Single, and double promotion.
    void Precision(float one,float large){
        Read(large+one-large);
        float sum=large+one;Read(sum-large);
        Read((float)((double)large+one-large));
        Read((large-one)*(.5f+one)-large);
        Read(large*(1f+one/large)-large);
        float3 a=math.normalize(new float3(1,2,3));
        Read(math.dot(a,a));Read(a);Read(math.mul(quaternion.LookRotation(a,math.up()),a));
    }
    // Compact selected terrain samples into tightly packed buffers and
    // verify byte offsets, unaligned reads and seed handling in the same pass.
    unsafe void Compact(){
        const int capacity=12;
        int* s=stackalloc int[capacity];
        uint* u=stackalloc uint[capacity];
        float* f=stackalloc float[capacity];
        for(int m=0;m<16;++m){
            for(int i=0;i<capacity;i++){s[i]=-1;u[i]=255;f[i]=.25f;}
            var mask=(new int4(1,2,4,8)&m)!=0;
            var ids=new int4(m,-17*m,m+103,221-m);
            uint4 flags=(uint4)ids*19u;
            var samples=new float4(ids)*.0625f;
            var start=(m%4)+1;
            int end=math.compress(s,start,ids,mask);
            Check(end==start+math.countbits(m));
            Check(math.compress(u,start,flags,mask)==end);
            Check(math.compress(f,start,samples,mask)==end);
            int cursor=start;
            for(int i=0;i<4;++i)if(mask[i]){
                Check(s[cursor]==ids[i]&&u[cursor]==flags[i]&&samples[i]==f[cursor]);
                Read(s[cursor]);Read(u[cursor]&65535u);Read(f[cursor]);cursor++;
            }
            // Implementations may write scratch lanes beyond the returned index.
            Check(s[start-1]==-1&&f[start-1]==.25f&&u[start-1]==255u);
            Check(s[start+4]==-1&&f[start+4]==.25f&&u[start+4]==255u);
            uint sum=math.hash((byte*)u+(m%4),end*4-(m%4),0x72340000u+(uint)m);
            Read(sum&65535u);Read(sum>>16);
        }
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            if(phase==0)Precision(1f,16777216f);
            if(phase<12)Field(phase);
            else if(phase<16)Bounds(phase-12);
            else if(phase==16)Packed();
            else Compact();
            phaseChecks[phase]=checks;phaseValues[phase]=count;
            complete=++phase==18;
        }catch(Exception ex){failure=ex.ToString();Debug.LogError(failure);}
    }
}
