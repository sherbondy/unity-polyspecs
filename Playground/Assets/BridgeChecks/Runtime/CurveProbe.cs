using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class CurveProbe : MonoBehaviour
    {
        public AnimationCurve[] curves;
        public Gradient[] ramps;
        public float sample, linear, weighted, constant;
        public Color tint, dynamicTint;
        public bool keysAreCopies;

        void Start()
        {
            sample=curves[0].Evaluate(.375f);
            tint=ramps[0].Evaluate(.376f);
            var local=new AnimationCurve(new Keyframe(0,0,0,2,.2f,.4f),new Keyframe(1,1,0,0));
            weighted=local.Evaluate(.4f);
            var keys=local.keys;
            keys[0].value=5;
            keysAreCopies=local[0].value==0;
            linear=AnimationCurve.Linear(0,0,2,4).Evaluate(1.5f);
            constant=AnimationCurve.Constant(0,1,4).Evaluate(.3f);
            var gradient=new Gradient();
            gradient.SetKeys(new[]{new GradientColorKey(Color.red,0),new GradientColorKey(Color.blue,1)},
                new[]{new GradientAlphaKey(1,0),new GradientAlphaKey(.2f,1)});
            dynamicTint=gradient.Evaluate(.375f);
        }
    }
}
