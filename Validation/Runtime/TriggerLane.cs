using UnityEngine;

namespace PolySpecs.Measurements
{
    public sealed class TriggerLane : MonoBehaviour
    {
        public const int Targets=4608, Cars=128;
        public BoxCollider first, second;
        public Rigidbody car;
        public int step, entries, stays, exits, wrong, enterMask, stayMask, exitMask;
        public bool complete;

        // Build the same sparse grid for the Unity Play Mode test and the
        // Lens export. Both ends of each lane are unique, non-adjacent
        // colliders. Reaching the right count with the wrong pair must fail.
        public static TriggerLane[] Populate(Transform parent)
        {
            var targets=new BoxCollider[Targets];
            for(int i=0;i<Targets;i++){
                var t=new GameObject("Gate "+i).transform;
                t.SetParent(parent,false);
                t.position=new Vector3((i%96)*3,0,(i/96)*3);
                targets[i]=t.gameObject.AddComponent<BoxCollider>();
                targets[i].isTrigger=true;
            }
            var result=new TriggerLane[Cars];
            for(int i=0;i<Cars;i++){
                var go=new GameObject("Lane "+i);
                go.transform.SetParent(parent,false);
                var client=result[i]=go.AddComponent<TriggerLane>();
                client.first=targets[Targets-Cars+i];
                client.second=targets[24+i*17];
                go.transform.position=client.first.transform.position;
                go.AddComponent<BoxCollider>();
                client.car=go.AddComponent<Rigidbody>();
                client.car.useGravity=false;
                client.car.sleepThreshold=0;
            }
            return result;
        }

        void FixedUpdate()
        {
            if(complete)return;
            step++;
            if(step==5||step==12)car.position+=Vector3.up*3;
            if(step==8)car.position=second.transform.position;
            if(step==14)complete=true;
        }

        void OnTriggerEnter(Collider other)
        {
            if(entries==0?other!=first||step!=1:other!=second||step!=8)wrong++;
            enterMask|=1<<step;
            entries++;
        }
        void OnTriggerStay(Collider other)
        {
            // Unity 6 sends Stay on the entry step too.
            if(stays<4?other!=first||step!=stays+1:other!=second||step!=stays+4)wrong++;
            if(entries!=(stays<4?1:2))wrong++;
            stayMask|=1<<step;
            stays++;
        }
        void OnTriggerExit(Collider other)
        {
            if(exits==0?other!=first||step!=5:other!=second||step!=12)wrong++;
            exitMask|=1<<step;
            exits++;
        }
    }
}
