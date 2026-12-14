using System.Collections.Generic;
using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Interactables;

namespace PolySpecs.Checks
{
    public sealed class PoseProbe : MonoBehaviour
    {
        public GameObject hand;
        public Light lamp;
        public List<int> flags;
        public List<float> values;

        void Save(Quaternion r)
        {
            for(int i=0;i<4;i++)values.Add(r[i]);
        }
        void Check(bool ok)=>flags.Add(ok?1:0);
        public void Start()
        {
            flags=new List<int>();
            values=new List<float>();
            var item=GetComponent<IXRSelectInteractable>();
            Check(item!=null&&item as Object!=null);
            var origin=hand.GetComponent<IXRSelectInteractor>();
            Check(origin is XRBaseInputInteractor);
            Check(origin is Behaviour&&origin is Component);
            Check(!(origin is XRSocketInteractor));
            Check(hand.TryGetComponent<XRBaseInputInteractor>(out var input)&&input==origin as Object);
            var list=GetComponents<Behaviour>();
            flags.Add(list.Length);
            Check(list[0]==lamp&&list[1]==this&&list[2]==item as Object);
            var scripts=GetComponents<MonoBehaviour>();
            Check(scripts.Length==2&&scripts[0]==this&&scripts[1]==item as Object);
            var components=GetComponents<Component>();
            flags.Add(components.Length);
            Check(components[0]==transform&&components[1]==lamp&&components[2]==this);
            Check(components[3] is BoxCollider&&components[4]==item as Object);
            Check(GetComponent<Behaviour>()==lamp);
            Check(GetComponentInChildren<XRBaseInputInteractor>()==input);
            var axes=new[]{Vector3.right,Vector3.up,Vector3.forward,new Vector3(1,2,-3)};
            for(int i=0;i<axes.Length;i++)
            {
                var a=Quaternion.identity;
                a.SetFromToRotation(Vector3.forward,axes[i]);
                Save(a);
                a.SetLookRotation(axes[i],Vector3.up);
                Save(a);
                a.eulerAngles=new Vector3(15+i*5,-10,i*12);
                Save(a);
                var b=new Quaternion();
                b.Set(.05f*i,.2f,-.2f,.75f);
                b[1]=.3f;
                Save(b.normalized);
                b.Normalize();
                Save(b);
                Check(a.Equals(a)&&!a.Equals(b));
                values.Add(Quaternion.Dot(a,b));
                Save(Quaternion.SlerpUnclamped(a,b,1.25f));
                Save(Quaternion.LerpUnclamped(a,b,-.4f));
                Save(Quaternion.RotateTowards(a,b,-2));
                b.ToAngleAxis(out float angle,out Vector3 axis);
                values.Add(angle);
                values.Add(axis.x);values.Add(axis.y);values.Add(axis.z);
                var blend=new Quaternion(a.x+b.x,a.y+b.y,a.z+b.z,a.w+b.w);
                transform.rotation=blend;
                Save(transform.rotation);
                transform.localRotation=blend;
                Save(transform.localRotation);
                transform.SetLocalPositionAndRotation(Vector3.zero,blend);
                Save(transform.localRotation);
            }
            flags.Add(Quaternion.identity.GetHashCode());
            try{throw new UnityException("Signal");}
            catch(System.Exception ex){Check(ex.Message=="Signal");}
        }
    }
}
