using System;
using System.Linq;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using Object=UnityEngine.Object;

var original=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Directory.GetParent(Application.dataPath).Name!="ClothLab"||
   Application.isPlaying||SceneManager.sceneCount!=1||original.isDirty||EditorApplication.isCompiling)
    throw new InvalidOperationException("Use the clean cloth test project.");
if(string.IsNullOrEmpty(original.path))throw new InvalidOperationException("Open a saved, empty scene first.");
var root=Path.GetFullPath("Builds/ClothPlayer-"+Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(root);
var target="Assets/ClothTests/Sheets.unity";
var meshPath="Assets/ClothTests/Weave.asset";
var test=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(test);
try{
    var mesh=AssetDatabase.LoadAssetAtPath<Mesh>(meshPath);
    if(mesh==null){
        mesh=new Mesh{name="Pin grid"};
        int w=12,h=10;
        var vertices=new Vector3[(w+1)*(h+1)];
        var uv=new Vector2[vertices.Length];
        var bones=new BoneWeight[vertices.Length];
        int[] triangles=new int[w*h*6];
        int index=0;
        for(int y=0;y<=h;y++)for(int x=0;x<=w;x++){
            int k=(w+1)*y+x;
            vertices[k]=new Vector3(.07f*(x-w*.5f),.07f*(h*.5f-y),0);
            bones[k]=new BoneWeight{weight0=1f,boneIndex0=0};
            uv[k]=new Vector2(x/(float)w,1-y/(float)h);
            if(x<w&&y<h){
                triangles[index++]=k;triangles[index++]=k+1;triangles[index++]=k+w+1;
                triangles[index++]=k+w+1;triangles[index++]=k+1;triangles[index++]=k+w+2;
            }
        }
        mesh.vertices=vertices;mesh.triangles=triangles;mesh.uv=uv;
        mesh.bindposes=new[]{Matrix4x4.identity};mesh.boneWeights=bones;
        mesh.RecalculateNormals();mesh.RecalculateBounds();
        AssetDatabase.CreateAsset(mesh,meshPath);
    }
    var viewer=new GameObject("Reference viewer").AddComponent<Camera>();
    viewer.orthographic=true;viewer.orthographicSize=1.9f;
    viewer.transform.position=new Vector3(0,0,-5);
    viewer.tag="MainCamera";
    const int count=6;
    var sheets=new Cloth[count];
    var motions=new ClothMotion[count];
    var skins=new SkinnedMeshRenderer[count];
    var settings=new int[count];
    for(int i=0;i<count;i++){
        var obj=new GameObject("Sheet "+i);
        obj.transform.position=new Vector3((i%3-1)*1.2f,.65f-(i/3)*1.3f,0f);
        var bone=new GameObject("Frame").transform;
        bone.SetParent(obj.transform,false);
        var skin=skins[i]=obj.AddComponent<SkinnedMeshRenderer>();
        skin.sharedMesh=mesh;skin.bones=new[]{bone};skin.rootBone=bone;
        skin.sharedMaterial=AssetDatabase.GetBuiltinExtraResource<Material>("Default-Material.mat");skin.updateWhenOffscreen=true;
        var motion=motions[i]=obj.AddComponent<ClothMotion>();
        motion.variant=i;
        var first=motion.first=new GameObject("Follower").transform;
        first.SetParent(obj.transform,false);
        if(i==2||i==3||i==5){
            motion.second=new GameObject("Return").transform;
            motion.second.SetParent(obj.transform,false);
        }
        motion.SetPose(0);
        var c=sheets[i]=obj.AddComponent<Cloth>();
        var data=c.coefficients;
        var rest=c.vertices;
        if(data.Length!=mesh.vertexCount||rest.Length!=data.Length)throw new InvalidOperationException("Unexpected grid dimensions");
        for(int j=0;j<data.Length;j++){
            data[j].maxDistance=rest[j].y>.34f?0f:i==5?.22f:.95f;
            data[j].collisionSphereDistance=float.MaxValue;
        }
        c.coefficients=data;
        settings[i]=data.Count(v=>v.maxDistance==0f);
        if(settings[i]!=13)throw new InvalidOperationException("Pins "+settings[i]);
        c.useGravity=true;c.randomAcceleration=Vector3.zero;c.sleepThreshold=0;
        if(i!=4){
            c.externalAcceleration=i==0?new Vector3(1f,0,3.5f):new Vector3(0f,0f,1f);
            c.bendingStiffness=.18f;c.stretchingStiffness=.95f;
            c.damping=.11f;c.friction=.25f;
            c.useTethers=true;c.clothSolverFrequency=120;c.stiffnessFrequency=60;
        }
        if(i==3){
            var a=first.gameObject.AddComponent<SphereCollider>();
            a.radius=.09f;
            var b=motion.second.gameObject.AddComponent<SphereCollider>();
            b.radius=.06f;
            c.sphereColliders=new[]{new ClothSphereColliderPair(a,b)};
        }else if(i!=0&&i!=4){
            var a=first.gameObject.AddComponent<CapsuleCollider>();
            a.direction=1;a.radius=.083f;a.height=.39f;
            if(motion.second){
                var b=motion.second.gameObject.AddComponent<CapsuleCollider>();
                b.direction=0;b.radius=.06f;b.height=.24f;
                c.capsuleColliders=new[]{a,b};
            }else c.capsuleColliders=new[]{a};
        }
        if(i==5){c.enableContinuousCollision=true;c.collisionMassScale=.25f;}
    }
    if(!EditorSceneManager.SaveScene(test,target))throw new IOException("Saving cloth trial failed.");
    var record=viewer.gameObject.AddComponent<ClothCapture>();
    record.sheets=sheets;record.skins=skins;record.motions=motions;
    var capture="Assets/ClothTests/UnityCapture.unity";
    if(!EditorSceneManager.SaveScene(test,capture))throw new IOException("Saving player scene failed.");
    SceneManager.SetActiveScene(original);
    EditorSceneManager.CloseScene(test,true);
    var build=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
        scenes=new[]{capture},target=BuildTarget.StandaloneOSX,options=BuildOptions.StrictMode,
        locationPathName=Path.Combine(root,"Fabric.app")
    });
    if(build.summary.result!=UnityEditor.Build.Reporting.BuildResult.Succeeded)
        throw new Exception(build.summary.result+" with "+build.summary.totalErrors+" errors");
    File.WriteAllText("Builds/latest-fabric.txt",root);
    return new{root,settings,build.summary.totalSize,build.summary.totalErrors,build.summary.totalWarnings};
}finally{
    if(test.IsValid()&&test.isLoaded){SceneManager.SetActiveScene(original);EditorSceneManager.CloseScene(test,true);}
}
