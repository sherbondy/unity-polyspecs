using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.XR.Hands;
using UnityEngine.SceneManagement;
using Object=UnityEngine.Object;

namespace PolySpecs.XR.Editor
{
    /// <summary>Installs lightweight, collider-free feedback for each tracked hand in the active scene.</summary>
    public static partial class VisualSetup
    {
        const string Art="Packages/com.polyspecs.xr/Runtime/Visuals/Art/";
        const string Action="Add SPECS pointer visuals";

        [MenuItem("Tools/PolySpecs/XR/Add pointer visuals",false,24)]
        public static void InstallAll()
        {
            var scene=SceneManager.GetActiveScene();
            foreach(var item in Object.FindObjectsByType<SpecsInteractor>(FindObjectsInactive.Include,FindObjectsSortMode.None))
                if(item.gameObject.scene==scene&&item.source!=SpatialSource.Touch)Install(item);
        }
        [MenuItem("Tools/PolySpecs/XR/Add hand skeletons",false,25)]
        public static void InstallSkeletons()
        {
            XrSetup.AddRig();
            var rig=Selection.activeGameObject.GetComponent<PolyHands>();
            InstallSkeleton(rig,Handedness.Left);InstallSkeleton(rig,Handedness.Right);
        }
        /// <summary>Build a 26-joint skeleton with wrist-to-finger chains and articulating palm links.</summary>
        public static SpecsHandVisual InstallSkeleton(PolyHands provider,Handedness side)
        {
            if(!provider||side!=Handedness.Left&&side!=Handedness.Right)throw new System.ArgumentException("Choose a rig and a left or right hand.");
            foreach(var found in provider.GetComponentsInChildren<SpecsHandVisual>(true))
                if(found.handedness==side)return found;
            string name=side==Handedness.Left?"Left":"Right";
            var mount=Group(name+" XR Hands skeleton",provider.transform);
            var hand=Undo.AddComponent<SpecsHandVisual>(mount.gameObject);
            hand.provider=provider;hand.handedness=side;hand.trackingOrigin=provider.trackingOrigin;
            hand.measured=Read<Material>(name+".mat");hand.inferred=Read<Material>("Press.mat");
            var line=Read<Material>(name+"Beam.mat");
            hand.joints=new Transform[26];hand.bones=new Transform[28];hand.markers=new Renderer[26];
            var markers=Group("Joint markers",mount);
            for(int i=0;i<26;i++){
                var spot=Part(markers,((HandJoint)i).ToString(),"Spot",hand.measured,6);
                hand.markers[i]=spot;hand.joints[i]=spot.transform;
                spot.gameObject.SetActive(false);
            }
            var links=Group("Finger chains",mount);
            for(int i=0;i<28;i++){
                string label=i<25?"To "+((HandJoint)(i+1)):"Palm link "+(i-24);
                hand.bones[i]=Part(links,label,"Beam",line,5).transform;
                hand.bones[i].gameObject.SetActive(false);
            }
            foreach(var v in provider.GetComponentsInChildren<SpecsPointerVisual>(true))
                if(v.interactor&&v.interactor.source==(side==Handedness.Left?SpatialSource.Left:SpatialSource.Right)){
                    Undo.RecordObject(v,Action);v.showFingertips=false;EditorUtility.SetDirty(v);
                }
            EditorUtility.SetDirty(hand);
            return hand;
        }
        static T Read<T>(string name) where T:Object
        {
            var result=AssetDatabase.LoadAssetAtPath<T>(Art+name);
            if(!result)throw new System.InvalidOperationException("Reinstall the PolySpecs XR package. Missing "+Art+name);
            return result;
        }
        static Transform Group(string label,Transform parent)
        {
            var go=new GameObject(label);
            Undo.RegisterCreatedObjectUndo(go,Action);
            Undo.SetTransformParent(go.transform,parent,Action);
            go.transform.SetLocalPositionAndRotation(Vector3.zero,Quaternion.identity);
            go.transform.localScale=Vector3.one;
            return go.transform;
        }
        static Renderer Part(Transform parent,string name,string mesh,Material paint,int order)
        {
            var root=Group(name,parent);
            var filter=Undo.AddComponent<MeshFilter>(root.gameObject);
            filter.sharedMesh=Read<Mesh>("Pointer"+mesh+".asset");
            var renderer=Undo.AddComponent<MeshRenderer>(root.gameObject);
            renderer.sharedMaterial=paint;renderer.sortingOrder=31000+order;
            renderer.shadowCastingMode=ShadowCastingMode.Off;renderer.receiveShadows=false;
            renderer.lightProbeUsage=LightProbeUsage.Off;
            renderer.reflectionProbeUsage=ReflectionProbeUsage.Off;
            EditorUtility.SetDirty(renderer);EditorUtility.SetDirty(filter);
            return renderer;
        }
        /// <summary>Return the existing visual for this pointer, or install a new one. Safe to run repeatedly.</summary>
        public static SpecsPointerVisual Install(SpecsInteractor item)
        {
            if(!item||EditorUtility.IsPersistent(item))throw new System.ArgumentException("Choose a scene interactor.");
            foreach(var existing in Object.FindObjectsByType<SpecsPointerVisual>(FindObjectsInactive.Include,FindObjectsSortMode.None))
                if(existing.interactor==item)return existing;
            var name=item.source.ToString();
            var go=Group(name+" feedback",item.transform.parent);
            var v=Undo.AddComponent<SpecsPointerVisual>(go.gameObject);
            v.interactor=item;
            string hand=item.source==SpatialSource.Left?"Left":"Right";
            v.idle=Read<Material>(hand+".mat");v.rayIdle=Read<Material>(hand+"Beam.mat");
            v.hover=Read<Material>("Hover.mat");v.rayHover=Read<Material>("HoverBeam.mat");
            v.pressed=Read<Material>("Press.mat");v.rayPressed=Read<Material>("PressBeam.mat");
            v.art=Group("Tracked",go);
            v.shaft=Part(v.art,"Aim","Beam",v.rayIdle,0);
            v.beam=v.shaft.transform;
            v.reticle=Group("Reticle",v.art);
            Part(v.reticle,"Contrast","Edge",Read<Material>("Edge.mat"),1);
            v.ring=Part(v.reticle,"Halo","Ring",v.idle,2);
            v.core=Part(v.reticle,"Center","Spot",v.hover,3);
            v.dot=v.core.transform;
            v.index=Part(v.art,"Index","Spot",v.idle,4).transform;
            v.thumb=Part(v.art,"Thumb","Spot",v.idle,4).transform;
            v.art.gameObject.SetActive(false);
            EditorUtility.SetDirty(v);
            return v;
        }
    }
}
