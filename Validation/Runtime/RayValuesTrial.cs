using System;
using System.Globalization;
using UnityEngine;

// Unity does not persist Ray or Ray2D fields. Keep the same managed
// initializers, then apply the serialized origin offsets in both players.
public sealed class RayValuesTrial : MonoBehaviour
{
    public Ray spatial=new Ray(new Vector3(1,-3.5f,6),new Vector3(2,-1,2));
    public Ray2D planar=new Ray2D(new Vector2(0,-1.25f),new Vector2(3,4));
    public Ray[] line=new Ray[2];
    public Ray2D[] line2=new Ray2D[2];
    public Vector3 offset;
    public Vector2 offset2;
    public bool complete;
    public int checks,count;
    public string failure;
    public float[] samples=new float[4096];

    public static void Author(RayValuesTrial client)
    {
        client.offset=new Vector3(.125f,0,0);
        client.offset2=new Vector2(.125f,0);
    }

    void Check(bool result,string why)
    {
        if(!result)throw new Exception(why);
        ++checks;
    }
    void Add(Vector3 v){samples[count++]=v.x;samples[count++]=v.y;samples[count++]=v.z;}
    void Add(Vector2 v){samples[count++]=v.x;samples[count++]=v.y;}
    void Text(string value)
    {
        Check(value.Length>0&&value.Length<=96,"unexpected ray text");
        samples[count++]=value.Length;
        for(int i=0;i<96;i++)samples[count++]=i<value.Length?(int)value[i]:0;
    }
    void Start()
    {
        try{
            spatial.origin+=offset;
            planar.origin+=offset2;
            Add(spatial.origin);Add(spatial.direction);Add(planar.origin);Add(planar.direction);
            Check(spatial.origin.x==1.125f&&planar.origin.x==.125f,"authored origins");
            var culture=CultureInfo.GetCultureInfo("fr-FR");
            Text(spatial.ToString());
            Text(planar.ToString());
            Text(spatial.ToString("F4"));
            Text(planar.ToString("F4"));
            Text(spatial.ToString("F3",culture));
            Text(planar.ToString("F3",culture));
            Text(((object)spatial).ToString());
            Text(((object)planar).ToString());
            Add(line[1].GetPoint(5));Add(line2[1].GetPoint(-.125f));
            for(int i=0;i<64;i++){
                var origin=new Vector3(i*.125f,-i*.25f,2.125f);
                var origin2=new Vector2(origin.y,origin.x);
                var d=new Vector3(i%5-2,i%7-3,i%11-5);
                var d2=new Vector2(d.x,d.y);
                if(i<4){
                    float x=i==0?0:i==1?1e-6f:i==2?1e-5f:1.01e-5f;
                    d=new Vector3(x,0,0);d2=new Vector2(x,0);
                }
                line[0]=new Ray(in origin,in d);
                line2[0]=new Ray2D(in origin2,in d2);
                line[1]=new Ray(origin,d);
                line2[1]=new Ray2D(origin2,d2);
                Ray copy=line[0];Ray2D copy2=line2[0];
                line[0].origin=spatial.origin;
                line2[0].origin=planar.origin;
                line[0].direction=new Vector3(d.z,d.y,d.x);
                line2[0].direction=new Vector2(d.y,d.x);
                Check(line[1].origin==origin&&copy.origin==origin,"spatial origin alias");
                Check(line2[1].origin==origin2&&copy2.origin==origin2,"planar origin alias");
                Check(line[1].direction==copy.direction&&line2[1].direction==copy2.direction,"direction alias");
                float t=(i-32)*.09375f;
                Add(line[0].origin);Add(line2[0].origin);
                Add(line[0].direction);Add(line2[0].direction);
                Add(line[1].direction);Add(line2[1].direction);
                Add(copy.GetPoint(t));Add(copy2.GetPoint(t));
                Add(line[0].GetPoint(t));Add(line2[0].GetPoint(t));
            }
            complete=true;
        }catch(Exception e){failure=e.Message;}
    }
}
