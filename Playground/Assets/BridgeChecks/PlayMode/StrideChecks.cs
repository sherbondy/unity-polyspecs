#if UNITY_EDITOR
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using NUnit.Framework;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;
using PolySpecs.Arcade;
using PolySpecs.XR;

namespace PolySpecs.Checks
{
    public sealed class StrideChecks
    {
        Scene scene;
        StrideSync game;
        Camera view;
        float previousStep;
        const float Step=1f/60;
        const string Location="Assets/PolySpecs Arcade/Stride Sync/Stride Sync.unity";

        [UnitySetUp] public IEnumerator Load()
        {
            previousStep=Time.captureDeltaTime;
            Time.captureDeltaTime=Step;
            SpatialInput.Reset();
            scene=EditorSceneManager.LoadSceneInPlayMode(Location,new LoadSceneParameters(LoadSceneMode.Additive));
            yield return null;yield return null;
            var roots=scene.GetRootGameObjects();
            game=roots.Select(o=>o.GetComponent<StrideSync>()).Single(g=>g);
            view=roots.Select(o=>o.GetComponent<Camera>()).Single(c=>c);
            foreach(var p in roots.SelectMany(o=>o.GetComponentsInChildren<SpecsInteractor>()))
                if(p.source==SpatialSource.Touch)p.enabled=false;
            Physics.SyncTransforms();
            yield return new WaitForSecondsRealtime(.16f);
        }

        [UnityTearDown] public IEnumerator Close()
        {
            Time.captureDeltaTime=previousStep;
            SpatialInput.Reset();
            SpecsHands.Lost(SpatialSource.Left);SpecsHands.Lost(SpatialSource.Right);
            if(scene.isLoaded)yield return SceneManager.UnloadSceneAsync(scene);
        }

        [System.Serializable] sealed class Motion
        {
            public int rate=60;
            public int[] bones={
                (int)HumanBodyBones.Hips,(int)HumanBodyBones.Head,(int)HumanBodyBones.LeftHand,
                (int)HumanBodyBones.RightHand,(int)HumanBodyBones.LeftFoot,(int)HumanBodyBones.RightFoot,
                (int)HumanBodyBones.LeftToes,(int)HumanBodyBones.RightToes,
                (int)HumanBodyBones.LeftUpperLeg,(int)HumanBodyBones.RightLowerLeg};
            public List<float> values=new List<float>();
            public List<float> sizes=new List<float>();
            public List<float> drift=new List<float>();
            public void Point(Vector3 p){values.Add(p.x);values.Add(p.y);values.Add(p.z);}
            public void Orientation(Quaternion q){values.Add(q.x);values.Add(q.y);values.Add(q.z);values.Add(q.w);}
            public void Pose(Transform t){Point(t.position);Orientation(t.rotation);}
        }

        [UnityTest] public IEnumerator RetargetMotion()
        {
            Assert.AreSame(game.mint.runtimeAnimatorController,game.amber.runtimeAnimatorController);
            var clip=game.mint.runtimeAnimatorController.animationClips.Single();
            Assert.IsTrue(clip.humanMotion&&clip.isLooping);
            Assert.AreNotSame(game.mint.avatar,game.amber.avatar);
            Assert.Greater(game.amber.humanScale-game.mint.humanScale,.1f);
            var reference=new Motion();
            foreach(var actor in new[]{game.mint,game.amber}){
                Assert.IsTrue(actor.isHuman&&actor.avatar.isValid&&actor.applyRootMotion);
                Assert.AreSame(actor.GetComponentInChildren<SkinnedMeshRenderer>().rootBone,actor.GetBoneTransform(HumanBodyBones.Hips));
                var driver=actor.GetComponent<StrideDriver>();
                int callbacks=driver?driver.frames:0;
                var begin=actor.transform.position;
                reference.sizes.Add(actor.humanScale);
                actor.speed=1;actor.Play("Stride",0,0);
                Vector3 plant=Vector3.zero;
                for(int i=0;i<=120;i++){
                    actor.Update(i==0?0:Step);
                    reference.Pose(actor.transform);
                    reference.Point(actor.deltaPosition);
                    reference.Orientation(actor.deltaRotation);
                    reference.Point(actor.velocity);
                    foreach(var key in reference.bones)reference.Pose(actor.GetBoneTransform((HumanBodyBones)key));
                    if(i==120)continue;
                    var foot=actor.GetBoneTransform(i%60<30?HumanBodyBones.LeftFoot:HumanBodyBones.RightFoot).position;
                    if(i%30==0){plant=foot;reference.drift.Add(0);}
                    int end=reference.drift.Count-1;
                    reference.drift[end]=Mathf.Max(reference.drift[end],Vector3.Distance(plant,foot));
                }
                actor.speed=0;
                if(driver)Assert.GreaterOrEqual(driver.frames-callbacks,120);
                float expected=StrideSync.Pace*2*actor.humanScale*actor.transform.localScale.x;
                Assert.AreEqual(expected,actor.transform.position.x-begin.x,.0002f);
                Assert.AreEqual(begin.y,actor.transform.position.y,.0002f);
                Assert.AreEqual(begin.z,actor.transform.position.z,.0002f);
            }
            Directory.CreateDirectory("Builds/Tests");
            File.WriteAllText("Builds/Tests/stride-reference.json",JsonUtility.ToJson(reference));
            Assert.Less(reference.drift.Max(),.001f,"The authored foot plant slipped in Unity");
            yield return null;
        }

