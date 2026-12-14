using System;
using UnityEngine;
using Object=UnityEngine.Object;
namespace PolySpecs.Checks
{
    // Record observable C# state at a fixed sequence of lifecycle boundaries.
    // No timing estimates, native IDs or object names from the workstation.
    public sealed class SpawnProbe : MonoBehaviour
    {
        [NonSerialized] public int[] values=new int[256];
        [NonSerialized] public int used,frame;
        [NonSerialized] public int[] offsets=new int[4];
        [NonSerialized] public GameObject source;
        SpawnToken first,second,clone,other,discard,temporary,child;
        SpawnRecord record,duplicate;
        SpawnLink link;
        void Put(int value)=>values[used++]=value;
        void Check(bool value)=>Put(value?1:0);
        void Read(SpawnToken token)
        {
            Put(token.life);Put(token.awakeValue);Put(token.value);Put(token.Hidden);
            Put(token.transient);Put(token.Cache);Put(token.updates);Put(token.late);Put(token.pulses);
        }
        void ReadAsset(SpawnRecord item)
        {
            Put(item.life);Put(item.restored);Put(item.awakeValue);Put(item.points);
            Put(item.page.mark);Put(item.page.slots.Count);Put(item.Hidden);Put(item.transient);
        }

        void Setup()
        {
            record=ScriptableObject.CreateInstance<SpawnRecord>();
            ReadAsset(record);
            record.name="Journal";
            record.points=18;record.Hidden=63;record.transient=91;record.page.mark=7;
            record.page.slots.Add(9);
            record.next=record;
            duplicate=Instantiate(record);
            Check(duplicate.name=="Journal(Clone)");
            Check(duplicate.next==duplicate);
            ReadAsset(duplicate);
            duplicate.page.mark=88;duplicate.page.slots[0]=73;
            Check(record.page.mark==7&&record.page.slots[0]==1);
            var shortLived=(SpawnRecord)ScriptableObject.CreateInstance(typeof(SpawnRecord));
            ReadAsset(shortLived);
            DestroyImmediate(shortLived);Check(!shortLived);Put(shortLived.life);

            source=new GameObject("Pair");
            source.SetActive(false);
            first=source.AddComponent<SpawnToken>();
            second=(SpawnToken)source.AddComponent(typeof(SpawnToken));
            Check(first!=second);Check(first.gameObject==source);
            Check(source.GetComponent<SpawnToken>()==first);
            Check(source.GetComponents<SpawnToken>()[1]==second);
            Check(source.GetComponents<BoxCollider>().Length==1);
            first.value=11;first.Hidden=61;first.Cache=19;first.transient=80;
            first.peer=second;second.peer=first;first.record=record;
            second.value=17;second.enabled=false;
            Read(first);Read(second);
            var tag=new GameObject("Tag");
            tag.transform.SetParent(source.transform,false);
            first.target=tag.transform;first.path.Add(tag.transform);first.path.Add(transform);
            child=tag.AddComponent<SpawnToken>();
            child.peer=first;
            source.SetActive(true);
            Read(first);Read(second);Read(child);
            first.value=33;first.items[0]=22;
            clone=Instantiate(second,transform,false);
            other=clone.GetComponent<SpawnToken>();
            Check(!clone.enabled);Check(clone!=second);Check(other!=clone);
            Check(other.peer==clone&&clone.peer==other);Check(other.record==record);
            Check(other.target.parent==clone.transform&&other.target!=tag.transform);
            Check(other.path[0]==other.target&&other.path[1]==transform);
            Check(other.target.GetComponent<SpawnToken>().peer==other);
            Read(other);Read(clone);
            Put(other.items[0]);other.items[0]=91;Put(first.items[0]);
            other.path.Clear();Put(first.path.Count);
            clone.enabled=true;
            Read(clone);

            source.SendMessage("Flash",2);
            first.BroadcastMessage("Wink");
            child.SendMessageUpwards("Flash",5);
            child.SendMessage("Missing",SendMessageOptions.DontRequireReceiver);
            Put(first.pulses);Put(second.pulses);Put(child.pulses);
            var extra=new GameObject("Added",typeof(SpawnLink));
            extra.transform.SetParent(transform,false);
            link=extra.GetComponent<SpawnLink>();
            Check(link.token!=null&&link.token.GetComponent<BoxCollider>()!=null);
            temporary=source.AddComponent<SpawnToken>();
            temporary.Retire();Check(!temporary);Put(temporary.life);
            Check(source&&source.GetComponents<SpawnToken>().Length==2);
        }

        void Update()
        {
            frame++;
            if(frame==1)Setup();
            else if(frame==2){
                Read(first);Read(second);Read(child);Read(other);Read(clone);
                Destroy(second);Destroy(second);
                Put(second.life);Check(second==null);
                Put(source.GetComponents<SpawnToken>().Length);
                Destroy(duplicate);Check(duplicate==null);Put(duplicate.life);
                DestroyImmediate(other);
                Check(other==null);Put(other.life);
                Check(clone.gameObject&&clone.GetComponent<SpawnToken>()==clone);
                discard=source.AddComponent<SpawnToken>();
                Destroy(discard);Put(discard.life);
            }else if(frame==3){
                Check(!second);Put(second.life);Check(!duplicate);Put(duplicate.life);
                Check(!discard);Put(discard.life);
                Check(source&&first&&child);Put(source.GetComponents<SpawnToken>().Length);
                Destroy(source);Check(source==null);Put(first.life);Put(child.life);
                link.enabled=false;
            }else if(frame==4){
                Check(!source);Check(!first);Check(!child);Put(first.life);Put(child.life);
                Check(clone&&clone.GetComponentInChildren<SpawnToken>()==clone);
                DestroyImmediate(clone.gameObject);Check(!clone);Put(clone.life);
                DestroyImmediate(link.gameObject);Check(!link);
                DestroyImmediate(record);Check(!record);Put(record.life);
                Put(717);
            }
        }

        void LateUpdate()
        {
            if(frame==1){Put(first.late);Put(second.late);Put(clone.late);}
            if(frame==2){Check(!second);Put(second.life);Put(discard.life);Put(duplicate.life);}
            if(frame==3){Check(!source);Put(first.life);Put(child.life);}
            if(frame>=1&&frame<=4)offsets[frame-1]=used;
        }
    }
}
