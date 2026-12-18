using System;
using System.IO;
using System.Text;
using System.Linq;
using System.Globalization;
using UnityEditor;
using UnityEditor.Animations;
using UnityEditor.SceneManagement;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.SceneManagement;
using Newtonsoft.Json;
using PolySpecs.Editor;

namespace PolySpecs.Checks.Editor
{
    public class BlendSpaceChecks
    {
        const BlendTreeType Compass=BlendTreeType.SimpleDirectional2D;
        const BlendTreeType Polar=BlendTreeType.FreeformDirectional2D;
        const BlendTreeType Cartesian=BlendTreeType.FreeformCartesian2D;

        // Each sheet has its own seed. Include layouts with an idle pose,
        // ones without it, repeated speeds, mirrored points and coincident keys.
        static Vector2 P(float x,float y)=>new Vector2(x,y);
        static readonly Vector2[] Stride={P(0,0),P(0,.75f),P(0,1.5f),P(.5f,0),P(2,0),P(0,-.35f),P(0,-1.8f),P(-1,0)};
        static readonly Vector2[][] Reference={
            new[]{P(0,0),P(1,0),P(0,1),P(-1,0),P(0,-1)},
            new[]{P(1.2f,.8f),P(-.5f,1.4f),P(.6f,-.9f),P(-.85f,-.15f),P(0,0)},
            new[]{P(1,0),P(0,1),P(-1,0),P(0,-1)},
            new[]{P(.5f,2),P(-.5f,-1),P(1f,-.7f)},
            new[]{P(0,0),P(.25f,1),P(1,.2f)},Stride,new[]{P(0,0),P(0,1)}
        };
        static readonly Vector2[][] Additional={
            new[]{P(-.6f,1.2f),P(-.25f,-.2f),P(1,0),P(.4f,.6f),P(.5f,-1)},
            new[]{P(2,1),P(-2,-1),P(0,0),P(-1,2),P(.5f,-1)},
            new[]{P(1,0),P(0,1)},new[]{P(-.5f,0),P(1,0)},
            new[]{P(-.6f,-.8f),P(.2f,-.8f),P(2,-.75f)},
            new[]{P(1,0),P(-1,0),P(0,1)},new[]{P(-1,0),P(0,0),P(1,0)},
            new[]{P(.1f,.75f)},
            new[]{P(0,0),P(3.8f,0),P(0,.5f),P(-.5f,-.5f),P(0,-2.8f)},Stride
        };
        static readonly Vector2[][] Boundaries={
            new[]{P(1,0),P(-1,0)},new[]{P(0,1),P(0,-1)},new[]{P(0,-1),P(0,1)},
            new[]{P(.5f,.5f),P(-1,-1)},new[]{P(-1,-1),P(.5f,.5f)},
            new[]{P(2,-1),P(-2,1),P(0,0)},new[]{P(0,0),P(-2,1),P(2,-1)},
            new[]{P(1,0),P(0,1),P(-1,0)},new[]{P(1,0),P(0,-1),P(-1,0)},
            new[]{P(0,0),P(.6f,.9f),P(-.6f,-.9f),P(-.4f,.1f)},
            new[]{P(0,0),P(.5f,0),P(1,0),P(0,1)},new[]{P(0,0),P(1,1),P(1,1)},
            new[]{P(0,0),P(0,0),P(-1,1)},new[]{P(.2f,.7f),P(.2f,.7f)},new[]{P(0,0)},
            new[]{P(1,0),P(2,0),P(0,1)},new[]{P(0,0),P(-1,0),P(0,1)}
        };
        static readonly Vector2[][] Radial={
            new[]{P(0,0),P(.5f,0),P(.52f,0),P(2,0)},
            new[]{P(0,0),P(.5f,0),P(.525f,0),P(2,0)},
            new[]{P(0,0),P(.006f,0),P(1,0)},new[]{P(0,0),P(.98f,0),P(1,0)},
            new[]{P(0,0),P(1,0),P(1.0205f,0)},new[]{P(0,0),P(.5f,1),P(1,2)},
            new[]{P(0,0),P(1,0),P(2,0),P(-1,0),P(-2,0)}
        };

        static string F(float value)=>value.ToString("R",CultureInfo.InvariantCulture);

