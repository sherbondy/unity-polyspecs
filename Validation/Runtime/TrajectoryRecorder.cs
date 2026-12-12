using System.Collections.Generic;
using System.IO;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using UnityEngine;

// Runs only in the disposable batch editor. PolyIgnore excludes the recorder,
// filesystem operations and observation references from the standalone build.
[DefaultExecutionOrder(30000)]
public sealed class TrajectoryRecorder : MonoBehaviour
{
    public Transform[] subjects;
    public string folder;
    public int frames=120;
    readonly JArray rows=new JArray();
    int steps;
    float oldCapture;
    static JArray V(Vector3 p)=>new JArray(p.x,p.y,p.z);
    static JArray Q(Quaternion q)=>new JArray(q.x,q.y,q.z,q.w);
    void Awake()
    {
        oldCapture=Time.captureDeltaTime;
        Time.captureDeltaTime=1f/60f;
    }
    void FixedUpdate()=>steps++;
    void LateUpdate()
    {
        if(rows.Count>=frames)return;
        var samples=new JObject();
        foreach(var t in subjects)
        {
            var item=new JObject{{"p",V(t.position)},{"q",Q(t.rotation)},{"s",V(t.lossyScale)}};
            if(t.TryGetComponent<Rigidbody>(out var body))
            {
                item["v"]=V(body.linearVelocity);
                item["a"]=V(body.angularVelocity);
            }
            if(t.TryGetComponent<Rigidbody2D>(out var b))
            {
                item["v"]=V(b.linearVelocity);
                item["a"]=V(Vector3.forward*b.angularVelocity*Mathf.Deg2Rad);
            }
            if(t.TryGetComponent<Animator>(out var animator))item["parameter"]=animator.GetInteger("state");
            if(t.TryGetComponent<Renderer>(out var render))item["order"]=render.sortingOrder;
            samples[t.name]=item;
        }
        rows.Add(new JObject{{"t",Time.time},{"dt",Time.deltaTime},{"steps",steps},{"fixedTime",Time.fixedTime},{"samples",samples}});
        if(rows.Count==frames)
        {
            var temp=Path.Combine(folder,"recording.tmp");
            File.WriteAllText(temp,rows.ToString(Formatting.None));
            File.Move(temp,Path.Combine(folder,"unity.json"));
            Time.captureDeltaTime=oldCapture;
            enabled=false;
        }
    }
    void OnDestroy(){Time.captureDeltaTime=oldCapture;}
}
