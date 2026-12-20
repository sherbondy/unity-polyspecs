#if UNITY_6000_7_OR_NEWER
using UnityEngine;

// Capture actual callback order, including inactive and disabled receivers.
public sealed class HierarchyWitness : MonoBehaviour
{
    public HierarchyTrial Owner;
    public int Code;
    void Note(int phase)
    {
        if(!Owner||Owner.complete)return;
        Owner.Record(Code*1000+phase*100+transform.childCount*10+(transform.parent?1:0));
        Owner.Record((didAwake?1:0)+(didStart?2:0)+(gameObject.IsDestroying()?4:0)+
            (transformHandle.IsValid()?8:0)+(gameObject.activeInHierarchy?16:0)+(enabled?32:0));
    }
    void Awake()=>Note(1);
    void OnEnable()=>Note(2);
    void Start()=>Note(3);
    void OnBeforeTransformParentChanged()=>Note(4);
    void OnTransformParentChanged()=>Note(5);
    void OnTransformChildrenChanged()=>Note(6);
    void OnDisable()=>Note(7);
    void OnDestroy()=>Note(8);
}
#endif
