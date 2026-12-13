using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class LineProbe : MonoBehaviour
    {
        public LineRenderer stroke;
        public bool independent,steady;
        public int pointCount;
        public float red,green,width;
        void Start()=>Check();
        public void Check()
        {
            var copy=stroke.widthCurve;
            float before=copy.Evaluate(.33f);
            copy.AddKey(.33f,5);
            independent=stroke.widthCurve.Evaluate(.33f)==before;
            stroke.widthMultiplier=.2f;
            stroke.startWidth=.12f;
            stroke.endWidth=.07f;
            stroke.alignment=LineAlignment.TransformZ;
            stroke.numCapVertices=5;
            stroke.numCornerVertices=4;
            stroke.textureMode=LineTextureMode.RepeatPerSegment;
            stroke.textureScale=new Vector2(2,1);
#if UNITY_6000_2_OR_NEWER
            stroke.applyActiveColorSpace=false;
#endif
            var ramp=stroke.colorGradient;
            ramp.SetKeys(new[]{
                new GradientColorKey(new Color(.35f,.8f,1),0),
                new GradientColorKey(new Color(.49f,1,.7f),.48f),
                new GradientColorKey(new Color(1,.68f,.12f),1)},
                new[]{new GradientAlphaKey(1,0),new GradientAlphaKey(.6f,1)});
            stroke.colorGradient=ramp;
            stroke.maskInteraction=SpriteMaskInteraction.VisibleOutsideMask;
            stroke.Simplify(.005f);
            pointCount=stroke.positionCount;
            var c=stroke.colorGradient.Evaluate(.48f);
            red=c.r;green=c.g;width=stroke.widthCurve.Evaluate(.5f)*stroke.widthMultiplier;
            steady=stroke.maskInteraction==SpriteMaskInteraction.VisibleOutsideMask&&
                stroke.textureMode==LineTextureMode.RepeatPerSegment&&stroke.numCornerVertices==4&&
                stroke.numCapVertices==5&&stroke.textureScale.x==2;
#if UNITY_6000_2_OR_NEWER
            steady=steady&&!stroke.applyActiveColorSpace;
#endif
        }
    }
}
