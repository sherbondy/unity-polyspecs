using System;
using System.Linq;
using DG.Tweening;
using Unity.Collections;
using UnityEngine;

// Ordinary Unity object state, animation curves, ordered queries and baked
// strips. All tweens call the package's own public shortcuts.
public sealed class RibbonsTrial : PackageTrial
{
    public TrailRenderer trail;
    public Light lamp;
    public Camera eye;
    readonly Vector3[] points=new Vector3[64];
    Mesh baked;
    TrailRenderer moving;
    Sequence sequence;
    int frame,events;
    void Profiles()
    {
        var c=new AnimationCurve(new Keyframe(0,0),new Keyframe(1,2),new Keyframe(3,3));
        var copy=new AnimationCurve();
        copy.CopyFrom(c);
        Check(c.Equals(copy)&&c.GetHashCode()==copy.GetHashCode(),"curve copy");
        copy.postWrapMode=WrapMode.PingPong;
        Check(!c.Equals(copy),"wrap comparison");
        copy.CopyFrom(c);
        copy.SmoothTangents(1,-.5f);
        Check(!copy.Equals(c)&&Mathf.Abs(copy[1].inTangent-.875f)<.0001f,"smoothing");
        Check(copy.GetHashCode()==unchecked((int)0xba1b8589),"curve hash");
        var keys=new Keyframe[5];
        copy.GetKeys(keys.AsSpan(1,3));
        Check(keys[2].value==2&&keys[0].time==0,"curve destination");
        copy.ClearKeys();
        Check(copy.length==0,"clear");
        copy.SetKeys(new ReadOnlySpan<Keyframe>(keys,1,3));
        Check(copy.length==3&&copy[1].outTangent==keys[2].outTangent,"span insertion");
        copy.RemoveKey(1);copy.AddKey(1,2);
        Check(Mathf.Abs(copy[1].inTangent-1.25f)<.0001f,"neighbor tangent");
        for(int i=0;i<24;i++){Record(c.Evaluate(i*.125f));Record(copy.Evaluate(i*.125f));}
        var g=new Gradient();
        g.SetKeys(new[]{new GradientColorKey(Color.red,0),new GradientColorKey(Color.blue,1)},
            new[]{new GradientAlphaKey(.9f,0),new GradientAlphaKey(.4f,1)});
        var rgb=new GradientColorKey[3];var alpha=new GradientAlphaKey[3];
        g.GetColorKeys(rgb.AsSpan(1));g.GetAlphaKeys(alpha.AsSpan(1));
        var g2=new Gradient();
        g2.SetColorKeys(new ReadOnlySpan<GradientColorKey>(rgb,1,2));
        g2.SetAlphaKeys(new ReadOnlySpan<GradientAlphaKey>(alpha,1,2));
        Check(g.Equals(g2)&&g.colorKeyCount==2&&g2.alphaKeyCount==2,"gradient copies");
        g2.mode=GradientMode.Fixed;Check(!g.Equals(g2),"gradient mode");
        var values=new[]{12,25,12,41,11,15,27};
        var first=values.OrderBy(k=>k%2);
        var ordered=first.ThenByDescending(k=>k%10).ThenBy(k=>k);
        Check(ordered.SequenceEqual(new[]{12,12,27,15,25,11,41}),"ordered keys");
        values[3]=10;
        Check(ordered.ElementAt(2)==10&&first.Last()==27,"deferred ordering");
        var root=new GameObject().transform;
        Check(root.name=="New Game Object","default name");
        root.SetParent(transform,false);root.hasChanged=false;
        transform.hasChanged=false;
        transform.localPosition+=Vector3.right*.01f;
        Check(transform.hasChanged&&root.hasChanged,"descendant flag");
        root.hasChanged=false;transform.hasChanged=false;
        root.localScale=new Vector3(1,2,1);
        Check(!transform.hasChanged&&root.hasChanged,"independent flags");
        Destroy(root.gameObject);
    }

