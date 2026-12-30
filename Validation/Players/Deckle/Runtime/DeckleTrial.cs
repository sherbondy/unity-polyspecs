using System;
using UnityEngine;
using UnityEngine.UIElements;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class DeckleTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[14];
    public float[] samples = new float[4096];
    public string failure;
    public bool complete;
    void Check(bool success, string reason)
    {
        checks++;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Note(float x)
    {
        if (!float.IsFinite(x)) failure = "Nonfinite measurement";
        samples[count++] = x;
    }

    void Note(bool b) => Note(b ? 1f : 0f);
    void Note(Vector2 v) { Note(v.x); Note(v.y); }
    void Note(Vector3 v) { Note(v.x); Note(v.y); Note(v.z); }
    void Note(Quaternion v) { Note(v.x); Note(v.y); Note(v.z); Note(v.w); }
    void Note(Rect v) { Note(v.x); Note(v.y); Note(v.width); Note(v.height); }
    void End() => sections[stage++] = count;

    public UIDocument board;
    VisualElement root,sign;
    int tick,phaseIndex,opened;
    bool warm;
    void Inspect(MeshModificationContext context)
    {
        if (complete||context.element!=sign) return;
        count=opened;
        Note(sign.layout);
        Note(sign.scaledPixelsPerPoint);
        int length=count;
        Note(0);
        foreach (var draw in context.draws)
        {
            samples[length]++;
            var v=draw.vertices;
            var t=draw.indices;
            Note(v.Length);Note(t.Length);
            for (int j=0;j<v.Length;j++)
            {
                Note(v[j].position);
                Note(v[j].uv);
                var color=v[j].tint;
                Note(color.r);Note(color.g);Note(color.b);Note(color.a);
            }
            for(int i=0;i<t.Length;i++)Note(t[i]);
        }
        warm=true;
    }
    void Start()
    {
        root=board.rootVisualElement;
        sign=new VisualElement();
        sign.name="Sign";
        sign.style.position=Position.Absolute;
        sign.style.left=60;sign.style.top=25;
        sign.style.width=200;sign.style.height=120;
        sign.style.backgroundColor=new Color(.18f,.61f,.9f,1);
        root.Add(sign);
        sign.AddMeshModifier(Inspect);
    }
    void Update()
    {
        if(complete||++tick<5||tick%5!=0||!warm&&tick<80)return;
        Check(warm,"No draw");
        End();opened=count;
        warm=false;
        switch(++phaseIndex)
        {
            case 1:sign.style.width=83;sign.style.height=54;break;
            case 2:sign.style.backgroundColor=new Color(.2f,.75f,.5f,.5f);break;
            case 3:sign.style.scale=new Scale(new Vector3(1.3f,.6f,1)); break;
            case 4:sign.style.width=3;sign.style.height=3;break;
            case 5:sign.style.width=1;sign.style.height=35;break;
            case 6:sign.style.width=18;sign.style.height=1;break;
            case 7:sign.style.width=9;sign.style.height=3;break;
            case 8:sign.style.width=3;sign.style.height=4;break;
            case 9:sign.style.width=32;sign.style.height=4;break;
            case 10:sign.style.width=4;sign.style.height=4;break;
            case 11:sign.style.width=8;sign.style.height=8;break;
            case 12:sign.style.width=6;sign.style.height=42;break;
            case 13:sign.style.width=4;sign.style.height=10;break;
            case 14:complete=true;return;
        }
        sign.MarkDirtyRepaint();
    }
}
