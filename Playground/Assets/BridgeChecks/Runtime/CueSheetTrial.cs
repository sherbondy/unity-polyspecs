using System;
using UnityEngine;
using UnityEngine.Animations;
using UnityEngine.Playables;

namespace PolySpecs.Checks
{
    // A single clip drives both its authored controller and a manual graph.
    // Record from inside the callbacks so the reference captures their order,
    // the contributing motion and the receiver that actually ran.
    public sealed class CueSheetTrial : MonoBehaviour
    {
        public AnimationClip motion;
        public TextAsset token;
        public CueSheetTrial lead;
        public Animator player;
        public Animator driver;
        public GameObject actors;
        public Transform dial;
        public AnimationClip[] keys;
        public int phase;
        public int used;
        public int callbacks;
        public int[] trace=new int[2048];
        public string failure;
        public bool complete;

        void Save(int x){trace[used++]=x;}
        void Real(float x){Save(Mathf.RoundToInt(x*1000));}
        void Seen(int id)
        {
            lead.callbacks++;
            lead.Save(lead.phase);
            lead.Save(this==lead?id:-id);
        }
        // Called from the clip. The disabled receiver has the same type as
        // the active one and should receive its own event and user payload.
        void Beat(AnimationEvent e)
        {
            Seen(1);
            lead.Save(e.intParameter);
            lead.Save(e.functionName=="Beat"?1:0);
            lead.Real(e.floatParameter);lead.Real(e.time);
            lead.Save(e.objectReferenceParameter==token?1:0);
            lead.Save(e.stringParameter=="kick"?1:0);
            lead.Save((int)e.messageOptions);
            lead.Save(e.isFiredByAnimator?1:0);
            lead.Save(e.isFiredByLegacy?1:0);
            if(e.isFiredByAnimator){
                var info=e.animatorClipInfo;
                lead.Save(info.clip==motion?1:0);
                lead.Real(info.weight);
                var state=e.animatorStateInfo;
                lead.Save(state.fullPathHash);
                lead.Real(state.length);
                lead.Real(state.normalizedTime);
                lead.Real(state.speed);
                lead.Save(state.IsName("Pulse")?1:0);
            }
            e.intParameter=-20;e.stringParameter="edited";
        }
        void Accent(int value){Seen(2);lead.Save(value);}
        void Strength(float value){Seen(3);lead.Real(value);}
        void Caption(string value){Seen(4);lead.Save(value=="hit"?1:0);}
        void ReadToken(TextAsset value){Seen(5);lead.Save(value==token?1:0);}
        void ObjectKey(UnityEngine.Object value){Seen(6);lead.Save(value==token?1:0);}
        void Downbeat(){Seen(7);}
        void Marker(Transform target){Seen(8);lead.Save(target==transform?1:0);}

