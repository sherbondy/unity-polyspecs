using System;
using System.IO;
using System.Collections;
using System.Linq;
using UnityEngine;
using PolySpecs.Measurements.Depot;
using Object=UnityEngine.Object;

// Shared objects, user scripts and prefab references across three archives.
// This is the same coroutine in the Editor, player and signed Lens.
public sealed class DepotTrial : MonoBehaviour
{
    public int checks,count;
    public float[] samples=new float[512];
    public bool complete;
    public string failure;
    void Need(bool ok,string context){if(!ok)throw new Exception(context);checks++;}
    void Take(float value){samples[count++]=value;}
    void Point(Vector3 p){Take(p.x);Take(p.y);Take(p.z);}
    void Tint(Color color){Take(color.r);Take(color.g);Take(color.b);Take(color.a);}
    void Visit(DepotRoute r){
        Need(r&&r.next&&r.next.next==r&&r.next!=r,"route graph");
        Need(r.terminal==r.next.terminal&&r.terminal&&r.terminal.model,"shared transfer");
        Need(r.parsed==r.stops.Count&&r.display==r.Destination+" / "+r.stops.Count,"deserialization");
        Take(r.name.Length);Take(r.Destination.Length);Take(r.parsed);Take((int)r.service);
        for(int i=0;i<r.fares.Length;i++)Take(r.fares[i]);
        for(int i=0;i<r.stops.Count;i++){
            var stop=r.stops[i];
            Take(stop.station.Length);Take(stop.cell.x);Take(stop.cell.y);Take(stop.seconds);Tint(stop.tint);
        }
    }
    IEnumerator Run(){
        var dir=Path.Combine(Application.streamingAssetsPath,"Depot");
        var header=AssetBundle.LoadFromFile(Path.Combine(dir,"manifest"));
        var map=header.LoadAsset<AssetBundleManifest>("AssetBundleManifest");
        Need(map&&map.GetAllAssetBundles().Length==3,"bundle index");
        var direct=map.GetDirectDependencies("routes");
        var all=map.GetAllDependencies("routes");
        Need(direct.Length==1&&direct[0]=="station"&&all.Length==2&&all.Contains("art")&&all.Contains("station"),"dependency set");
        Take(all[0].Length);Take(all[1].Length);
        header.Unload(true);
        var art=AssetBundle.LoadFromFile(Path.Combine(dir,"art"));
        var station=AssetBundle.LoadFromMemory(File.ReadAllBytes(Path.Combine(dir,"station")));
        var open=AssetBundle.LoadFromFileAsync(Path.Combine(dir,"routes"));
        yield return open;
        var routes=open.assetBundle;
        Need(art&&station&&routes,"archives");
        Need(!routes.LoadAsset<DepotStation>("Outward")&&!station.LoadAsset<DepotRoute>("Terminal"),"type filtering");
        var go=routes.LoadAssetAsync<DepotRoute>("Outward");
        yield return go;
        var a=(DepotRoute)go.asset;
        Visit(a);Visit(a.next);
        var b=(DepotRoute)routes.LoadAsset("Return",typeof(DepotRoute));
        Need(a.next==b&&b==routes.LoadAsset<ScriptableObject>("return")&&a==routes.LoadAsset("outward"),"aliases");
        Need(a.lineId==9007199254740993L&&b.lineId==-9007199254740995L,"64-bit identifiers");
        Need(a.Destination=="Quai Île"&&b.Destination=="中央"&&a.service==Service.Express&&b.service==Service.Night,"values");
        var list=routes.LoadAllAssets<DepotRoute>();
        Need(list.Length==2&&list.Contains(a)&&list.Contains(b)&&routes.LoadAllAssets<DepotStation>().Length==0,"typed list");
        var end=station.LoadAsset<DepotStation>("terminal");
        Need(end&&end==a.terminal&&end.accessible&&end.platforms[1]=="Bay B","shared asset");
        Point(end.offset);Point(end.rotation*Vector3.forward);
        Point(end.zone.center);Point(end.zone.size);Take(end.platforms.Length);Take(end.fareScale);
        var original=station.LoadAsset<GameObject>("station");
        Need(original&&original==end.model,"shared prefab");
        Need(original.GetComponent<MeshFilter>().sharedMesh==art.LoadAsset<Mesh>("Platform"),"shared mesh");
        var instance=Instantiate(end.model,end.offset,end.rotation);
        Need(instance!=original&&instance.transform.childCount==1,"clone");
        Point(instance.transform.position);Point(instance.transform.forward);
        Point(instance.GetComponent<BoxCollider>().size);
        var sign=instance.transform.GetChild(0).GetComponent<SpriteRenderer>();
        Need(sign&&sign.sprite&&sign.sprite.name=="Marker"&&sign.flipX,"prefab sign");
        Need(sign.sprite==art.LoadAsset<Sprite>("Signal")&&sign.sprite.texture==art.LoadAsset<Texture2D>("Signal"),"shared subasset");
        Point(sign.transform.position);Tint(sign.color);Take(sign.sortingOrder);Take(sign.sprite.texture.width);
        var copy=Instantiate(a);
        Need(copy!=a&&copy.next==b&&copy.terminal==end&&copy.fares!=a.fares&&copy.stops!=a.stops,"asset clone");
        copy.fares[0]=99;copy.stops.RemoveAt(0);copy.Destination="Copied";
        Need(copy.parsed==2&&copy.display==a.display&&a.fares[0]==4&&a.stops.Count==2&&a.Destination=="Quai Île","clone isolation");
        Take(copy.fares[0]);Take(copy.stops.Count);
        Destroy(copy);Destroy(instance);
        yield return null;
        Need(!copy&&!instance&&a&&original,"destroy clones");
        routes.Unload(false);
        Need(a&&a.next==b&&b.terminal==end,"detached");
        routes=AssetBundle.LoadFromFile(Path.Combine(dir,"routes"));
        var fresh=routes.LoadAsset<DepotRoute>("outward");
        Need(fresh&&fresh!=a&&fresh.next!=b&&fresh.terminal==end,"reload");
        Visit(fresh);
        routes.Unload(true);
        Need(!fresh&&a&&b&&end,"reload lifetime");
        station.Unload(true);
        Need(!end&&!original&&!a.terminal&&a,"dependency lifetime");
        art.Unload(true);
        Need(!AssetBundle.GetAllLoadedAssetBundles().Any(),"closed");
    }
    IEnumerator Start(){
        var steps=Run();
        while(true){
            bool next;
            try{next=steps.MoveNext();}catch(Exception e){failure=e.Message;yield break;}
            if(!next){complete=true;yield break;}
            yield return steps.Current;
        }
    }
}
