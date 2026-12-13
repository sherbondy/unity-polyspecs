using System;
using System.Collections.Generic;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.XR.Hands;
using Object=UnityEngine.Object;

namespace PolySpecs.XR.Editor
{
    public static partial class VisualSetup
    {
        /// <summary>Add both articulated hand meshes to the scene's PolyHands rig.</summary>
        [MenuItem("Tools/PolySpecs/XR/Add hand meshes",false,27)]
        public static void InstallSkins()
        {
            XrSetup.AddRig();
            var provider=Selection.activeGameObject.GetComponent<PolyHands>();
            InstallSkin(provider,Handedness.Left);
            InstallSkin(provider,Handedness.Right);
            AssetDatabase.SaveAssets();
        }

        /// <summary>Install an original skinned glove, XR Hand Tracking Events, XR Hand Skeleton Driver
        /// and XR Hand Mesh Controller. The scene volume and uniform tracking origin scale set its size.
        /// Repeated calls reuse the existing controller. Supply a project material and an existing asset
        /// folder to customize the result.</summary>
        public static XRHandMeshController InstallSkin(PolyHands provider,Handedness side,Material material=null,string directory=null)
        {
            if(!provider||EditorUtility.IsPersistent(provider)||!provider.gameObject.scene.isLoaded||
                side!=Handedness.Left&&side!=Handedness.Right)
                throw new ArgumentException("Choose a scene rig and a left or right hand.");
            var scene=provider.gameObject.scene;
            var origin=provider.trackingOrigin;
            if(origin&&origin.gameObject.scene!=scene)throw new ArgumentException("Keep the tracking origin and rig in the same scene.");
            var label=side+" XR Hands mesh";
            var parent=origin?origin:provider.transform;
            if(!origin&&!parent.localToWorldMatrix.isIdentity)parent=null;
            foreach(var item in Object.FindObjectsByType<XRHandMeshController>(FindObjectsInactive.Include,FindObjectsSortMode.None))
                if(item.gameObject.scene==scene&&item.transform.parent==parent&&item.name==label
                   &&item.handTrackingEvents&&item.handTrackingEvents.handedness==side)return item;

            var scale=origin?origin.lossyScale:Vector3.one;
            if(!(scale.x>0&&Mathf.Approximately(scale.x,scale.y)&&Mathf.Approximately(scale.x,scale.z)))
                throw new ArgumentException("Hand rigs need a positive uniform tracking origin scale.");
            float units=1/scale.x;
            foreach(var v in Object.FindObjectsByType<PolyVolume>(FindObjectsSortMode.None))
                if(v.gameObject.scene==scene&&v.enabled){units*=100/Mathf.Max(.1f,v.centimetersPerUnit);break;}
            if(string.IsNullOrEmpty(directory)){
                directory="Assets/PolySpecs Hands";
                if(!AssetDatabase.IsValidFolder(directory))AssetDatabase.CreateFolder("Assets","PolySpecs Hands");
            }
            if(!(directory=="Assets"||directory.StartsWith("Assets/",StringComparison.Ordinal))||
                !AssetDatabase.IsValidFolder(directory))throw new ArgumentException("Choose a folder in Assets.");
            string PathFor(string suffix)=>AssetDatabase.GenerateUniqueAssetPath(directory+"/"+side+" hand"+suffix);
            bool left=side==Handedness.Left;
            var frame=new Pose[SpecsHands.JointCount];
            HandFrames.Sample(frame,left);
            var bones=new Transform[frame.Length];
            var bind=new Matrix4x4[frame.Length];
            var references=new List<JointToTransformReference>(frame.Length);
            var mount=Group(label,parent);
            if(mount.gameObject.scene!=scene)Undo.MoveGameObjectToScene(mount.gameObject,scene,"Create hand mesh");
            var model=Group(side+" glove",mount);
            for(int i=0;i<frame.Length;i++){
                int p=i==1||i==2||i%5==1?0:i-1;
                var id=XRHandJointIDUtility.FromIndex(i);
                var t=bones[i]=Group(id.ToString(),p<0?mount:bones[p]);
                var basis=p<0?Pose.identity:frame[p];
                var inverse=Quaternion.Inverse(basis.rotation);
                t.SetLocalPositionAndRotation((inverse*(frame[i].position-basis.position))*units,inverse*frame[i].rotation);
                bind[i]=t.worldToLocalMatrix*model.localToWorldMatrix;
                references.Add(new JointToTransformReference{xrHandJointID=id,jointTransform=t});
            }
            var mesh=new HandSurface().Build(frame,left,units,bind);
            AssetDatabase.CreateAsset(mesh,PathFor(".asset"));
            if(!material){
                var shader=Shader.Find("Universal Render Pipeline/Lit")??Shader.Find("Standard");
                material=new Material(shader){name=side+" hand",
                    color=left?new Color32(67,144,190,255):new Color32(44,165,138,255)};
                if(material.HasProperty("_Smoothness"))material.SetFloat("_Smoothness",.34f);
                AssetDatabase.CreateAsset(material,PathFor(".mat"));
            }
            var renderer=Undo.AddComponent<SkinnedMeshRenderer>(model.gameObject);
            renderer.enabled=false;
            renderer.sharedMesh=mesh;renderer.sharedMaterial=material;
            renderer.bones=bones;renderer.rootBone=bones[0];
            renderer.updateWhenOffscreen=true;renderer.quality=SkinQuality.Bone4;
            renderer.shadowCastingMode=ShadowCastingMode.Off;renderer.receiveShadows=false;
            renderer.lightProbeUsage=LightProbeUsage.Off;
            renderer.reflectionProbeUsage=ReflectionProbeUsage.Off;
            var events=Undo.AddComponent<XRHandTrackingEvents>(mount.gameObject);
            events.handedness=side;// Dynamic updates also drive a rig in headless Play Mode, where no
            // graphics callback may run. Both overlays use the same frame.
            events.updateType=XRHandTrackingEvents.UpdateTypes.Dynamic;
            var driver=Undo.AddComponent<XRHandSkeletonDriver>(mount.gameObject);
            driver.handTrackingEvents=events;driver.rootTransform=bones[0];
            driver.jointTransformReferences=references;
            driver.InitializeFromSerializedReferences();
            var controller=Undo.AddComponent<XRHandMeshController>(mount.gameObject);
            controller.handTrackingEvents=events;controller.handMeshRenderer=renderer;
            controller.showMeshWhenTrackingIsAcquired=true;controller.hideMeshWhenTrackingIsLost=true;
            EditorUtility.SetDirty(renderer);EditorUtility.SetDirty(driver);
            EditorUtility.SetDirty(controller);EditorUtility.SetDirty(events);
            return controller;
        }
    }
}