        void Start(){if(this==lead)Begin();}
        public void Begin()
        {
            try{Record();complete=true;}
            catch(Exception e){failure=e.Message;}
        }
        // A legacy Animation has independently enabled states. Evaluate at
        // named times so the assertion is independent of the display rate.
        void Pose(GameObject root,Transform hand)
        {
            Real(root.transform.localPosition.x);Real(hand.localPosition.y);
        }
        void Step(Animation animation,Transform hand)
        {
            animation.Sample();
            Pose(animation.gameObject,hand);
        }
        void Range(AnimationClip clip,GameObject root,Transform hand)
        {
            Real(clip.length);
            clip.SampleAnimation(root,0);Pose(root,hand);
            clip.SampleAnimation(root,.125f);Pose(root,hand);
            clip.SampleAnimation(root,.75f);Pose(root,hand);
        }
        void Legacy()
        {
            var root=new GameObject("Puppet");
            var hand=new GameObject("Hand").transform;
            hand.SetParent(root.transform,false);
            var control=root.AddComponent<Animation>();
            var first=new AnimationClip{legacy=true,name="Shift",frameRate=20};
            var second=new AnimationClip{legacy=true,name="Turn"};
            try{
                Save(control.playAutomatically?1:0);
                Save(first.empty?1:0);Real(first.length);Real(first.frameRate);
                first.localBounds=new Bounds(new Vector3(1,2,3),new Vector3(4,5,6));
                var box=first.localBounds;
                Real(box.center.z);Real(box.size.x);
                var curve=AnimationCurve.Linear(0,0,2,4);
                first.SetCurve("",typeof(Transform),"localPosition.x",curve);
                curve.ClearKeys();
                first.SetCurve("Hand",typeof(Transform),"localPosition.y",AnimationCurve.Linear(0,0,2,8));
                second.SetCurve("",typeof(Transform),"localPosition.x",AnimationCurve.Linear(0,0,1,6));
                second.SetCurve("Hand",typeof(Transform),"localPosition.y",AnimationCurve.Linear(0,0,1,12));
                Save(first.empty?1:0);Real(first.length);
                Save(first.hasMotionCurves?1:0);Save(first.hasRootCurves?1:0);
                Save(first.hasGenericRootTransform?1:0);Save(first.hasMotionFloatCurves?1:0);
                Range(first,root,hand);
                first.wrapMode=WrapMode.Loop;
                first.SampleAnimation(root,-.25f);Pose(root,hand);
                first.SampleAnimation(root,2.25f);Pose(root,hand);
                first.wrapMode=WrapMode.PingPong;
                first.SampleAnimation(root,2.25f);Pose(root,hand);
                first.wrapMode=WrapMode.Default;
                var copy=Instantiate(first);
                try{
                    copy.ClearCurves();Save(copy.empty?1:0);Real(copy.length);
                    copy.AddEvent(new AnimationEvent{functionName=nameof(Strength),time=.25f});
                    Save(copy.events.Length);Save(copy.empty?1:0);Real(copy.length);
                    Save(first.events.Length);
                    copy.events=null;
                    copy.SetCurve("",typeof(Transform),"localRotation.w",AnimationCurve.Linear(0,1,1,-1));
                    copy.SetCurve("",typeof(Transform),"localRotation.x",AnimationCurve.Linear(0,0,1,.25f));
                    copy.EnsureQuaternionContinuity();
                    copy.SampleAnimation(root,.5f);
                    Real(root.transform.localRotation.x);Real(root.transform.localRotation.w);
                }finally{Destroy(copy);}
                control.AddClip(first,first.name);control.AddClip(second,second.name);
                Save(control.GetClipCount());Save(control.clip?1:0);
                control.clip=first;
                Save(control.GetClip("Shift")==first?1:0);Save(control.GetClip("Turn")==second?1:0);
                var a=control["Shift"];var b=control["Turn"];
                Save(a!=null?1:0);Save(control["Missing"]==null?1:0);
                a.time=1.25f;a.weight=.5f;
                a.enabled=true;Step(control,hand);
                a.normalizedTime=.6f;a.normalizedSpeed=.3f;
                Real(a.time);Real(a.speed);Real(a.normalizedSpeed);Real(a.weight);
                Step(control,hand);
                Save(control.Play()?1:0);Step(control,hand);
                control.Stop("Shift");
                Real(a.time);Save(a.enabled?1:0);Save(control.isPlaying?1:0);
                control.Play("Turn");b.time=.25f;
                a.weight=.4f;a.enabled=true;a.time=.25f;
                b.weight=.2f;Step(control,hand);
                b.layer=1;Step(control,hand);
                b.blendMode=AnimationBlendMode.Additive;Step(control,hand);
                a.AddMixingTransform(hand);Step(control,hand);
                a.RemoveMixingTransform(hand);Step(control,hand);
                b.blendMode=AnimationBlendMode.Blend;b.layer=0;b.weight=.8f;
                control.Rewind("Shift");Step(control,hand);
                control.Stop();
                control.AddClip(first,"Between",4,15);
                Range(control.GetClip("Between"),root,hand);
                control.AddClip(first,"Loop seam",4,15,true);
                Range(control.GetClip("Loop seam"),root,hand);
                control.RemoveClip("Between");
                Save(control.GetClipCount());
                int found=0;
                foreach(AnimationState s in control)if(s.length>0)found++;
                Save(found);
                control.Play("Shift");a.time=1.75f;
                var next=control.PlayQueued("Turn");
                Save(next.enabled?1:0);Save(next.clip==second?1:0);
                Save(control.GetClipCount());Step(control,hand);
                control.Stop();
                control.RemoveClip(first);
                Save(control.GetClipCount());Save(control.GetClip("Shift")?1:0);
            }
            finally{
                Destroy(root);Destroy(first);Destroy(second);
            }
        }
        // These values come from public Animator calls in both players. Read
        // weights by asset identity so an omitted zero is not a different pose.
        void Position(float x,float y)
        {
            driver.SetFloat("X",x);driver.SetFloat("Y",y);driver.Update(0);
            Real(dial.localPosition.x);
            Real(driver.GetCurrentAnimatorStateInfo(0).length);
            var info=driver.GetCurrentAnimatorClipInfo(0);
            Save(info.Length);
            for(int i=0;i<keys.Length;i++){
                float weight=0;
                for(int j=0;j<info.Length;j++)if(info[j].clip==keys[i])weight+=info[j].weight;
                Save(Mathf.RoundToInt(weight*100000));
            }
        }
        void Snapshot()
        {
            Save(driver.isInitialized?1:0);
            Save(driver.keepAnimatorStateOnDisable?1:0);
            Save(driver.writeDefaultValuesOnDisable?1:0);
            Real(dial.localPosition.x);
            Real(driver.GetFloat("X"));
            Real(driver.GetCurrentAnimatorStateInfo(0).normalizedTime);
        }
        void Blend()
        {
            foreach(var state in new[]{"Compass","Stride","Ground","Raw","Capped"}){
                driver.Play(state,0,0);driver.Update(0);
                Position(0,0);Position(.5f,0);Position(.25f,.25f);
                Position(1,0);Position(1.5f,0);Position(0,1.25f);
                Position(-.25f,.75f);Position(.75f,-.5f);
                Position(-.625f,-1.125f);Position(.5f,1);
                Position(2.5f,.75f);
            }
            driver.WriteDefaultValues();Real(dial.localPosition.x);
            foreach(bool keep in new[]{false,true})foreach(bool write in new[]{true,false}){
                driver.keepAnimatorStateOnDisable=keep;
                driver.writeDefaultValuesOnDisable=write;
                driver.Play("Capped",0,.5f);
                driver.SetFloat("X",.75f);driver.SetFloat("Y",.5f);driver.Update(0);
                Snapshot();
                driver.enabled=false;Snapshot();
                driver.enabled=true;driver.Update(0);Snapshot();
                actors.SetActive(false);Snapshot();
                actors.SetActive(true);Snapshot();
                driver.Update(0);Snapshot();
                driver.WriteDefaultValues();Snapshot();
            }
        }
        public void Record()
        {
            var keys=motion.events;
            Save(keys.Length);
            Save(player.runtimeAnimatorController.animationClips[0]==motion?1:0);
            try{
                Save(keys[0].intParameter);Save(keys[0].objectReferenceParameter==token?1:0);
                var snapshot=motion.events;
                snapshot[0].intParameter=-90;
                Save(motion.events[0].intParameter);
                phase=1;
                player.Update(0);
                player.Update(.125f);
                player.Update(.25f);
                player.Update(.375f);
                player.Update(.25f);
                player.Update(.125f);
                Save(motion.events[0].intParameter);
                phase=2;
                var key=new AnimationEvent{
                    functionName=nameof(Beat),time=.5f,floatParameter=4.5f,
                    intParameter=25,objectReferenceParameter=token,stringParameter="kick",
                    messageOptions=SendMessageOptions.DontRequireReceiver
                };
                motion.events=new[]{key};
                key.intParameter=99;
                motion.AddEvent(new AnimationEvent{functionName=nameof(Marker),time=.25f,objectReferenceParameter=transform});
                motion.AddEvent(new AnimationEvent{functionName=nameof(Accent),time=.5f,intParameter=42});
                var sorted=motion.events;
                Save(sorted.Length);Real(sorted[0].time);
                Save(sorted[1].intParameter);Save(sorted[2].intParameter);
                player.Update(.5f);
                phase=3;
                player.fireEvents=false;player.Update(1f);
                player.fireEvents=true;player.Update(1f);
                motion.events=Array.Empty<AnimationEvent>();
                player.Update(1f);Save(motion.events.Length);
                phase=4;
                motion.events=keys;
                var graph=PlayableGraph.Create("Cue Sheet");
                try{
                    graph.SetTimeUpdateMode(DirectorUpdateMode.Manual);
                    var output=AnimationPlayableOutput.Create(graph,"Motion",player);
                    var clip=AnimationClipPlayable.Create(graph,motion);
                    output.SetSourcePlayable(clip);
                    graph.Play();
                    graph.Evaluate(0);
                    graph.Evaluate(.25f);
                    graph.Evaluate(.625f);
                    graph.Evaluate(.25f);
                }
                finally{graph.Destroy();}
                phase=5;
                Legacy();
                phase=6;
                Blend();
            }
            finally{
                motion.events=keys;
                player.fireEvents=false;
            }
        }
    }
}

