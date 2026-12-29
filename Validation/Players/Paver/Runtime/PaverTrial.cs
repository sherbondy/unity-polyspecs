using System;
using UnityEngine;

// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
public sealed class PaverTrial : MonoBehaviour
{
    public MeshCollider road, copy;
    Mesh strip;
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
    void Note(Vector3 p) { Note(p.x); Note(p.y); Note(p.z); }
    void Note(Quaternion q) { Note(q.x); Note(q.y); Note(q.z); Note(q.w); }
    void End() => sections[stage++] = count;

    const MeshColliderCookingOptions defaults = MeshColliderCookingOptions.CookForFasterSimulation |
        MeshColliderCookingOptions.EnableMeshCleaning | MeshColliderCookingOptions.WeldColocatedVertices |
        MeshColliderCookingOptions.UseFastMidphase;

    void Build()
    {
        strip = new Mesh { name = "Raised strip" };
        var points = new Vector3[32];
        var uv = new Vector2[32];
        var uv2 = new Vector2[32];
        var near = new int[24];
        var far = new int[24];
        for (int i=0;i<8;i++)
        {
            // Duplicate vertices along each seam. UV0 repeats on every tile.
            int n = i*4, offset = i%4*6;
            for (int j=0;j<4;j++)
            {
                int x = i+(j>>1), z = j&1;
                points[n+j] = new Vector3(x-4,.08f*x*(8-x),z*2-1);
                uv[n+j] = new Vector2(j>>1,z);
                uv2[n+j] = new Vector2(x/8f,.3f+.4f*z);
            }
            var t = i<4 ? near : far;
            t[offset] = n;
            t[offset+1] = n+1;
            t[offset+2] = n+2;
            t[offset+3] = n+2;
            t[offset+4] = n+1;
            t[offset+5] = n+3;
        }
        strip.vertices = points;
        strip.uv = uv;
        strip.uv2 = uv2;
        strip.subMeshCount = 2;
        strip.SetTriangles(near,0);
        strip.SetTriangles(far,1);
        strip.RecalculateBounds();
    }

    void Bind(MeshCollider target,bool convex,MeshColliderCookingOptions flags)
    {
        target.sharedMesh = null;
        target.convex = convex;
        target.cookingOptions = flags;
        target.sharedMesh = strip;
        Physics.SyncTransforms();
        Check(target.convex == convex && target.sharedMesh == strip && target.cookingOptions == flags,"Bind");
        Note((int)target.cookingOptions);
        Note(target.convex);
        Note(target.bounds.center);
        Note(target.bounds.size);
    }

    void Cast(MeshCollider target,int i)
    {
        var p = target.transform.TransformPoint(new Vector3(i-3.69f,6,(i&1)==0?-.47f:.66f));
        var ray = new Ray(p,Vector3.down);
        bool found = target.Raycast(ray,out var hit,20);
        Check(found && hit.collider == target && hit.transform == target.transform,"Mesh hit");
        Note(found);
        Note(hit.point);
        Note(hit.normal);
        Note(hit.distance);
        Note(hit.triangleIndex);
        Note(hit.barycentricCoordinate);
        Note(hit.textureCoord);
        Note(hit.textureCoord2);
        Note(hit.lightmapCoord);
        if (!target.convex)
        {
            hit.barycentricCoordinate = new Vector3(.35f,.2f,.45f);
            Note(hit.barycentricCoordinate);
            Note(hit.textureCoord);
            Note(hit.textureCoord2);
        }
    }

    void Survey(MeshCollider target)
    {
        for (int i=0;i<8;i++) Cast(target,i);
    }

    void Start()
    {
        Build();
        Note(strip.vertexCount);
        Note(strip.subMeshCount);
        Physics.BakeMesh(strip.GetEntityId(),false);
        Bind(road,false,defaults);
        Survey(road);
        End();

        Bind(copy,false,defaults);
        Survey(copy);
        End();

        for (int i=0;i<16;i++)
        {
            var options = (MeshColliderCookingOptions)(i<<1);
            Physics.BakeMesh(strip.GetEntityId(),false,options);
            Bind(road,false,options);
            Cast(road,i%8);
            Cast(road,(i+3)%8);
        }
        End();

        var points = strip.vertices;
        for (int i=0;i<points.Length;i++) points[i].y += .38f;
        strip.vertices = points;
        strip.RecalculateBounds();
        Note(strip.bounds.center);
        Note(strip.bounds.size);
        Survey(copy);
        End();

        Physics.BakeMesh(strip.GetEntityId(),false,defaults);
        Bind(road,false,defaults);
        Survey(road);
        Bind(copy,false,defaults);
        Survey(copy);
        End();

        copy.transform.localScale = new Vector3(1.05f,1.25f,.6f);
        copy.transform.rotation = Quaternion.Euler(0,25,0);
        Physics.SyncTransforms();
        Survey(copy);
        End();

        Physics.BakeMesh(strip.GetEntityId(),true);
        Bind(road,true,defaults);
        Survey(road);
        End();

        Physics.BakeMesh(strip.GetEntityId(),false,defaults);
        Bind(road,false,defaults);
        Survey(road);
        End();

        road.sharedMesh = null;
        strip.UploadMeshData(true);
        Note(strip.isReadable);
        Bind(road,false,defaults);
        Survey(road);
        End();

        copy.sharedMesh = null;
        road.sharedMesh = null;
        Physics.SyncTransforms();
        var ray = new Ray(new Vector3(1,6,0),Vector3.down);
        Note(road.Raycast(ray,out var hit,20));
        Note(Physics.Raycast(ray,out hit,20));
        Check(road.sharedMesh == null && copy.sharedMesh == null,"Clear");
        Destroy(strip);
        End();
        complete = true;
    }
}
