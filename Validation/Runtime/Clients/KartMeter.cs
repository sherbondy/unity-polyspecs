using UnityEngine;
using UnityEngine.UI;

// A custom Graphic whose fill and tick marks rebuild after layout changes.
public sealed class KartMeter : Graphic
{
    public float fuel=1;
    [System.NonSerialized] public int builds,resizes,vertices,indices;
    protected override void OnRectTransformDimensionsChange(){
        base.OnRectTransformDimensionsChange();
        resizes++;
    }
    static void Box(VertexHelper output,float l,float b,float r,float t,Color32 shade){
        int begin=output.currentVertCount;
        output.AddVert(new Vector3(l,b),shade,new Vector2(0,0));
        output.AddVert(new Vector3(l,t),shade,new Vector2(0,1));
        output.AddVert(new Vector3(r,t),shade,new Vector2(1,1));
        output.AddVert(new Vector3(r,b),shade,new Vector2(1,0));
        output.AddTriangle(begin,begin+1,begin+2);
        output.AddTriangle(begin+2,begin+3,begin);
    }
    protected override void OnPopulateMesh(VertexHelper output){
        base.OnPopulateMesh(output);
        output.Clear();
        var r=GetPixelAdjustedRect();
        float w=r.width/8;
        for(int i=0;i<8;i++){
            float left=r.xMin+w*i;
            Box(output,left+1,r.yMin+1,left+w-1,r.yMax-1,
                i<fuel*8?(Color32)color:(Color32)Color.red);
        }
        vertices=output.currentVertCount;
        indices=output.currentIndexCount;
        builds++;
    }
}
