using System;
using UnityEngine;
using UnityEngine.SceneManagement;

// Compare an authored collider set under oblique, non-unit and grazing rays.
// Each group is isolated by layer, so every successful query has one owner.
public sealed class RaysTrial : MonoBehaviour
{
    public bool complete;
    public string failure;
    public int checks,count;
    public float[] samples=new float[8192];

    // Called by the reference runner and the editor export, never at runtime.
    public static UnityEngine.Object[] Author(GameObject client)
    {
        var terrain=new TerrainData{heightmapResolution=33,size=new Vector3(8,3,8),name="Slope"};
        var heights=new float[33,33];
        for(int i=0;i<33;i++)
            for(int j=0;j<33;j++)
                heights[i,j]=.45f+.21f*Mathf.Sin(.41f*i+.39f*j)+.17f*Mathf.Cos(.14f*(j-i));
        terrain.SetHeights(0,0,heights);
        terrain.SetHoles(13,14,new bool[2,2]);
        var tile=new Mesh{name="Slope tiles"};
        tile.vertices=new[]{new Vector3(-3,-.6f,-3),new Vector3(-3,1,3),
            new Vector3(3,-1,3),new Vector3(3,.8f,-3),new Vector3(.5f,.65f,.2f)};
        tile.uv=new[]{new Vector2(.4f,.1f),new Vector2(.5f,.9f),new Vector2(.8f,.9f),
            new Vector2(.9f,.1f),new Vector2(.6f,.4f)};
        tile.uv2=new[]{Vector2.zero,Vector2.up,Vector2.one,Vector2.right,new Vector2(.3f,.4f)};
        tile.subMeshCount=2;
        tile.SetTriangles(new[]{0,1,4,1,2,4},0);
        tile.SetTriangles(new[]{2,3,4,3,0,4},1);
        tile.RecalculateNormals();
        var hull=new Mesh{name="Hull"};
        hull.vertices=new[]{new Vector3(-2,0,-2),new Vector3(2,0,-2),new Vector3(0,0,2),new Vector3(0,2,0)};
        hull.triangles=new[]{0,1,2,2,3,0,0,3,1,1,3,2};
        hull.RecalculateNormals();
        for(int i=0;i<7;i++){
            var go=new GameObject("Target "+i){layer=21+i};
            go.transform.SetParent(client.transform,false);
            if(i==0){
                go.transform.position=new Vector3(-4,-1,-4);
                go.AddComponent<TerrainCollider>().terrainData=terrain;
                continue;
            }
            go.transform.rotation=Quaternion.Euler(13,33,-14);
            go.transform.localScale=new Vector3(i==2?-1.2f:1.2f,.9f,1.1f);
            if(i<=3){
                var mc=go.AddComponent<MeshCollider>();
                mc.convex=i==3;
                mc.sharedMesh=i==3?hull:tile;
            }else if(i==4)go.AddComponent<BoxCollider>().size=new Vector3(4,1,5);
            else if(i==5)go.AddComponent<SphereCollider>().radius=2;
            else{
                var capsule=go.AddComponent<CapsuleCollider>();
                capsule.direction=2;capsule.radius=1.1f;capsule.height=4;
            }
        }
        return new UnityEngine.Object[]{terrain,tile,hull};
    }

    void Check(bool condition,string label)
    {
        if(!condition)throw new Exception(label);
        checks++;
    }
    void Add(float value){samples[count++]=value;}
    void Add3(Vector3 value){Add(value.x);Add(value.y);Add(value.z);}
    void Add2(Vector2 value){Add(value.x);Add(value.y);}

    void Start()
    {
        bool backfaces=Physics.queriesHitBackfaces;
        try{
            Physics.SyncTransforms();
            var scene=gameObject.scene.GetPhysicsScene();
            var buffer=new RaycastHit[3];
            for(int group=0;group<7;group++){
                int layer=1<<(21+group);
                var target=transform.GetChild(group).GetComponent<Collider>();
                int found=0;
                for(int i=0;i<36;i++){
                    bool reverse=i>=28;
                    Physics.queriesHitBackfaces=i>=32;
                    float u=((i*17+9)%37-18)*.089f;
                    float w=((i*11+3)%41-20)*.084f;
                    var start=new Vector3(u,reverse?-5:5,w);
                    var dir=new Vector3(u*.043f,reverse?1:-1,w*.051f)*(i%3==0?.113f:2.172f);
                    bool ok=Physics.Raycast(start,dir,out var hit,20,layer);
                    Add(ok?1:0);
                    int n=Physics.RaycastNonAlloc(start,dir,buffer,20,layer);
                    Check(n==(ok?1:0),"NonAlloc");
                    var hits=Physics.RaycastAll(start,dir,20,layer);
                    Check(hits.Length==n,"RaycastAll");
                    Check(scene.Raycast(start,dir,out var sceneHit,20,layer)==ok,"Scene");
                    Check(Physics.Linecast(start,start+dir.normalized*20,layer)==ok,"Line");
                    if(!ok)continue;
                    found++;
                    Check(hit.collider==target&&hit.transform==target.transform&&hit.rigidbody==null,"Identity");
                    Check(Vector3.Distance(buffer[0].point,hit.point)<.0001f&&
                        Vector3.Distance(sceneHit.point,hit.point)<.0001f&&
                        Vector3.Distance(hits[0].point,hit.point)<.0001f,"Consistent position");
                    Add3(hit.point);Add3(hit.normal);Add(hit.distance);Add(hit.triangleIndex);
                    Add3(hit.barycentricCoordinate);Add2(hit.textureCoord);Add2(hit.textureCoord2);
                    hit.barycentricCoordinate=new Vector3(.16f,.25f,.59f);
                    Add3(hit.barycentricCoordinate);Add2(hit.textureCoord);Add2(hit.textureCoord2);
                    Add(target.Raycast(new Ray(start,dir),out var single,20)?single.distance:-1);
                }
                Check(found>0,"Empty group "+group);
            }
            complete=true;
        }catch(Exception e){failure=e.Message;}
        finally{Physics.queriesHitBackfaces=backfaces;}
    }
}
