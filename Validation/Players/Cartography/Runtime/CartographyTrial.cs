using System;
using UnityEngine;
using System.Collections.Generic;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class CartographyTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[18];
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

    void Hash(int n){ Note(n>>16);Note(n&65535); }
    void Point<T>(T a,T b){
        object u=a,v=b;
        var cmp=EqualityComparer<T>.Default;
        Hash(cmp.GetHashCode(a));Hash(a.GetHashCode());Hash(u.GetHashCode());
        Note(cmp.Equals(a,b));Note(a.Equals(b));Note(u.Equals(v));Note(object.Equals(a,b));
        var set=new HashSet<T>();Note(set.Add(a));Note(set.Contains(b));Note(set.Add(b));Note(set.Count);
        var map=new HashSet<object>(); Note(map.Add(a));Note(map.Contains(b));Note(map.Add(b));Note(map.Count);
        Check(set.Count>0,"set");End();
    }
    void Start() {
        Point(new Vector2(1.7f,3.8f),new Vector2(1.700001f,3.8f));
        Point(new Vector3(3.41f,-.41f,9f),new Vector3(3.41f,-.41f,9f));
        Point(new Vector4(0,0,1.3f,-2),new Vector4(0,0,1.3f,-2.1f));
        Point(new Quaternion(1.5f,-3.3f,2f,.25f),new Quaternion(-1.5f,3.3f,-2f,-.25f));
        Point(new Color(.25f,.75f,.15f,1),new Color(.25f,.75f,.15f,1));
        Point(new Color32(130,20,255,164),new Color32(130,20,255,163));
        Point(new Rect(-2,3,7,9),new Rect(-2,3,7,9));
        Point(new Bounds(new Vector3(2,-3,7),new Vector3(2,3,1)),new Bounds(new Vector3(2,-3,7),new Vector3(2,3,1)));
        Point(new Vector2Int(100,50),new Vector2Int(100,49));
        Point(new Vector3Int(11,2,1),new Vector3Int(11,2,1));
        Point(new RectInt(-4,1,7,3),new RectInt(-4,1,7,3));
        Point(new BoundsInt(2,3,4,5,6,7),new BoundsInt(2,3,4,5,6,7));
        Point(new Pose(new Vector3(18,-12,1),Quaternion.identity),new Pose(new Vector3(18,-12,1),Quaternion.identity));
        Point(Matrix4x4.identity,Matrix4x4.zero);
        Point(new Vector3(float.NaN,0,1),new Vector3(float.NaN,0,1));
        Point(new Vector4(-0f,1,0,1),new Vector4(0f,1,0,1));
        Point(new Vector2(1,float.NaN),new Vector2(1,float.NaN));
        Point((Vector3?)new Vector3(3,4,5),(Vector3?)new Vector3(3,4,5));
        complete=true;
    }
}
