// Run only in the private imported projects. Rebuild each actual source
// chain in isolation and ask Unity 2D Animation to solve deterministic poses.
using System;
using System.Linq;
using System.Collections.Generic;
using System.IO;
using Newtonsoft.Json;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.U2D.IK;
using PolySpecs.Editor;
using BuildOptions=PolySpecs.Editor.BuildOptions;

if(Application.isPlaying||SceneManager.sceneCount!=1||SceneManager.GetActiveScene().isDirty||
   EditorApplication.isCompiling||EditorUtility.scriptCompilationFailed)
    throw new InvalidOperationException("Use a clean, isolated project in Edit Mode.");
var original=SceneManager.GetActiveScene().path;
var dir=Path.GetFullPath("Builds/IK-"+Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(dir);
var reports=new List<object>();
try{
    foreach(var entry in EditorBuildSettings.scenes.Where(x=>x.enabled)){
        var source=EditorSceneManager.OpenScene(entry.path);
        var solvers=source.GetRootGameObjects().SelectMany(root=>root.GetComponentsInChildren<LimbSolver2D>(true))
            .Where(s=>s.GetChain(0).isValid).ToArray();
        if(solvers.Length==0)continue;
        var trial=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
        SceneManager.SetActiveScene(trial);
        try{
            var camera=new GameObject("Camera").AddComponent<Camera>();
            camera.tag="MainCamera";camera.transform.position=Vector3.back*2;
            var controller=new GameObject("Rig").AddComponent<IKManager2D>();
            controller.alwaysUpdate=true;
            var cases=new List<LimbSolver2D>();
            foreach(var src in solvers){
                var donor=src.GetChain(0);
                var group=new GameObject("Chain "+cases.Count);
                group.transform.SetParent(controller.transform,false);
                var parent=group.transform;
                var stack=new Stack<Transform>();
                for(var t=donor.effector;t;t=t.parent)stack.Push(t);
                while(stack.Count>0){
                    var t=stack.Pop();
                    var joint=new GameObject("Joint").transform;
                    joint.SetParent(parent,false);
                    joint.localPosition=t.localPosition;joint.localRotation=t.localRotation;joint.localScale=t.localScale;
                    parent=joint;
                }
                var target=new GameObject("Target").transform;
                target.SetParent(group.transform,false);
                target.SetPositionAndRotation(donor.target.position,donor.target.rotation);
                var s=group.AddComponent<LimbSolver2D>();
                var chain=s.GetChain(0);
                chain.effector=parent;chain.target=target;
                s.flip=src.flip;s.constrainRotation=src.constrainRotation;s.solveFromDefaultPose=src.solveFromDefaultPose;
                s.weight=src.weight;s.Initialize();
                if(!s.isValid)throw new InvalidOperationException("Invalid reference solver.");
                controller.AddSolver(s);
                cases.Add(s);
            }
            var folder=Path.Combine(dir,source.name);
            var opts=new BuildOptions{packageId="dev.polyspecs.tests.ik",includeAudio=false};
            var report=LensBuild.Build(folder,opts);
            if(report.Failed)return new{dir,report.issues};
            var refs=new List<object>();
            float[] V(Vector3 p)=>new[]{p.x,p.y,p.z};
            float[] Q(Quaternion q)=>new[]{q.x,q.y,q.z,q.w};
            foreach(var s in cases){
                var chain=s.GetChain(0);
                var rest=chain.transforms.Select(t=>t.localRotation).ToArray();
                var root=chain.rootTransform;
                var poses=new List<object>();
                var length=chain.lengths.Sum();
                for(int sample=0;sample<16;sample++){
                    for(int i=0;i<3;i++)chain.transforms[i].localRotation=rest[i];
                    var angle=sample*137.5f;
                    s.flip=(sample&1)==1;s.constrainRotation=(sample&2)==0;
                    s.solveFromDefaultPose=(sample&4)==0;
                    var weight=sample>=8?.36f:1;
                    var delta=Quaternion.Euler(0,0,angle)*Vector3.right*(length*(sample%4==0?1.35f:.47f+.115f*(sample%4)));
                    var target=chain.target;
                    target.SetPositionAndRotation(root.position+delta,Quaternion.Euler(0,0,-angle*.63f));
                    s.UpdateIK(weight);
                    poses.Add(new{weight,s.flip,s.constrainRotation,s.solveFromDefaultPose,goal=V(target.position),orientation=Q(target.rotation),
                        positions=chain.transforms.Select(t=>V(t.position)).ToArray(),rotations=chain.transforms.Select(t=>Q(t.localRotation)).ToArray()});
                }
                refs.Add(new{node=s.gameObject.name,rest=rest.Select(Q),poses});
            }
            // Freeze references before testing any other scene.
            File.WriteAllText(Path.Combine(folder,"reference.json"),JsonConvert.SerializeObject(refs));
            reports.Add(new{source.name,chains=solvers.Length,report.objects,report.packageBytes});
        }finally{
            SceneManager.SetActiveScene(source);EditorSceneManager.CloseScene(trial,true);
        }
    }
    File.WriteAllText("Builds/latest-ik.txt",dir);
    return new{dir,reports};
}finally{
    if(!string.IsNullOrEmpty(original))EditorSceneManager.OpenScene(original);
    else EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
}
