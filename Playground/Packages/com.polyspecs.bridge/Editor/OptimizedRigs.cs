using System;
using System.Collections.Generic;
using System.IO;
using Newtonsoft.Json.Linq;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using static PolySpecs.Editor.Format;
using Object=UnityEngine.Object;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        // Optimized FBX files store the binding skeleton in the Avatar.
        // Let Unity reconstruct the skeleton, including the *ordered* bone
        // array of each skin. Names alone are not unique binding identities.
        // The original hierarchy and all authored references remain intact.
        sealed class PrivateRig
        {
            public Animator source,expanded;
            public readonly Dictionary<Transform,int> slots=new Dictionary<Transform,int>();
            public readonly List<(Transform original,int index)> exposed=new List<(Transform,int)>();
            public readonly JArray joints=new JArray();
            public int Index(Transform bone)=>bone&&slots.TryGetValue(bone,out int i)?i:0;
        }
        readonly Dictionary<Animator,PrivateRig> skeletons=new Dictionary<Animator,PrivateRig>();
        readonly Dictionary<SkinnedMeshRenderer,(PrivateRig rig,SkinnedMeshRenderer copy)> packedSkins=
            new Dictionary<SkinnedMeshRenderer,(PrivateRig,SkinnedMeshRenderer)>();
        GameObject skeletonHolder;
        Scene skeletonScene;

        void RecoverHierarchy(Animator animator)
        {
            if(!Standalone||animator.hasTransformHierarchy||!animator.avatar||!animator.avatar.isValid||
                skeletons.ContainsKey(animator))return;
            try{
                if(!skeletonHolder){
                    skeletonScene=EditorSceneManager.NewPreviewScene();
                    skeletonHolder=new GameObject("Skin bindings"){hideFlags=HideFlags.HideAndDontSave};
                    skeletonHolder.SetActive(false);
                    SceneManager.MoveGameObjectToScene(skeletonHolder,skeletonScene);
                }
                // Capture associations before Unity reparents exposed
                // sockets. This also works for inactive prefab assets.
                var copy=Object.Instantiate(animator,skeletonHolder.transform,false);
                var originals=new Dictionary<Transform,Transform>();
                var renderers=new List<(SkinnedMeshRenderer source,SkinnedMeshRenderer target)>();
                void Map(Transform src,Transform dst){
                    if(src!=animator.transform&&src.GetComponent<Animator>())return;
                    if(src.childCount!=dst.childCount)
                        throw new InvalidDataException("The preview copy has a different hierarchy.");
                    originals.Add(dst,src);
                    if(src.TryGetComponent(out SkinnedMeshRenderer skin)&&skin.sharedMesh&&skin.bones.Length==0&&
                        skin.sharedMesh.bindposeCount>0&&dst.TryGetComponent(out SkinnedMeshRenderer target))
                        renderers.Add((skin,target));
                    for(int i=0;i<src.childCount;i++)Map(src.GetChild(i),dst.GetChild(i));
                }
                Map(animator.transform,copy.transform);
                AnimatorUtility.DeoptimizeTransformHierarchy(copy.gameObject);
                if(!copy.hasTransformHierarchy)throw new InvalidDataException("The Avatar did not provide a transform hierarchy.");
                var rig=new PrivateRig{source=animator,expanded=copy};
                // Slot one is the real Animator root. Other slots are
                // internal poses, never extra script-visible GameObjects.
                rig.slots.Add(copy.transform,1);
                void Record(Transform parent){
                    for(int i=0;i<parent.childCount;i++){
                        var t=parent.GetChild(i);
                        if(t.GetComponent<Animator>())continue;
                        int slot=rig.slots.Count+1;
                        rig.slots.Add(t,slot);
                        rig.joints.Add(new JArray(rig.Index(parent),t.name,V(t.localPosition),V(t.localRotation),V(t.localScale)));
                        // Preserve gameplay attachments below an exposed
                        // socket. The optimizer flattens its own exposed
                        // transforms directly beneath the Animator.
                        if(originals.TryGetValue(t,out var original)&&original.parent==animator.transform)
                            rig.exposed.Add((original,slot));
                        Record(t);
                    }
                }
                Record(copy.transform);
                if(rig.joints.Count==0)throw new InvalidDataException("The Avatar did not restore any joints.");
                skeletons.Add(animator,rig);
                foreach(var pair in renderers){
                    if(!pair.target||pair.target.sharedMesh!=pair.source.sharedMesh)continue;
                    packedSkins.Add(pair.source,(rig,pair.target));
                }
                // A shared controller is keyed by binding paths, independent
                // of prefab instance IDs or the number of exposed transforms.
                data["skeletons"]=true;
                scripts.RequireControllers();
            }
            catch(Exception e)when(e is UnityException||e is InvalidOperationException||e is InvalidDataException||
                e is ArgumentException){
                report.Warn("PS134",PathOf(animator.transform),"Cannot expand optimized bones. "+e.Message+
                    " Disable Optimize Game Objects on the imported model and export again.");
            }
        }

        Animator RigSource(Animator owner,JObject config)
        {
            if(!skeletons.TryGetValue(owner,out var rig))return owner;
            var sockets=new JArray();
            foreach(var (original,index) in rig.exposed){
                int id=Id(original);
                if(id!=0)sockets.Add(new JArray(index,id));
            }
            config["skeleton"]=new JObject{{"joints",rig.joints},{"sockets",sockets}};
            return rig.expanded;
        }
    }
}
