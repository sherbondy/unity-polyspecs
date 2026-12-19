using System;
using System.Collections;
using System.IO;
using UnityEngine;
using UnityEngine.Events;
using PolySpecs.Measurements.Depot;

public sealed class CraneTrial : MonoBehaviour
{
    public int checks,count;
    public float[] samples=new float[256];
    public bool complete;
    public string failure;
    void Need(bool ok,string message){if(!ok)throw new Exception(message);checks++;}
    void Take(float v){samples[count++]=v;}
    void Inspect(CraneSwitch c){
        Need(c.engage.GetPersistentEventCount()==8&&c.dial.GetPersistentEventCount()==1&&
            c.ticket.GetPersistentEventCount()==1,"listener counts");
        Need(c.engage.GetPersistentTarget(6)==c.lamp&&c.engage.GetPersistentTarget(0)==c,"listener targets");
        Need(c.engage.GetPersistentMethodName(1)=="Receive"&&c.engage.GetPersistentMethodName(6)=="SetActive","method names");
        Need(c.engage.GetPersistentListenerState(7)==UnityEventCallState.Off,"disabled listener");
        for(int i=0;i<8;i++)Take((int)c.engage.GetPersistentListenerState(i));
        Need(c.pass.value==unchecked((int)0x81008003),"layers");
        Need(c.stamp==new Hash128(0x31234567u,0x89abcdefu,0x21432543u,0x98765432u),"stamp");
        Take(c.pass.value);Take(c.stamp.isValid?1:0);
        foreach(var level in c.levels){
            Take((int)level.preWrapMode);Take((int)level.postWrapMode);
            Take(level.Evaluate(-1));Take(level.Evaluate(0));Take(level.Evaluate(3));
        }
        Take(c.key.time);Take(c.key.value);Take(c.key.inTangent);Take(c.key.outTangent);
        Take(c.key.inWeight);Take(c.key.outWeight);Take((int)c.key.weightedMode);
        Take(c.color.color.r);Take(c.color.color.g);Take(c.color.color.b);Take(c.color.time);
        Take(c.opacity.alpha);Take(c.opacity.time);
    }
    void State(CraneSwitch c){
        Take(c.steps);Take(c.score);Take(c.last);Take(c.weight);
        Take(c.active?1:0);Take(c.lamp.activeSelf?1:0);Take(c.target==c.lamp?1:0);
    }
    IEnumerator Run(){
        var archive=AssetBundle.LoadFromFile(Path.Combine(Application.streamingAssetsPath,"Crane","crane"));
        Need(archive,"archive");
        var prefab=archive.LoadAsset<GameObject>("lever");
        var original=prefab.GetComponent<CraneSwitch>();
        var a=Instantiate(prefab).GetComponent<CraneSwitch>();
        var b=Instantiate(prefab).GetComponent<CraneSwitch>();
        Inspect(original);Inspect(a);Inspect(b);
        Need(a.lamp!=original.lamp&&b.lamp!=a.lamp,"distinct objects");
        State(original);
        a.engage.Invoke();
        Need(a.steps==1&&a.score==13&&a.active&&a.label=="load"&&!a.lamp.activeSelf,"constant arguments");
        Need(a.target==a.lamp&&b.lamp.activeSelf&&original.lamp.activeSelf,"remap both ends");
        State(a);
        a.dial.Invoke(23);a.ticket.Invoke(7,"rush");
        Need(a.score==36&&a.last==7&&a.label=="rush","dynamic arguments");
        State(a);
        b.engage.SetPersistentListenerState(7,UnityEventCallState.RuntimeOnly);
        b.engage.SetPersistentListenerState(1,UnityEventCallState.Off);
        b.engage.Invoke();
        Need(b.steps==2&&b.score==0&&b.weight==.75f,"overload state");
        State(b);
        a.engage.RemoveAllListeners();a.engage.Invoke();
        Need(a.steps==2&&a.score==49,"persistent state");
        State(a);
        State(original);
        Destroy(a.gameObject);Destroy(b.gameObject);
        yield return null;
        archive.Unload(true);
        Need(!original&&!a&&!b,"lifetime");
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
