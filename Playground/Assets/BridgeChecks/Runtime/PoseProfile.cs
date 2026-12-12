using UnityEngine;
using UnityEngine.XR.Hands.Gestures;
namespace PolySpecs.Checks
{
    public sealed class PoseProfile : ScriptableObject
    {
        public PoseProfile other;
        public XRHandShape shape;
        [SerializeField] int[] offsets={5,10};
        public bool started;
        void OnEnable(){started=true;}
        public int Increment(){return ++offsets[0];}
        public int Total()=>offsets[0]+offsets[1];
    }
}
