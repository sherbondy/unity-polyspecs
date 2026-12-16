using System;
using UnityEngine;

// A plain Unity client. Both runners record numbers from these same calls.
// Keep assertions in the client independent of any editor-only test fixture.
public sealed class WorldTextTrial : MonoBehaviour
{
    public TextMesh authored;
    public int checks,count;
    public bool complete;
    public string failure;
    public float[] samples=new float[1024];

    void Check(bool ok,string label)
    {
        if(!ok)throw new Exception(label);
        checks++;
    }

    void Add(float x)
    {
        if(float.IsNaN(x)||float.IsInfinity(x))throw new Exception("Invalid observation");
        samples[count++]=x;
    }

    void Measure(TextMesh label)
    {
        var renderer=label.GetComponent<Renderer>();
        Check(renderer!=null&&renderer.enabled,"Renderer unavailable");
        var box=renderer.localBounds;
        Add(box.center.x);Add(box.center.y);Add(box.center.z);
        Add(box.size.x);Add(box.size.y);Add(box.size.z);
    }

    void Start()
    {
        try{Run();complete=true;}
        catch(Exception ex){failure=ex.Message;}
    }

    void Run()
    {
        var font=Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
        Check(authored.font==font&&authored.fontSize==48&&authored.anchor==TextAnchor.MiddleCenter,"Serialized font");
        Check(authored.GetComponent<MeshRenderer>().sharedMaterial==font.material,"Material identity");
        Measure(authored);
        var go=new GameObject("Dynamic");
        go.transform.SetParent(transform,false);
        var t=go.AddComponent<TextMesh>();
        var renderer=go.GetComponent<MeshRenderer>();
        Check(t!=null&&renderer!=null&&go.GetComponent<MeshFilter>()==null,"Required renderer");
        Check(t.font==font&&t.fontSize==0&&t.characterSize==1&&t.lineSpacing==1&&t.richText,"Defaults");
        Check(t.alignment==TextAlignment.Left&&t.anchor==TextAnchor.UpperLeft&&t.tabSize==4&&t.offsetZ==0,"Spacing defaults");
        Check(t.text==""&&renderer.sharedMaterial==t.font.material,"Default surface");
        Check(font.dynamic&&font.HasCharacter('W')&&font.material.mainTexture!=null,"Runtime texture");
        Check(font.fontNames.Length>0&&Font.GetMaxVertsForString("A\nW")==16,"Font metadata");
        Add(font.ascent);Add(font.lineHeight);Add(font.fontSize);
        t.text="To";Measure(t);
        t.offsetZ=.25f;t.characterSize=.25f;
        for(int i=0;i<9;i++){
            t.anchor=(TextAnchor)i;t.alignment=(TextAlignment)(i%3);
            t.text="A\tB\nTo";t.fontSize=32;
            Check((int)t.anchor==i&&(int)t.alignment==i%3,"Anchor and alignment");
            Measure(t);
        }
        t.characterSize=.375f;t.anchor=TextAnchor.UpperCenter;
        t.alignment=TextAlignment.Left;t.tabSize=3;t.lineSpacing=1.25f;
        foreach(var str in new[]{"","A ","A\n","A\r\nW","AA\tW","To AV","<size=64>AV</size>\nTo",
            "A\n<size=64>B</size>","<b>To</b>","<i>Air</i>","<color=#32bd80>Sky</color>"}){
            t.text=str;Measure(t);
        }
        t.richText=false;Measure(t);
        t.richText=true;t.text="Warp";
        for(int style=0;style<4;style++){
            var kind=(FontStyle)style;
            t.fontStyle=kind;
            font.RequestCharactersInTexture("Warp",32,kind);
            Check(t.fontStyle==kind,"Style");
            Measure(t);
            foreach(char c in "Warp"){
                Check(font.GetCharacterInfo(c,out var g,32,kind),"Requested glyph");
                Check(g.index==c&&g.size==32&&g.style==kind,"Glyph key");
                Add(g.advance);Add(g.minX);Add(g.maxY);Add(g.glyphWidth);Add(g.glyphHeight);
                var a=g.uvBottomLeft;var b=g.uvTopRight;
                Check(a.x>=0&&a.y>=0&&b.x<=1&&b.y<=1&&a!=b,"Texture coordinates");
                var copy=g;copy.advance=g.advance+1;
                Check(copy.advance==g.advance+1,"Value copy");
            }
        }
        t.font=null;
        Check(t.font==font,"Built-in fallback");
        t.font=font;
        renderer.sharedMaterial=t.font.material;
        t.color=new Color(.1f,.2f,.3f,.4f);
        var ink=t.color;
        Add(ink.r);Add(ink.g);Add(ink.b);Add(ink.a);
        t.text="Right\nLeft";t.offsetZ=.01f;t.anchor=TextAnchor.MiddleCenter;t.alignment=TextAlignment.Center;
        t.characterSize=.013f;
        t.color=Color.white;t.fontStyle=FontStyle.Normal;
        t.transform.localPosition=new Vector3(0,-.08f,.8f);
        var clone=Instantiate(t,transform);
        Check(clone!=t&&clone.text==t.text&&clone.font==font,"Clone text");
        Check(clone.GetComponent<Renderer>().sharedMaterial==renderer.sharedMaterial,"Clone material");
        Check(clone.anchor==t.anchor&&clone.characterSize==t.characterSize&&clone.lineSpacing==t.lineSpacing,"Clone formatting");
        clone.text="To";Measure(clone);Measure(t);
        Check(t.text=="Right\nLeft","Independent clone");
        var owner=clone.gameObject;
        DestroyImmediate(clone);
        Check(!clone&&t&&renderer&&t.gameObject.activeInHierarchy,"Component removal");
        Check(owner&&owner.GetComponent<TextMesh>()==null&&owner.GetComponent<MeshRenderer>()!=null,"Renderer remains");
        DestroyImmediate(owner);
    }
}