        void Capture(string label)
        {
            var target=new RenderTexture(1440,1152,24);
            var previous=RenderTexture.active;
            var oldTarget=view.targetTexture;
            var pixels=new Texture2D(1440,1152,TextureFormat.RGB24,false);
            try{
                view.targetTexture=target;
                view.Render();
                RenderTexture.active=target;
                pixels.ReadPixels(new Rect(0,0,1440,1152),0,0);pixels.Apply();
                Directory.CreateDirectory("Builds/Tests");
                File.WriteAllBytes("Builds/Tests/stride-"+label+".png",pixels.EncodeToPNG());
            }finally{
                view.targetTexture=oldTarget;RenderTexture.active=previous;
                Object.Destroy(pixels);Object.Destroy(target);
            }
        }

        void Aim(int lane,bool down,bool poke)
        {
            var key=game.keys[lane];
            var normal=key.transform.forward;
            var slot=lane==0?SpatialSource.Left:SpatialSource.Right;
            var point=key.transform.position-normal*.052f;
            var tip=poke?point-normal*(down?0:.055f):new Vector3(-.36f,.09f,-1.69f);
            var joints=new Pose[SpecsHands.JointCount];
            for(int i=0;i<joints.Length;i++){
                float dz=i<2?-.11f:(i-2)%5<4?.02f*((i-2)%5-3):-.11f;
                joints[i]=new Pose(tip+normal*dz,Quaternion.identity);
            }
            SpecsHands.Submit(slot,joints);
            bool pinch=down&&!poke;
            SpatialInput.Submit(slot,SpatialMode.Ray,view.WorldToViewportPoint(point),
                new Ray(view.transform.position,point-view.transform.position),tip,Quaternion.identity,null,pinch,pinch?1:0);
        }

        IEnumerator Key(int id,bool poke,bool cancel=false)
        {
            var slot=id==0?SpatialSource.Left:SpatialSource.Right;
            for(int phase=0;phase<3;phase++){
                for(int f=0;f<4;f++){
                    Aim(id,phase==1,poke);
                    yield return null;
                }
                if(phase==0)Assert.Greater(game.keys[id].lift,0,"Hover on "+id);
                if(phase!=1)continue;
                Assert.Greater(game.keys[id].depth,0,"Press on "+id);
                if(cancel)break;
            }
            SpatialInput.Cancel(slot);SpecsHands.Lost(slot);
            yield return null;yield return null;
        }

        [UnityTest] public IEnumerator LaunchWithHands()
        {
            Capture("home");
            Assert.Greater(game.lead,.5f);
            yield return Key(0,false,true);
            Assert.IsFalse(game.mintMoving);
            yield return Key(0,false);
            Assert.IsTrue(game.mintMoving);
            for(int i=0;i<180&&game.elapsed<game.lead-.14f;i++)yield return null;
            Assert.IsTrue(game.window.activeSelf);
            yield return Key(1,true);
            Assert.IsTrue(game.amberMoving);
            for(int i=0;i<220;i++)yield return null;
            Capture("race");
            for(int i=0;i<500&&!game.complete;i++)yield return null;
            Assert.IsTrue(game.complete);
            Assert.LessOrEqual(game.gap,StrideSync.Window);
            Assert.IsTrue(game.won&&game.finish.activeSelf);
            Capture("win");
            yield return Key(2,true);
            Assert.IsFalse(game.mintMoving||game.amberMoving||game.complete||game.won);
            Assert.AreEqual(StrideSync.StartX,game.mint.transform.localPosition.x,.0001f);
            Assert.AreEqual(StrideSync.StartX,game.amber.transform.localPosition.x,.0001f);
        }
    }
}
#endif
