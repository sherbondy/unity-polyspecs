using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Animations;

namespace PolySpecs.Checks
{
    public sealed class ConstraintProbe : MonoBehaviour
    {
        public Transform lead, follow;
        public ParentConstraint link;
        public bool copies, sourceLists, remapped, offsets;
        public float previous;
        public int count;
        void Start()
        {
            var c=GetComponent<PositionConstraint>();
            IConstraint iface=c;
            previous=iface.weight;
            iface.weight=.75f;
            iface.locked=true;
            iface.constraintActive=true;
            c.translationAxis=Axis.X|Axis.Y;
            c.translationOffset=Vector3.up;
            var a=new ConstraintSource{sourceTransform=lead,weight=.5f};
            var b=new ConstraintSource{sourceTransform=follow,weight=.5f};
            int first=iface.AddSource(a);
            int second=iface.AddSource(b);
            a.weight=.125f;
            copies=iface.GetSource(first).weight==.5f;
            var sources=new List<ConstraintSource>();
            iface.GetSources(sources);
            iface.RemoveSource(second);
            int one=iface.sourceCount;
            iface.SetSources(sources);
            count=iface.sourceCount;
            sourceLists=one==1&&count==2&&sources[second].sourceTransform==follow;
            var temp=iface.GetSource(first);
            temp.weight=.25f;
            iface.SetSource(first,temp);
            remapped=iface.GetSource(first).sourceTransform==lead&&iface.GetSource(first).weight==.25f;
            var old=link.GetTranslationOffset(0);
            link.SetTranslationOffset(0,Vector3.left);
            offsets=link.translationOffsets[0]==Vector3.left;
            link.SetTranslationOffset(0,old);
            if(copies&&sourceLists&&remapped&&offsets&&iface.weight==.75f)
                Debug.Log("PolySpecs constraint source APIs PASS");
        }
    }
}
