using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit.Filtering;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using Unity.XR.CoreUtils.Bindings;

namespace PolySpecs.Checks
{
    public sealed class PokeDataProbe : MonoBehaviour
    {
        public Transform pad,sibling;
        public XRPokeFilter key;
        public XRPokeInteractor pointer;
        public float pressure,peak,other,keyPeak;
        public bool pressed,keyPressed,cleared;
        public Vector3 normal;
        readonly BindingsGroup bindings=new BindingsGroup();

        void Start()
        {
            var canvas=pad.GetComponentInParent<IMultiPokeStateDataProvider>();
            bindings.AddBinding(canvas.GetPokeStateDataForTarget(pad).Subscribe(Apply));
            bindings.AddBinding(canvas.GetPokeStateDataForTarget(sibling).Subscribe(
                value=>other=Mathf.Max(other,value.interactionStrength)));
            bindings.AddBinding(key.pokeStateData.Subscribe(KeyChanged));
            bindings.AddBinding(pointer.pokeStateData.SubscribeAndUpdate(
                value=>pressure=value.interactionStrength));
        }
        void Apply(PokeStateData value)
        {
            peak=Mathf.Max(peak,value.interactionStrength);
            if(value.meetsRequirements&&value.target!=null){
                pressed=true;normal=value.axisNormal;
            }
            if(pressed&&value.target==null)cleared=true;
        }
        void KeyChanged(PokeStateData value)
        {
            keyPeak=Mathf.Max(keyPeak,value.interactionStrength);
            if(value.meetsRequirements)keyPressed=true;
        }
        void OnDestroy()=>bindings.Clear();
    }
}
