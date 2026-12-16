using System;
using UnityEngine;

public sealed class PrecisionTrial : MonoBehaviour
{
    public bool complete;
    public string failure;
    public int checks,count;
    public float[] samples=new float[4096];

    void Measure(float value)
    {
        if(float.IsNaN(value)||float.IsInfinity(value))throw new Exception("Nonfinite result at "+count);
        samples[count++]=value;
    }

    void Start()
    {
        try{
            var rng=new System.Random(428244);
            for(int i=0;i<64;i++){
                float a=(float)rng.NextDouble()*4-2,b=(float)rng.NextDouble()*4-2;
                float p=(float)rng.NextDouble()*40-20,q=(float)rng.NextDouble()*40-20;
                float start=(float)rng.NextDouble()*2-1;
                float end=start+.03f+2*(float)rng.NextDouble();
                if(i<8){start=0;end=1;}
                else if(i<20){a=0;p=0;q=0;}
                var curve=new AnimationCurve(new Keyframe(start,a,p,p),new Keyframe(end,b,q,q));
                for(int j=0;j<12;j++){
                    float x=start+(end-start)*(float)rng.NextDouble();
                    float y=curve.Evaluate(x),next=curve.Evaluate(x+.0001f);
                    Measure(y);
                    Measure((next-y)*10000);
                    checks++;
                }
                // Force rounding at struct field stores between arithmetic
                // on the IL stack and another operation in managed code.
                var point=new Vector3(a*2587+b,p*.49f+start,q-.0021f);
                var other=new Vector3(b*2587+a,q*.49f+end,p-.0021f);
                var delta=other-point;
                Measure(delta.x);Measure(delta.y);Measure(delta.z);
                var m=Matrix4x4.TRS(other,Quaternion.Euler(0,0,p*4),new Vector3(a,b,end));
                var r=m.MultiplyPoint3x4(point)+other;
                Measure(r.x);Measure(r.y);Measure(r.z);
                var v=m.MultiplyVector(other);
                Measure(v.x);Measure(v.y);Measure(v.z);
                var rotation=Quaternion.Euler(p*2,q*3,a*90);
                Measure(rotation.x);Measure(rotation.y);Measure(rotation.z);Measure(rotation.w);
                var axes=Matrix4x4.TRS(other,rotation,new Vector3(end,p,b));
                Measure(axes.m00);Measure(axes.m01);Measure(axes.m02);
                Measure(axes.m10);Measure(axes.m11);Measure(axes.m12);
                Measure(axes.m20);Measure(axes.m21);Measure(axes.m22);
                checks++;
            }
            complete=true;
        }catch(Exception e){failure=e.Message;}
    }
}
