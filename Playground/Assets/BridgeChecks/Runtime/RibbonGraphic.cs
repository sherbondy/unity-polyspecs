using UnityEngine;
using UnityEngine.UI;

namespace PolySpecs.Checks
{
    // A four-corner gradient whose control points are edited in C#.
    [RequireComponent(typeof(CanvasRenderer))]
    public sealed class RibbonGraphic : MaskableGraphic
    {
        public float inset;
        public int corners;
        public void Inset(float pixels)
        {
            inset=pixels;
            SetVerticesDirty();
        }
        protected override void OnPopulateMesh(VertexHelper helper)
        {
            helper.Clear();
            var bounds=GetPixelAdjustedRect();
            var vertices=new UIVertex[4];
            for(int i=0;i<4;i++){
                var p=UIVertex.simpleVert;
                float u=i<2?0:1;
                float v=i==1||i==2?1:0;
                p.position=new Vector3(bounds.x+u*bounds.width,
                    bounds.y+v*bounds.height+inset*(1-2*v),0);
                p.uv0=new Vector4(u,v,0,0);
                p.color=Color.Lerp(new Color(0,.25f,1),color,u);
                vertices[i]=p;
            }
            helper.AddUIVertexQuad(vertices);
            corners=helper.currentVertCount;
        }
    }
}
