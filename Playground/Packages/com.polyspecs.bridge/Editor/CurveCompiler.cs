using Newtonsoft.Json.Linq;
using UnityEngine;

namespace PolySpecs.Editor
{
    // Keep the piecewise function intact. Sampling to a fixed-size table
    // shifts narrow events and loses stepped segments on long timelines.
    internal static class CurveData
    {
        static JToken Slope(float value)=>float.IsInfinity(value)?JValue.CreateNull():new JValue(value);
        internal static JObject Curve(AnimationCurve curve)
        {
            var keys=new JArray();
            foreach(var k in curve.keys)
            {
                var key=new JArray(k.time,k.value,Slope(k.inTangent),Slope(k.outTangent));
                if(k.weightedMode!=WeightedMode.None)
                {
                    key.Add((int)k.weightedMode);key.Add(k.inWeight);key.Add(k.outWeight);
                }
                keys.Add(key);
            }
            return new JObject{{"$curve",keys},{"pre",(int)curve.preWrapMode},{"post",(int)curve.postWrapMode}};
        }
        internal static JObject Ramp(Gradient gradient)
        {
            var colors=new JArray();
            foreach(var k in gradient.colorKeys)colors.Add(new JArray(k.time,k.color.r,k.color.g,k.color.b));
            var alpha=new JArray();
            foreach(var k in gradient.alphaKeys)alpha.Add(new JArray(k.time,k.alpha));
            return new JObject{{"$gradient",colors},{"alpha",alpha},{"mode",(int)gradient.mode},
                {"space",(int)gradient.colorSpace}};
        }
    }
}
