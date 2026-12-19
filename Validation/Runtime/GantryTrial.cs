using System;
using System.Collections;
using System.IO;
using UnityEngine;
using PolySpecs.Measurements.Depot;

public sealed class GantryTrial : MonoBehaviour
{
    public int checks,count;
    public float[] samples=new float[256];
    public bool complete;
    public string failure;
    void Need(bool ok,string message){if(!ok)throw new Exception(message);checks++;}
    void Take(float v){samples[count++]=v;}
    void Links(GantryRelay gate){
        var other=gate.peer;
        Need(other&&other!=gate&&other.peer==gate,"peers");
        Need(gate.path.Length==3&&gate.path[1]==other&&other.path[2]==gate,"path");
        Need(gate.marker==gate.transform.GetChild(0)&&other.marker==other.transform,"transform");
        Need(gate.door==gate.GetComponent<BoxCollider>()&&gate.door==other.door,"door");
        Need(gate.sign==other.GetComponent<SpriteRenderer>()&&other.sign==gate.sign,"marker");
        Need(gate.Capacity==7&&other.Capacity==3&&gate.readCapacity==7&&other.readCapacity==3,"deserialize");
        Take(gate.Capacity);Take(other.Capacity);Take(gate.readCapacity);
        Take(gate.marker.localPosition.y);Take(gate.marker.localPosition.z);
        Take(gate.door.size.x);Take(gate.sign.color.g);Take(gate.sign.sortingOrder);
    }
    void Sample(GantryRelay g){
        Take(g.Delivered);Take(g.marker.localPosition.x);Take(g.sign.flipX?1:0);
        Take(g.door.enabled?1:0);Take(g.awakeCount);Take(g.enabledCount);Take(g.disabledCount);Take(g.starts);
    }
    IEnumerator Run(){
        var archive=AssetBundle.LoadFromFile(Path.Combine(Application.streamingAssetsPath,"Gantry","gantry"));
        Need(archive,"load");
        var hub=archive.LoadAsset<GantryHub>("port");
        Need(hub&&hub.first&&hub.second&&hub.dock==hub.second.transform,"direct component handles");
        var original=archive.LoadAsset<GameObject>("station");
        var source=original.GetComponent<GantryRelay>();
        Need(hub.model==original&&hub.first==source&&hub.second==source.peer,"model aliases");
        Links(source);
        Need(source.awakeCount==0&&source.enabledCount==0&&source.starts==0,"inert template");
        var one=Instantiate(original);
        var gate=one.GetComponent<GantryRelay>();
        Links(gate);
        Need(gate!=source&&gate.peer!=source.peer&&gate.door!=source.door&&gate.marker!=hub.dock,"isolated clone");
        Need(gate.awakeCount==1&&gate.enabledCount==1&&gate.starts==0,"awake");
        yield return null;
        Need(gate.starts==1&&gate.peer.starts==1,"start");
        Sample(gate);
        Need(gate.Deliver(2)&&gate.Deliver(3)&&!gate.Deliver(3),"route");
        Sample(gate);
        Need(gate.Deliver(2)&&!gate.sign.flipX&&!gate.door.enabled,"limit");
        Sample(gate);
        Need(source.Delivered==0&&source.marker.localPosition.x==0&&source.sign.flipX&&source.door.enabled,"source unchanged");
        one.SetActive(false);one.SetActive(true);Sample(gate);
        Need(gate.disabledCount==1&&gate.enabledCount==2&&gate.awakeCount==1,"activation");
        var second=Instantiate(source);
        Links(second);
        Need(second.Delivered==0&&second.door.enabled&&second.sign.flipX&&second.marker.localPosition.x==0,"fresh clone");
        yield return null;
        Sample(second);
        Need(second.peer.Deliver(3)&&second.Delivered==0&&second.peer.Delivered==3,"second path");
        Sample(second.peer);
        Destroy(one);Destroy(second.gameObject);
        yield return null;
        Need(!one&&!gate&&!second&&source,"destroy clones");
        archive.Unload(true);
        Need(!original&&!source&&!hub,"unload");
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