        [Test]
        public void RecordWeightsAndTransforms()
        {
            var name="BlendSpace-"+Guid.NewGuid().ToString("N");
            var id=AssetDatabase.CreateFolder("Assets",name);
            var path="Assets/"+name;
            Assert.AreEqual(path,AssetDatabase.GUIDToAssetPath(id));
            var preview=EditorSceneManager.NewPreviewScene();
            var log=new StringBuilder();
            try{
                var actor=new GameObject("Player");
                SceneManager.MoveGameObjectToScene(actor,preview);
                var child=new GameObject("Node");
                child.transform.SetParent(actor.transform,false);
                var anim=actor.AddComponent<Animator>();
                anim.cullingMode=AnimatorCullingMode.AlwaysAnimate;
                AnimationClip Clip(int i){
                    var clip=new AnimationClip{name=i.ToString()};
                    AssetDatabase.CreateAsset(clip,path+"/"+i+".anim");
                    var property=EditorCurveBinding.FloatCurve("Node",typeof(Transform),"m_LocalPosition.x");
                    AnimationUtility.SetEditorCurve(clip,property,AnimationCurve.Constant(0,1,i+1));
                    var settings=AnimationUtility.GetAnimationClipSettings(clip);
                    settings.loopTime=true;settings.stopTime=1;
                    AnimationUtility.SetAnimationClipSettings(clip,settings);
                    return clip;
                }
                var clips=Enumerable.Range(0,8).Select(Clip).ToArray();
                var controller=AnimatorController.CreateAnimatorControllerAtPath(path+"/Map.controller");
                controller.AddParameter("X",AnimatorControllerParameterType.Float);
                controller.AddParameter("Y",AnimatorControllerParameterType.Float);
                var machine=controller.layers[0].stateMachine;
                var sheets=new[]{(627,Reference),(28731,Additional),(543,Boundaries),(3877,Radial)};
                int index=0;
                foreach(var (_,sheet) in sheets)
                foreach(var type in new[]{Compass,Cartesian,Polar})
                foreach(var points in sheet){
                    if((type==Compass&&points==Stride)||(sheet==Radial&&type!=Polar))continue;
                    var state=machine.AddState("Blend"+index++);
                    var tree=new BlendTree{name=state.name,blendType=type,blendParameter="X",
                        blendParameterY="Y",useAutomaticThresholds=false};
                    AssetDatabase.AddObjectToAsset(tree,controller);
                    for(int i=0;i<points.Length;i++)tree.AddChild(clips[i],points[i]);
                    state.motion=tree;
                }
                anim.runtimeAnimatorController=controller;
                log.AppendLine(Application.unityVersion);
                index=0;
                var grid=new[]{0f,.25f,-.25f,.5f,-.5f,.85f,1f,1.3f,-1f,-1.45f};
                foreach(var (seed,sheet) in sheets){
                    var random=new System.Random(seed);
                    foreach(var type in new[]{Compass,Cartesian,Polar})
                    foreach(var points in sheet){
                        if((type==Compass&&points==Stride)||(sheet==Radial&&type!=Polar))continue;
                        var stateName="Blend"+index++;
                        anim.Play(stateName,0,0);anim.Update(0);
                        Assert.IsTrue(anim.GetCurrentAnimatorStateInfo(0).IsName(stateName));
                        // Export the normal SDK neighbour indices separately. Unity
                        // supplies every comparison weight and the actual position.
                        log.AppendLine(JsonConvert.SerializeObject(new {
                            seed,type=type.ToString(),points=points.Select(p=>new[]{p.x,p.y}),
                            neighbors=type==Compass?null:BlendNeighborhood.Build(points,type==Polar)
                        }));
                        void Probe(Vector2 input){
                            anim.SetFloat("X",input.x);anim.SetFloat("Y",input.y);
                            anim.Update(0);
                            var weights=new float[points.Length];
                            foreach(var ci in anim.GetCurrentAnimatorClipInfo(0))
                                weights[int.Parse(ci.clip.name)]+=ci.weight;
                            log.Append(F(input.x)).Append(' ').Append(F(input.y)).Append(' ');
                            log.Append(F(child.transform.localPosition.x));
                            foreach(float weight in weights)log.Append(' ').Append(F(weight));
                            log.AppendLine();
                        }
                        foreach(var point in points)Probe(point);
                        foreach(float x in grid)foreach(float y in grid)Probe(P(x,y));
                        for(int j=0;j<300;j++)Probe(P(4*(float)random.NextDouble()-2,4*(float)random.NextDouble()-2));
                    }
                }
                Assert.AreEqual(107,index);
            }finally{
                EditorSceneManager.ClosePreviewScene(preview);
                if(AssetDatabase.GUIDToAssetPath(id)==path)AssetDatabase.DeleteAsset(path);
            }
            Directory.CreateDirectory("Builds/Captures");
            File.WriteAllText("Builds/Captures/blend-spaces.log",log.ToString());
        }
    }
}