    void Buffers()
    {
        var go=new GameObject("Manual");
        go.transform.SetParent(transform,false);
        var t=go.AddComponent<TrailRenderer>();
        t.sharedMaterial=trail.sharedMaterial;
        Check(t.positionCount==0&&t.time==5&&t.emitting&&!t.autodestruct,"trail defaults");
        t.emitting=true;
        t.Clear();
        var data=new NativeArray<Vector3>(7,Allocator.Temp);
        try{
            for(int i=1;i<=4;i++)data[i]=new Vector3(i*.05f,.05f,0);
            t.AddPositions(new NativeSlice<Vector3>(data,1,4));
            Check(t.positionCount==4&&t.GetPosition(2)==data[3],"insert slice");
            t.SetPosition(0,Vector3.up);
            Check(t.GetPositions(data)==4&&data[0]==Vector3.up,"write array");
            t.SetPositions(new NativeSlice<Vector3>(data,1,2));
            Check(t.GetPosition(0)==data[1]&&t.positionCount==4,"partial overwrite");
            t.emitting=false;
            t.AddPosition(Vector3.one);
            Check(t.positionCount==5&&t.GetVisiblePositions(new NativeSlice<Vector3>(data,1,6))==4,"hidden sample");
            t.Clear();
            Check(t.GetPositions(points)==0,"trail clear");
        }finally{data.Dispose();}
        Destroy(go);
        var line=new GameObject("Path").AddComponent<LineRenderer>();
        line.sharedMaterial=trail.sharedMaterial;
        line.useWorldSpace=true;line.positionCount=3;line.startWidth=.012f;line.endWidth=.008f;
        line.SetPositions(new[]{Vector3.left*.18f,Vector3.zero,Vector3.right*.18f});
        line.generateLightingData=true;
        line.BakeMesh(baked,eye,false);
        Check(baked.vertexCount==6&&baked.normals.Length==6&&baked.tangents.Length==6,"baked lighting");
        foreach(var p in baked.vertices)Position(p);
        foreach(int i in baked.triangles)Record(i);
        Destroy(line.gameObject);
    }

    void Start()
    {
        try{
            baked=new Mesh();
            Profiles();
            Buffers();
            var go=new GameObject("Moving");
            moving=go.AddComponent<TrailRenderer>();
            moving.sharedMaterial=trail.sharedMaterial;
            moving.time=.062f;moving.minVertexDistance=.015f;
            moving.startWidth=.03f;moving.endWidth=.006f;
            moving.startColor=Color.red;moving.endColor=Color.blue;
            moving.transform.position=new Vector3(-.12f,.1f,0);
            moving.Clear();
            DOTween.Init(false,true,LogBehaviour.ErrorsOnly);
            sequence=DOTween.Sequence().SetUpdate(UpdateType.Manual).SetLoops(2,LoopType.Yoyo);
            sequence.Append(trail.DOResize(.022f,.009f,.4f).SetEase(Ease.InOutQuad));
            sequence.Join(trail.DOTime(.4f,.4f).SetEase(Ease.Linear));
            sequence.Join(lamp.DOShadowStrength(.35f,.4f).SetEase(Ease.OutSine));
            sequence.Join(lamp.DOIntensity(1.6f,.4f).SetEase(Ease.InOutSine));
            sequence.Join(lamp.DOColor(new Color(.6f,.7f,.8f),.4f).SetEase(Ease.Linear));
            sequence.OnStepComplete(()=>events++).OnComplete(()=>events+=10);
        }catch(Exception ex){failure=ex.Message;complete=true;}
    }

    void Update()
    {
        if(complete)return;
        try{
            DOTween.ManualUpdate(.02f,.02f);
            Record(trail.startWidth);Record(trail.endWidth);Record(trail.time);
            Record(lamp.shadowStrength);Record(lamp.intensity);Record(lamp.color.r);Record(lamp.color.g);Record(lamp.color.b);
            trail.transform.localPosition=new Vector3((frame-21)*.009f,-.08f+.026f*Mathf.Sin(.28f*frame),0);
            if(frame<18){
                moving.emitting=frame<7||frame>=11;
                moving.transform.position=new Vector3((frame-6)*.02f,.1f,0);
                var n=moving.GetPositions(points);
                Record(moving.positionCount);Record(n);
                for(int j=0;j<8;j++)Record(j<n?points[j].x:0);
                Record(moving.GetVisiblePositions(points));
                moving.BakeMesh(baked,eye,false);
                var verts=baked.vertices;
                Record(verts.Length);
                for(int j=0;j<16;j++)Position(j<verts.Length?verts[j]:Vector3.zero);
            }
            if(++frame!=42)return;
            Check(events==12,"tween completion");
            Check(Mathf.Abs(trail.startWidth-.01f)<.0001f,"rewind width");
            Check(Mathf.Abs(lamp.shadowStrength-.8f)<.0001f,"rewind shadows");
            Check(trail.positionCount>2,"emission");
            Record(events);Finish();
        }catch(Exception ex){failure=ex.Message;complete=true;}
    }
    void OnDestroy(){if(baked)Destroy(baked);if(moving)Destroy(moving.gameObject);}
}