#if UNITY_EDITOR
namespace PolySpecs.Checks
{
    using UnityEditor;
    using UnityEditor.Animations;

    public static class CueSheetFactory
    {
        public static string Hash(string file)
        {
            using var sha=System.Security.Cryptography.SHA256.Create();
            return System.BitConverter.ToString(sha.ComputeHash(System.IO.File.ReadAllBytes(file))).Replace("-","").ToLowerInvariant();
        }
        static void Space(CueSheetTrial lead,string assets)
        {
            var pool=new GameObject("Actors");
            pool.transform.SetParent(lead.transform,false);
            var actor=new GameObject("Locomotion");
            actor.transform.SetParent(pool.transform,false);
            var target=new GameObject("Dial").transform;
            target.SetParent(actor.transform,false);
            target.localPosition=Vector3.left*2;
            var controller=AnimatorController.CreateAnimatorControllerAtPath(assets+"/Map.controller");
            controller.AddParameter("X",AnimatorControllerParameterType.Float);
            controller.AddParameter("Y",AnimatorControllerParameterType.Float);
            var machine=controller.layers[0].stateMachine;
            var points=new[]{Vector2.zero,Vector2.right,Vector2.up,Vector2.left,Vector2.down,Vector2.right*2,new Vector2(-.25f,1.5f)};
            var clips=new AnimationClip[points.Length];
            for(int i=0;i<clips.Length;i++){
                var clip=clips[i]=new AnimationClip{name="Key"+i};
                AssetDatabase.CreateAsset(clip,assets+"/"+clip.name+".anim");
                AnimationUtility.SetEditorCurve(clip,EditorCurveBinding.FloatCurve("Dial",typeof(Transform),"m_LocalPosition.x"),
                    AnimationCurve.Constant(0,1,i+1));
                var setup=AnimationUtility.GetAnimationClipSettings(clip);
                setup.stopTime=1;setup.loopTime=true;
                AnimationUtility.SetAnimationClipSettings(clip,setup);
            }
            void State(string name,BlendTreeType type,int size,bool normalize=false)
            {
                var state=machine.AddState(name);
                var tree=new BlendTree{name=name,blendType=type,blendParameter="X",blendParameterY="Y",useAutomaticThresholds=false};
                AssetDatabase.AddObjectToAsset(tree,controller);
                if(type==BlendTreeType.Direct){
                    tree.AddChild(clips[0]);tree.AddChild(clips[1]);
                    var children=tree.children;
                    children[0].directBlendParameter="X";
                    children[1].directBlendParameter="Y";
                    tree.children=children;
                    if(normalize){
                        using var data=new SerializedObject(tree);
                        data.FindProperty("m_NormalizedBlendValues").boolValue=true;
                        data.ApplyModifiedProperties();
                    }
                }else{
                    for(int i=0;i<size;i++)tree.AddChild(clips[i],points[i]);
                }
                state.motion=tree;
            }
            State("Compass",BlendTreeType.SimpleDirectional2D,5);
            State("Stride",BlendTreeType.FreeformDirectional2D,7);
            State("Ground",BlendTreeType.FreeformCartesian2D,7);
            State("Raw",BlendTreeType.Direct,2);
            State("Capped",BlendTreeType.Direct,2,true);
            var driver=actor.AddComponent<Animator>();
            driver.cullingMode=AnimatorCullingMode.AlwaysAnimate;
            driver.runtimeAnimatorController=controller;
            lead.driver=driver;lead.dial=target;lead.actors=pool;lead.keys=clips;
        }
        public static CueSheetTrial Create(GameObject host,string assets)
        {
            var marker=new GameObject("Meter");
            marker.transform.SetParent(host.transform,false);
            var text=new TextAsset("Kick drum"){name="Kick"};
            AssetDatabase.CreateAsset(text,assets+"/Kick.asset");
            var clip=new AnimationClip{name="Pattern",frameRate=60};
            AssetDatabase.CreateAsset(clip,assets+"/Pattern.anim");
            AnimationUtility.SetEditorCurve(clip,EditorCurveBinding.FloatCurve("Meter",typeof(Transform),"m_LocalPosition.x"),
                AnimationCurve.Linear(0,0,1,.75f));
            var settings=AnimationUtility.GetAnimationClipSettings(clip);
            settings.loopTime=true;settings.stopTime=1;
            AnimationUtility.SetAnimationClipSettings(clip,settings);
            AnimationEvent Key(string method,float time,int value=4)=>new AnimationEvent{
                functionName=method,time=time,stringParameter=method=="Beat"?"kick":"hit",
                objectReferenceParameter=text,intParameter=value,floatParameter=.375f
            };
            AnimationUtility.SetAnimationEvents(clip,new[]{
                Key("Beat",0,11),Key("Accent",.0625f),Key("Strength",.125f),
                Key("Caption",.1875f),Key("ReadToken",.25f),Key("ObjectKey",.3125f),
                Key("Downbeat",.375f),Key("Beat",.625f,12),Key("Beat",1,13)
            });
            var control=AnimatorController.CreateAnimatorControllerAtPath(assets+"/Track.controller");
            var machine=control.layers[0].stateMachine;
            var active=machine.AddState("Pulse");active.motion=clip;
            machine.defaultState=active;
            var player=host.AddComponent<Animator>();
            player.cullingMode=AnimatorCullingMode.AlwaysAnimate;
            player.runtimeAnimatorController=control;
            var lead=host.AddComponent<CueSheetTrial>();
            var echo=host.AddComponent<CueSheetTrial>();
            echo.enabled=false;
            foreach(var target in new[]{lead,echo}){
                target.lead=lead;target.motion=clip;target.player=player;target.token=text;
            }
            Space(lead,assets);
            return lead;
        }
    }
}
#endif
