// Run with Unity Pipeline once when updating the embedded XR package art.
// Existing assets are edited in place to preserve scene and prefab references.
using UnityEditor;
using UnityEngine;
using System.Collections.Generic;
const string dir="Packages/com.polyspecs.xr/Runtime/Visuals/Art/";
var shader=Shader.Find("PolySpecs/Unlit Pointer");
if(!shader||ShaderUtil.ShaderHasError(shader))throw new System.Exception("Import or repair UnlitPointer.shader first.");
void Model(string id,int segments,float start,float end,float depth)
{
    string path=dir+id+".asset";
    Mesh mesh=AssetDatabase.LoadAssetAtPath<Mesh>(path);
    bool make=!mesh;
    if(make)mesh=new Mesh{name=id};
    mesh.Clear();
    var vertices=new List<Vector3>();
    var tris=new List<int>();
    for(int i=0;i<segments;i++){
        float a=i*2*Mathf.PI/segments;
        var d=new Vector3(Mathf.Cos(a),Mathf.Sin(a),0);
        vertices.Add(d*start);
        vertices.Add(d*end+Vector3.forward*depth);
        int j=i*2,k=(j+2)%(segments*2);
        if(depth==0){
            // Face the viewer on the negative Z axis.
            if(start>0)tris.AddRange(new[]{j,k,k+1});
            tris.AddRange(new[]{j,k+1,j+1});
        }else tris.AddRange(new[]{j,k,k+1,j,k+1,j+1});
    }
    mesh.SetVertices(vertices);mesh.SetTriangles(tris,0);mesh.RecalculateNormals();mesh.RecalculateBounds();
    if(make)AssetDatabase.CreateAsset(mesh,path);else EditorUtility.SetDirty(mesh);
}
Model("PointerRing",48,.395f,.5f,0);
Model("PointerEdge",48,.365f,.54f,0);
Model("PointerSpot",32,0,.5f,0);
Model("PointerBeam",8,.27f,.5f,1);
void Tint(string id,string hex)
{
    string path=dir+id+".mat";
    var mat=AssetDatabase.LoadAssetAtPath<Material>(path);
    bool make=!mat;
    if(make)mat=new Material(shader){name=id};
    if(!ColorUtility.TryParseHtmlString("#"+hex,out var tint))throw new System.Exception(id);
    mat.shader=shader;mat.color=tint;
    if(make)AssetDatabase.CreateAsset(mat,path);else EditorUtility.SetDirty(mat);
}
Tint("Left","80CFFF");Tint("Right","69FFCB");
Tint("LeftBeam","76C7FF98");Tint("RightBeam","77FFCCA3");
Tint("Hover","FFFFFF");Tint("HoverBeam","E4FCFFCF");
Tint("Press","FFD150");Tint("PressBeam","FFD75DDD");
Tint("Edge","07142EA0");
AssetDatabase.SaveAssets();
return new {shader=shader.name,assets=AssetDatabase.FindAssets("",new[]{dir.TrimEnd('/')}).Length};
