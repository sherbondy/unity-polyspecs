using System;
using UnityEngine;
using UnityEngine.UIElements;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class BowspritTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[10];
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
    int tick,vertices,indices,phaseIndex;
    float minX,maxX,minY,maxY,minZ,maxZ;
    double average,energy;
    bool warm;
    void Inspect(MeshModificationContext context)
    {
        if (context.element!=sign) return;
        vertices=indices=0;
        average=energy=0;
        foreach(var draw in context.draws){
            var v=draw.vertices;
            indices+=draw.indices.Length;
            for(int j=0;j<v.Length;j++){
                var p=v[j].position;
                if(vertices==0){
                    minX=maxX=p.x;minY=maxY=p.y;minZ=maxZ=p.z;
                }else{
                    minX=Mathf.Min(minX,p.x);maxX=Mathf.Max(maxX,p.x);
                    minY=Mathf.Min(minY,p.y);maxY=Mathf.Max(maxY,p.y);
                    minZ=Mathf.Min(minZ,p.z);maxZ=Mathf.Max(maxZ,p.z);
                }
                average+=p.z;energy+=(double)p.z*p.z;
                ++vertices;
            }
        }
        warm=vertices>0;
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
    void Observe(VisualElement e)
    {
        var c=e.resolvedStyle.unityCurvature;
        var direct=e.style.unityCurvature;
        Note(c.x.ToRadians());Note(c.y.ToRadians());
        Note(c==Curvature.None());Note((int)direct.keyword);
        Note(direct.value.x.ToDegrees());Note(direct.value.y.ToDegrees());
        Note(direct.Equals(new StyleCurvature(c)));
    }
    void Record()
    {
        Observe(root);Observe(sign);
        Note(sign.layout);
        Note(warm);Note(vertices);Note(indices);
        Note(minX);Note(maxX);Note(minY);Note(maxY);Note(minZ);Note(maxZ);
        Note(vertices>0?(float)(average/vertices):0);
        Note(vertices>0?(float)(energy/vertices):0);
        Check(warm,"No panel geometry");
        Check(vertices>0&&indices>=3,"Missing draw data");
        End();
        warm=false;
    }
    void Update()
    {
        if(complete||++tick<5||tick%5!=0||!warm&&tick<80)return;
        Record();
        switch(++phaseIndex){
            case 1:sign.style.unityCurvature=new Curvature(0,90);break;
            case 2:sign.style.unityCurvature=new Curvature(0,-90);break;
            case 3:sign.style.unityCurvature=new Curvature(Angle.Turns(.125f));break;
            case 4:sign.style.unityCurvature=new Curvature(40,70);break;
            case 5:sign.style.unityCurvature=new Curvature(-40,70);break;
            case 6:
                sign.style.unityCurvature=Curvature.None();
                root.style.unityCurvature=new Curvature(0,100);break;
            case 7:sign.style.left=190;break;
            case 8:sign.style.unityCurvature=new Curvature(20,-30);break;
            case 9:
                sign.style.unityCurvature=StyleKeyword.Null;
                root.style.unityCurvature=StyleKeyword.Null;break;
            case 10:complete=true;return;
        }
        sign.MarkDirtyRepaint();
    }
}
