using System;
using System.Linq;
using Newtonsoft.Json.Linq;
using Unity.Collections;
using UnityEngine;
using UnityEngine.Animations;
using UnityEngine.Playables;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        sealed partial class PreviewHuman
        {
            // A cross-fade is evaluated before Mecanim positions the feet.
            // Decomposing the final bone transforms loses the original
            // muscle curves, especially near a straight knee. Read the
            // normalized input stream on the same isolated preview rig.
            struct ReadMuscles : IAnimationJob
            {
                [ReadOnly] public NativeArray<MuscleHandle> handles;
                public NativeArray<float> values;
                public void ProcessRootMotion(AnimationStream stream) { }
                public void ProcessAnimation(AnimationStream stream)
                {
                    if(!stream.isHumanStream)return;
                    var human=stream.AsHuman();
                    for(int i=0;i<handles.Length;i++)values[i]=human.GetMuscle(handles[i]);
                }
            }

            JArray MixerChannels(RuntimeAnimatorController controller,float[] times,float interval,float tail,ref bool clock)
            {
                int count=HumanTrait.MuscleCount;
                var all=new MuscleHandle[MuscleHandle.muscleHandleCount];
                MuscleHandle.GetMuscleHandles(all);
                if(all.Length!=count)throw new InvalidOperationException("Inconsistent muscle handle count.");
                var channels=Enumerable.Range(0,(count+2)/3).Select(_=>new PoseTrack(times)).ToArray();
                using var handles=new NativeArray<MuscleHandle>(all,Allocator.Persistent);
                using var buffer=new NativeArray<float>(count+2,Allocator.Persistent);
                var job=new ReadMuscles{handles=handles,values=buffer};
                player.runtimeAnimatorController=null;
                root.transform.SetPositionAndRotation(Vector3.zero,Quaternion.identity);
                for(int k=0;k<bones.Count;k++)bones[k].SetLocalPositionAndRotation(positions[k],rotations[k]);
                player.fireEvents=false;
                var graph=PlayableGraph.Create("PolySpecs Humanoid blend");
                try{
                    graph.SetTimeUpdateMode(DirectorUpdateMode.Manual);
                    var input=AnimatorControllerPlayable.Create(graph,controller);
                    var tap=AnimationScriptPlayable.Create(graph,job,1);
                    graph.Connect(input,0,tap,0);
                    tap.SetInputWeight(0,1);
                    var output=AnimationPlayableOutput.Create(graph,"Muscles",player);
                    output.SetSourcePlayable(tap);
                    graph.Play();
                    for(int i=0;i<times.Length;i++){
                        job.values[0]=float.NaN;
                        graph.Evaluate(i==0?0:i==times.Length-1?tail:interval);
                        if(!float.IsFinite(buffer[0]))throw new InvalidOperationException("Missing Humanoid animation stream.");
                        for(int j=0;j<channels.Length;j++){
                            int k=j*3;
                            channels[j].Add(new Vector3(buffer[k],buffer[k+1],buffer[k+2]),Quaternion.identity);
                        }
                    }
                }finally{graph.Destroy();}
                var result=new JArray();
                for(int j=0;j<channels.Length;j++){
                    var values=channels[j].Channel(false,ref clock);
                    if(values is JArray a&&a.Count==3&&a.All(x=>(float)x==0))continue;
                    result.Add(new JArray(3*j,0,values));
                }
                return result;
            }
        }
    }
}
