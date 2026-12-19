using System;
using System.Collections;
using System.IO;
using UnityEngine;

// This client has no compile-time reference to a class in the bundle.
// The prefab and the asset share scripts retained by Unity's manifest.
public sealed class YardTrial : MonoBehaviour
{
    public int checks,count;
    public float[] samples=new float[128];
    public bool complete;
    public string failure;
    void Need(bool ok,string message){if(!ok)throw new Exception(message);checks++;}
    void Take(float v){samples[count++]=v;}
    void Inspect(GameObject model,float offset,bool open){
        var indicator=model.transform.GetChild(0);
        var door=model.GetComponent<BoxCollider>();
        var sign=indicator.GetComponent<SpriteRenderer>();
        Need(door&&sign&&sign.sprite&&sign.sprite.name=="Marker","markers");
        Need(door.enabled==open&&sign.flipX==open,"gate");
        Need(indicator.localPosition.x==offset,"progress");
        Take(indicator.localPosition.x);Take(indicator.localPosition.y);
        Take(door.enabled?1:0);Take(sign.flipX?1:0);Take(sign.sortingOrder);
        Take(sign.color.r);Take(sign.color.g);Take(sign.color.b);
    }
    IEnumerator Run(){
        var archive=AssetBundle.LoadFromFile(Path.Combine(Application.streamingAssetsPath,"Gantry","gantry"));
        Need(archive,"load");
        var source=archive.LoadAsset<GameObject>("station");
        Need(source&&source.name=="Station","station");
        var settings=archive.LoadAsset("port");
        Need(settings&&settings.name=="Port","settings");
        Inspect(source,0,true);
        var first=Instantiate(source);
        var second=Instantiate(source);
        yield return null;
        first.SendMessage("Deliver",3);
        Inspect(first,.375f,true);
        Inspect(second,0,true);
        first.SendMessage("Deliver",5);
        Inspect(first,.375f,true);
        first.SendMessage("Deliver",4);
        Inspect(first,.875f,false);
        second.transform.GetChild(0).gameObject.SendMessage("Deliver",3);
        Inspect(second,.375f,false);
        Inspect(source,0,true);
        Destroy(first);Destroy(second);
        yield return null;
        Need(!first&&!second&&source,"lifetime");
        archive.Unload(true);
        Need(!source&&!settings,"unload");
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
