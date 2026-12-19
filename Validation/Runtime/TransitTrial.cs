using System;
using System.Collections;
using System.IO;
using UnityEngine;
using PolySpecs.Measurements.Depot;

public sealed class TransitTrial : MonoBehaviour
{
    public int checks,count;
    public float[] samples=new float[256];
    public bool complete;
    public string failure;
    void Need(bool ok,string message){if(!ok)throw new Exception(message);checks++;}
    void Take(float v){samples[count++]=v;}
    void CheckMap(DepotMap map){
        Need(map&&map.name.StartsWith("DepotMap"),"map");
        var a=map.owner;
        Need(a is Adult&&a.partner is Child,"rider types");
        var b=a.partner;
        Need(a.partner.partner==a&&map.passengers[3]==a&&map.passengers[1]==null,"cyclic path");
        Need(map.reserved[0]==null&&map.reserved[1]==b&&map.passengers[2]==b,"shared riders");
        Need(a.Fare(4)==27&&b.Fare(4)==8,"virtual dispatch");
        Take(map.passengers.Count);Take(map.reserved.Length);
        for(int i=0;i<6;i++){Take(a.Fare(i));Take(b.Fare(i));}
        Need(map.lines[2]=="ß"&&map.lines[3]=="東"&&map.symbol=='Ω',"names");
        Take(map.symbol);
        for(int i=0;i<map.indicators.Length;i++)Take(map.indicators[i]);
        Take(map.cell.x);Take(map.cell.y);Take(map.cell.z);
        Take(map.signal.r);Take(map.signal.g);Take(map.signal.b);Take(map.signal.a);
        Take(map.zone.position.x);Take(map.zone.size.y);Take(map.zone.max.z);
        Take(map.label.xMin);Take(map.label.yMin);Take(map.label.xMax);Take(map.label.yMax);
        Take(map.image.x);Take(map.image.y);Take(map.image.width);Take(map.image.height);
        var pt=map.conversion.MultiplyPoint3x4(new Vector3(1,2,3));
        Take(pt.x);Take(pt.y);Take(pt.z);
        Take((int)map.travel.preWrapMode);Take((int)map.travel.postWrapMode);Take(map.travel.length);
        for(int i=-1;i<=6;i++)Take(map.travel.Evaluate(i));
        Take(map.tint.colorKeys.Length);Take(map.tint.alphaKeys.Length);
        for(int i=0;i<=4;i++){
            var color=map.tint.Evaluate(i*.25f);
            Take(color.r);Take(color.g);Take(color.b);Take(color.a);
        }
    }
    IEnumerator Run(){
        var archive=AssetBundle.LoadFromFile(Path.Combine(Application.streamingAssetsPath,"Transit","transit"));
        Need(archive,"load");
        var route=archive.LoadAsset<DepotMap>("route");
        CheckMap(route);
        var copy=Instantiate(route);
        Need(copy!=route&&copy.owner!=route.owner&&copy.owner.partner!=route.owner.partner,"separate identities");
        CheckMap(copy);
        copy.owner.ticket=40;
        copy.passengers[2].ticket=18;
        copy.indicators[0]=100;
        Need(route.owner.ticket==21&&route.owner.partner.ticket==12&&route.indicators[0]==0,"isolation");
        archive.Unload(true);
        Need(!route&&copy&&copy.owner.partner.partner==copy.owner,"lifetime");
        Destroy(copy);
        yield return null;
        Need(!copy,"destroy");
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
