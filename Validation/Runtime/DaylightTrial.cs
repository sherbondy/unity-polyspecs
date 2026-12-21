using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.SceneManagement;

// Swap a room's lighting, move a character through a probe field, and
// stream in a second field before returning to the original lightmaps.
public sealed class DaylightTrial : HallTrial
{
    public Renderer wall,actor;
    public Transform anchor;
    public Texture2D day,night,direction,mask;
    int ready,changed,needed,age;
    LightProbes first,second;
    Vector3[] positions;
    Vector3[] route;
    SphericalHarmonicsL2[] basis;
    bool detached;

#if UNITY_EDITOR
    public override void Prepare(string assets,Camera camera){
        Renderer Cube(string label,Vector3 pos,Vector3 size){
            var o=GameObject.CreatePrimitive(PrimitiveType.Cube);o.name=label;
            DestroyImmediate(o.GetComponent<Collider>());
            o.transform.position=pos;o.transform.localScale=size;
            return o.GetComponent<Renderer>();
        }
        Texture2D Image(string label,Color32 color){
            var tex=new Texture2D(8,8,TextureFormat.RGBA32,false,true){name=label};
            var pixels=new Color32[64];for(int i=0;i<64;i++)pixels[i]=color;
            tex.SetPixels32(pixels);tex.Apply();
            UnityEditor.AssetDatabase.CreateAsset(tex,assets+"/"+label+".asset");
            return tex;
        }
        day=Image("Sun",new Color32(222,221,214,255));
        night=Image("Moon",new Color32(45,72,149,255));
        direction=Image("Direction",new Color32(127,163,204,128));
        mask=Image("Shade",new Color32(255,153,0,255));
        wall=Cube("Wall",new Vector3(1,1,3),new Vector3(7,4,.4f));
        actor=Cube("Pilot",Vector3.zero,Vector3.one*.45f);
        anchor=new GameObject("Sample Origin").transform;actor.probeAnchor=anchor;
        camera.transform.position=new Vector3(1,1,-7);camera.orthographicSize=4;
        RenderSettings.ambientMode=AmbientMode.Custom;
        var ambient=new SphericalHarmonicsL2();
        ambient[0,0]=.12f;ambient[1,0]=.24f;ambient[2,0]=.39f;
        RenderSettings.ambientProbe=ambient;
    }
#endif
    void Changed()=>changed++;
    void Need()=>needed++;
    void Ready()=>ready++;
    void Counts(){
        Add(ready);Add(changed);Add(needed);
        Add(LightProbes.GetReferenceCount(first));Add(LightProbes.IsActive(first));
        Add(first.count);Add(first.countSelf);Add(first.cellCount);Add(first.cellCountSelf);
        Add(first.positions.Length);Add(first.GetPositionsSelf().Length);
        Add(first.bakedProbes.Length);Add(first.GetSHCoefficientsSelf().Length);
        Mark();
    }
    void Swap(){
        var old=LightmapSettings.lightmaps;
        Check(old.Length==0);
        Check(actor.probeAnchor==anchor);
        actor.probeAnchor=actor.transform;Check(actor.probeAnchor==actor.transform);
        actor.probeAnchor=anchor;
        actor.lightProbeUsage=LightProbeUsage.BlendProbes;
        Check(actor.lightProbeUsage==LightProbeUsage.BlendProbes);
        var m0=new LightmapData{lightmapColor=day,lightmapDir=direction,shadowMask=mask};
        var m1=new LightmapData{lightmapColor=night,lightmapDir=direction,shadowMask=mask};
        LightmapSettings.lightmapsMode=LightmapsMode.CombinedDirectional;
        var maps=new[]{m0,m1};
        LightmapSettings.lightmaps=maps;
        wall.lightmapIndex=1;wall.lightmapScaleOffset=new Vector4(.4f,.5f,.25f,.2f);
        Add(wall.lightmapIndex);Add(wall.lightmapScaleOffset);
        Check(LightmapSettings.lightmapsMode==LightmapsMode.CombinedDirectional);
        m1.lightmapColor=null;maps[0]=null;
        var read=LightmapSettings.lightmaps;
        Check(read.Length==2&&read!=maps&&read[1]!=m1);
        Check(read[0].lightmapColor==day&&read[1].lightmapColor==night);
        Check(read[0].lightmapDir==direction&&read[1].shadowMask==mask);
        read[0].lightmapColor=night;read[1].lightmapColor=day;
        LightmapSettings.lightmaps=read;
        Check(LightmapSettings.lightmaps[wall.lightmapIndex].lightmapColor==day);
        LightmapSettings.lightmapsMode=LightmapsMode.NonDirectional;
        Add((int)LightmapSettings.lightmapsMode);
        Mark();
    }
    LightProbes Make(Vector3 offset){
        var instance=new LightProbes(4);
        var moved=new Vector3[4];
        for(int i=0;i<4;i++)moved[i]=positions[i]+offset;
        Check(instance.SetPositionsSelf(moved,true));
        Check(instance.SetSHCoefficientsSelf(basis));
        Check(instance.countSelf==4);
        var current=instance.GetPositionsSelf();current[0]=Vector3.one*72;
        Check(instance.GetPositionsSelf()[0]==moved[0]);
        var copy=instance.GetSHCoefficientsSelf();copy[1][0,1]=.25f;
        Check(instance.GetSHCoefficientsSelf()[1][0,1]==basis[1][0,1]);
        return instance;
    }
    void Init(){
        var scene=SceneManager.GetActiveScene();
        Check(LightProbes.GetSharedLightProbesForScene(scene)==null);
        Check(LightProbes.GetInstantiatedLightProbesForScene(scene)==null);
        Check(LightmapSettings.lightProbes==null);
        LightProbes.lightProbesUpdated+=Changed;
        LightProbes.needsRetetrahedralization+=Need;
        LightProbes.tetrahedralizationCompleted+=Ready;
        positions=new[]{Vector3.zero,Vector3.right*2,Vector3.up*2,Vector3.forward*2};
        basis=new SphericalHarmonicsL2[4];
        for(int i=0;i<4;i++){
            var point=positions[i];
            basis[i][0,i]=1;
            basis[i][1,0]=.15f+.2f*i;
            basis[i][2,0]=.31f;
            for(int j=1;j<9;j++)basis[i][2,j]=.01f*j*point.z;
        }
        first=Make(Vector3.zero);Counts();
        LightmapSettings.lightProbes=first;
        LightProbes.Tetrahedralize();
        Check(LightmapSettings.lightProbes==first&&LightProbes.IsActive(first));
        Check(first.cellCount==5);Counts();
        route=new[]{Vector3.zero,Vector3.right*2,Vector3.up*2,Vector3.forward*2,
            Vector3.one*.25f,Vector3.one,new Vector3(1,0,1),new Vector3(1,1.5f,1),
            new Vector3(1.5f,1.3f,1),new Vector3(2,1,0),new Vector3(1.99f,.4f,0),
            new Vector3(1.45f,.8f,.1f),Vector3.one*1.9f};
        var light=new SphericalHarmonicsL2[route.Length];
        var occ=new Vector4[route.Length];
        LightProbes.CalculateInterpolatedLightAndOcclusionProbes(route,light,occ);
        var list=new List<SphericalHarmonicsL2>();
        var visibility=new List<Vector4>();
        LightProbes.CalculateInterpolatedLightAndOcclusionProbes(new List<Vector3>(route),list,visibility);
        Check(list.Count==route.Length&&visibility.Count==route.Length);
        for(int i=0;i<route.Length;i++){
            LightProbes.GetInterpolatedProbe(route[i],null,out var sample);
            Add(occ[i]);
            Check(occ[i]==visibility[i]);
            for(int channel=0;channel<3;channel++)for(int term=0;term<9;term++){
                Add(sample[channel,term]);
                Check(Math.Abs(sample[channel,term]-light[i][channel,term])<.00001f);
                Check(Math.Abs(sample[channel,term]-list[i][channel,term])<.00001f);
            }
        }
        Mark();
    }
    void Move(int i){
        var p=route[i];anchor.position=p;actor.transform.position=p;
        LightProbes.GetInterpolatedProbe(p,actor,out var sample);
        Add(sample[0,0]);Add(sample[0,1]);Add(sample[0,2]);Add(sample[0,3]);
    }
    void Join(){
        second=Make(5*Vector3.one);
        LightProbes.Append(second);LightProbes.Append(second);Counts();
        Check(LightProbes.GetReferenceCount(second)==2);
        LightProbes.Remove(second);
        Check(LightProbes.GetReferenceCount(second)==1);
        LightProbes.Tetrahedralize();Counts();
        Check(first.count==8&&first.countSelf==4&&second.count==4);
        LightProbes.GetInterpolatedProbe(Vector3.one*5+Vector3.up*2,null,out var sample);
        Add(sample[0,2]);Check(Mathf.Abs(sample[0,2]-1)<.00001f);
        LightProbes.Remove(second);Counts();
        Check(!LightProbes.IsActive(second));
        LightProbes.TetrahedralizeAsync();
    }
    void ResetRoom(){
        Counts();
        Check(first.count==4);
        var sh=first.bakedProbes;sh[0][2,0]=.85f;first.bakedProbes=sh;
        LightProbes.GetInterpolatedProbe(Vector3.zero,null,out var result);
        Add(result[2,0]);Check(Mathf.Abs(result[2,0]-.85f)<.00001f);
        Counts();
        LightProbes.lightProbesUpdated-=Changed;
        LightProbes.needsRetetrahedralization-=Need;
        LightProbes.tetrahedralizationCompleted-=Ready;
        LightmapSettings.lightProbes=null;
        Check(!LightProbes.IsActive(first));
        wall.lightmapIndex=-1;
        LightmapSettings.lightmaps=new LightmapData[0];Check(LightmapSettings.lightmaps.Length==0);
        Destroy(first);Destroy(second);detached=true;
        Add(wall.lightmapIndex);Finish();
    }
    void Update(){
        if(detached||failure!=null)return;
        try{
            ++age;
            if(age==1){Swap();Init();}
            else if(age<=route.Length+1)Move(age-2);
            else if(age==route.Length+2)Join();
            else if(ready>=3)ResetRoom();
            else if(age>208)throw new InvalidOperationException("Probe update never completed.");
        }catch(Exception ex){Fail(ex);}
    }
}
