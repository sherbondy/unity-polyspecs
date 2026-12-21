using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

// Trace a runtime mesh generator through the Unity player and Lens Studio.
// Each phase observes the mesh also assigned to the live renderer.
public sealed class GeometryTrial : MonoBehaviour
{
    public MeshFilter output;
    public int count,phase,checks;
    public float[] samples=new float[8192];
    public int[] phaseChecks=new int[32],phaseValues=new int[32];
    public bool complete;
    [NonSerialized] public string failure;
    Mesh tile,blank,target,quad;
    CombineInstance left,right;
    void Read(float n){samples[count++]=n;}
    void Vector(Vector3 p){Read(p.x);Read(p.y);Read(p.z);}
    void Four(Vector4 p){Vector(p);Read(p.w);}
    void Check(bool ok){
        if(!ok)throw new Exception("Geometry check "+checks+" at "+phase);
        checks++;
    }
    Mesh Make(bool full){
        var m=new Mesh();
        var vertices=new[]{new Vector3(-12,-3,-1),Vector3.zero,new Vector3(2,0,0),new Vector3(0,2,0),
            new Vector3(4,4,0),new Vector3(2,3,1),new Vector3(1,4,1),new Vector3(20,20,20)};
        m.vertices=vertices;
        m.subMeshCount=2;
        m.SetIndices(new[]{3,1,2},MeshTopology.Triangles,0);
        m.SetIndices(new[]{6,2,4},MeshTopology.Triangles,1);
        if(!full)return m;
        var normal=new Vector3[8];
        var tangent=new Vector4[8];
        var uv=new Vector2[8];
        var data=new Vector4[8];
        var colors=new Color32[8];
        for(int i=0;i<vertices.Length;i++){
            var p=vertices[i];
            normal[i]=new Vector3(.8f,.6f,0);
            tangent[i]=new Vector4(-.6f,.8f,0,-1);
            uv[i]=new Vector2(p.x*.5f,p.y*.5f);
            data[i]=new Vector4(p.x,p.y,30+i,5);
            colors[i]=new Color32((byte)(21*i),33,55,240);
        }
        m.normals=normal;m.tangents=tangent;m.colors32=colors;
        m.uv=uv;m.uv2=uv;m.uv3=uv;m.uv4=uv;m.SetUVs(7,data);
        return m;
    }
    void Snapshot(Mesh m,int vertices,int parts){
        output.sharedMesh=m;
        Check(output.sharedMesh==m);
        Check(m.vertexCount==vertices);
        Check(m.subMeshCount==parts);
        Read(m.vertexCount);Read(m.subMeshCount);Read((int)m.indexFormat);
        Vector(m.bounds.min);Vector(m.bounds.max);
        for(int i=0;i<m.subMeshCount;i++){
            SubMeshDescriptor p=m.GetSubMesh(i);
            Read(p.indexStart);Read(p.indexCount);Read(p.vertexCount);
            Read(p.firstVertex);Read(p.baseVertex);Read((int)p.topology);
            Vector(p.bounds.min);Vector(p.bounds.max);
            var tri=m.GetIndices(i);
            Check(tri.Length==p.indexCount);
            for(int j=0;j<tri.Length;j++){
                int k=tri[j];
                Check(k>=0&&k<m.vertexCount);
                Read(k);
            }
        }
        var points=m.vertices;var normals=m.normals;var tangents=m.tangents;
        var colors=m.colors32;var channel=new List<Vector4>();
        for(int i=0;i<points.Length;i++){
            Vector(points[i]);
            if(normals.Length>0)Vector(normals[i]);
            if(tangents.Length>0)Four(tangents[i]);
            if(colors.Length>0){
                var c=colors[i];Read(c.r);Read(c.g);Read(c.b);Read(c.a);
            }
        }
        for(int i=0;i<8;i++){
            m.GetUVs(i,channel);
            Check(channel.Count==0||channel.Count==vertices);
            Read(channel.Count);
            for(int j=0;j<channel.Count;j++)Four(channel[j]);
        }
    }
    void Rebuild(int step){
        switch(step){
            case 0:{
                tile=Make(true);blank=Make(false);quad=Make(false);
                quad.subMeshCount=1;
                quad.SetIndices(new[]{1,2,3,4},MeshTopology.Quads,0);
                target=new Mesh();target.indexFormat=IndexFormat.UInt32;
                var z=default(CombineInstance);
                Check(z.mesh==null&&z.subMeshIndex==0);
                Check(z.transform==Matrix4x4.zero);
                Four(z.lightmapScaleOffset);Four(z.realtimeLightmapScaleOffset);
                left=new CombineInstance{mesh=tile,subMeshIndex=0,transform=Matrix4x4.TRS(
                    new Vector3(1,2,3),Quaternion.identity,new Vector3(3,4,2)),
                    lightmapScaleOffset=new Vector4(4,3,.4f,.5f),realtimeLightmapScaleOffset=new Vector4(.5f,2,.7f,.8f)};
                right=left;right.transform=Matrix4x4.Scale(new Vector3(-2,3,1));right.subMeshIndex=1;
                right.lightmapScaleOffset=Vector4.zero;right.realtimeLightmapScaleOffset=Vector4.zero;
                Check(left.mesh==tile&&right.mesh==tile&&left.subMeshIndex==0);
                Check(right.subMeshIndex==1&&left.transform.m00==3);
                Four(left.lightmapScaleOffset);Four(right.realtimeLightmapScaleOffset);
                target.CombineMeshes(new[]{left,right},false,true,true);
                Snapshot(target,8,2);
                break;
            }
            case 1:
                target.CombineMeshes(new[]{left,right});
                Snapshot(target,8,1);
                break;
            case 2:
                target.CombineMeshes(new[]{right,left},false,false);
                Snapshot(target,8,2);
                break;
            case 3:{
                var missing=new CombineInstance{mesh=blank,transform=Matrix4x4.identity,lightmapScaleOffset=Vector4.one};
                target.CombineMeshes(new[]{missing,left},true,true,true);
                Snapshot(target,6,1);
                break;
            }
            case 4:{
                var item=new CombineInstance{mesh=quad,transform=Matrix4x4.identity};
                target.CombineMeshes(new[]{left,item},false);
                Snapshot(target,7,2);
                break;
            }
            case 5:{
                var item=new CombineInstance{mesh=quad,transform=Matrix4x4.identity};
                var data=new CombineInstance[3];
                data[0]=item;data[1]=item;data[2]=item;
                data[1].transform=Matrix4x4.Translate(new Vector3(2,3,0));
                data[2].transform=Matrix4x4.Translate(new Vector3(-3,-2,0));
                Check(data[0].transform==Matrix4x4.identity);
                target.CombineMeshes(data);
                Snapshot(target,12,1);
                break;
            }
            case 6:
                target.CombineMeshes(new[]{left,right},false,true,true);
                target.OptimizeIndexBuffers();
                Snapshot(target,8,2);
                break;
            case 7:
                target.OptimizeReorderVertexBuffer();
                Snapshot(target,6,2);
                break;
            case 8:
                tile.Optimize();
                Snapshot(tile,5,2);
                break;
            case 9:{
                var surface=new Mesh();
                surface.vertices=new[]{Vector3.zero,Vector3.right*2,Vector3.up*3,Vector3.forward*2};
                surface.triangles=new[]{0,1,2,0,1,3};
                var uv=new[]{Vector2.zero,Vector2.right,Vector2.up,Vector2.down*2};
                surface.uv=uv;
                for(int i=0;i<uv.Length;i++)uv[i]*=.25f;
                surface.uv2=uv;surface.uv3=uv;surface.SetUVs(7,uv);
                Read(surface.GetUVDistributionMetric(0));
                surface.RecalculateUVDistributionMetric(0);
                Read(surface.GetUVDistributionMetric(0));Read(surface.GetUVDistributionMetric(1));
                var thresholds=new[]{0f,.1f,.5f,.51f,1f,1.1f,10f};
                for(int k=0;k<thresholds.Length;k++){
                    surface.RecalculateUVDistributionMetrics(thresholds[k]);
                    for(int i=0;i<2;i++)Read(surface.GetUVDistributionMetric(i));
                    Check(surface.GetUVDistributionMetric(0)>0);
                }
                Snapshot(surface,4,1);
                break;
            }
            case 10:
                target.CombineMeshes(new CombineInstance[0],false);
                Snapshot(target,0,0);
                target.CombineMeshes(new CombineInstance[0]);
                Snapshot(target,0,1);
                break;
            case 11:{
                var rotated=left;
                rotated.transform=Matrix4x4.TRS(Vector3.one,Quaternion.Euler(0,0,90),new Vector3(1,.5f,2));
                target.CombineMeshes(new[]{rotated,right,left},false,true,true);
                Snapshot(target,9,3);
                break;
            }
            case 12:{
                // Runtime batching scripts frequently filter by tag before
                // grouping renderers according to their atlas and UV ranges.
                var tag=TagHandle.GetExistingTag("Player");
                var visible=output.GetComponent<MeshRenderer>();
                Check(output.CompareTag(default(TagHandle))&&!visible.CompareTag(tag));
                visible.tag="Player";
                Check(output.gameObject.CompareTag(tag)&&output.CompareTag("Player"));
                Check(tag.ToString()==output.tag);
                var list=new List<GameObject>{gameObject};
                GameObject.FindGameObjectsWithTag("Player",list);
                Check(list.Count==1&&list[0]==output.gameObject);
                foreach(int id in new[]{0,15,-1,32768,65534}){
                    visible.lightmapIndex=id;
                    visible.realtimeLightmapIndex=id==15?0:6;
                    Read(visible.lightmapIndex);
                    Read(visible.realtimeLightmapIndex);
                }
                visible.lightmapIndex=-1;
                visible.realtimeLightmapIndex=-1;
                visible.lightmapScaleOffset=new Vector4(.5f,.25f,.5f,.25f);
                visible.realtimeLightmapScaleOffset=new Vector4(.125f,.25f,.5f,.75f);
                var c=left;
                c.lightmapScaleOffset=visible.lightmapScaleOffset;
                c.realtimeLightmapScaleOffset=visible.realtimeLightmapScaleOffset;
                target.CombineMeshes(new[]{c,right},false,true,true);
                Snapshot(target,6,2);
                break;
            }
            case 13:{
                foreach(float f in new[]{0f,.0000000298023223876953125f,-.0000000298023223876953125f,
                    .00006103515625f,.5f,.99951171875f,1.00048828125f,-1.00048828125f,1.00146484375f,
                    16.0078125f,42.5f,-.03f,65504f,-65519f}){
                    ushort bits=Mathf.FloatToHalf(f);
                    Read(bits);
                    Read(Mathf.HalfToFloat(bits));
                    Check(Mathf.FloatToHalf(Mathf.HalfToFloat(bits))==bits);
                }
                break;
            }
        }
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            Rebuild(phase);
            phaseChecks[phase]=checks;phaseValues[phase]=count;
            complete=++phase==14;
        }catch(Exception ex){failure=ex.ToString();Debug.LogError(failure);}
    }
}
