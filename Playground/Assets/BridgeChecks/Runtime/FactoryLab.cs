using System;
using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class FactoryLab : MonoBehaviour
    {
        public SpawnToken source;
        [NonSerialized] public int before,after,checks;
        [NonSerialized] public SpawnBody body;
        [NonSerialized] public GameObject actor;
        void Start()
        {
            var data=(SpawnRecord)ScriptableObject.CreateInstance("SpawnRecord");
            int count=data.before;
            var saved=Instantiate(data);
            before=data.before-count;
            after=saved.restored;
            DestroyImmediate(data);
            DestroyImmediate(saved);

            var replica=Instantiate(source,transform,false);
            var both=replica.GetComponents<SpawnToken>();
            if(source.value==53&&source.peer.value==27)checks++;
            if(replica==both[1]&&replica.peer==both[0]&&both[0].peer==replica)checks++;
            if(replica.peer!=source.peer&&source.peer.peer==source)checks++;
            replica.peer.Retire();
            if(replica&&replica.GetComponent<SpawnToken>()==replica)checks++;
            DestroyImmediate(replica.gameObject);
            actor=new GameObject("Falling",typeof(SpawnBody),typeof(SpawnObserver));
            actor.transform.position=new Vector3(0,.8f,0);
            body=actor.GetComponent<SpawnObserver>().body;
            if(body&&body.gameObject==actor.gameObject&&!body.enabled)checks++;
        }
    }
}
