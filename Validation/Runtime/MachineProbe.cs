using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Animations;
using UnityEngine.Playables;

namespace PolySpecs.Checks
{
    public sealed class MachineProbe : MonoBehaviour
    {
        public RuntimeAnimatorController preset;
        public AnimationClip lift, fall;
        public int phase;
        public List<int> flags;
        public List<float> values;
        AnimatorControllerPlayable handle;
        PlayableGraph graph;
        AnimationMixerPlayable mixer;
        AnimationClipPlayable accent;
        readonly List<AnimatorClipInfo> clips = new List<AnimatorClipInfo>();
        void Flag(bool value) => flags.Add(value?1:0);

        public void Start()
        {
            flags=new List<int>();
            values=new List<float>();
            graph=PlayableGraph.Create("Machine");
            graph.SetTimeUpdateMode(DirectorUpdateMode.Manual);
            handle=AnimatorControllerPlayable.Create(graph,preset);
            var output=AnimationPlayableOutput.Create(graph,"Stage",GetComponent<Animator>());
            mixer=AnimationMixerPlayable.Create(graph,2);
            mixer.ConnectInput(0,handle,0,1);
            accent=AnimationClipPlayable.Create(graph,fall);
            mixer.ConnectInput(1,accent,0,0);
            output.SetSourcePlayable(mixer);
            graph.Play();
            flags.Add(handle.GetParameterCount());
            flags.Add(handle.GetLayerCount());
            flags.Add(handle.GetLayerIndex("Base Layer"));
            Flag(handle.GetLayerName(0)=="Base Layer");
            Flag(handle.HasState(0,Animator.StringToHash("Rise")));
            Flag(((Playable)handle).IsPlayableOfType<AnimatorControllerPlayable>());
            var p=handle.GetParameter(0);
            Flag(p.name=="Power");
            Flag(p.nameHash==Animator.StringToHash("Power"));
            Flag(p.type==AnimatorControllerParameterType.Float);
            values.Add(p.defaultFloat);
            handle.SetFloat(p.nameHash,.75f);
            handle.SetInteger("Count",7);
            handle.SetBool("Ready",true);
            handle.SetTrigger("Open");
            handle.ResetTrigger("Open");
            flags.Add(handle.GetInteger("Count"));
            Flag(handle.GetBool("Ready"));
            values.Add(handle.GetFloat("Power"));
        }

        public void Update()
        {
            if(phase>=32)return;
            phase++;
            switch(phase){
                case 4: handle.Play("Rise",0,.375f);break;
                case 6: handle.SetSpeed(.5);break;
                case 8: handle.SetSpeed(1);handle.CrossFadeInFixedTime("Fall",.25f,0,.125f);break;
                case 14: handle.Pause();break;
                case 15: handle.Play();break;
                case 16: handle.PlayInFixedTime("Rise",0,.25f);break;
                case 19: mixer.SetInputWeight(0,.625f);mixer.SetInputWeight(1,.375f);break;
                case 23: handle.SetTime(.75);break;
                case 25: handle.CrossFade("Fall",.25f,0,.125f);break;
                case 30: handle.Play("Rise",0,.5f);break;
            }
            accent.SetTime(.5);
            graph.Evaluate(.0625f);
            var curr=handle.GetCurrentAnimatorStateInfo(0);
            var next=handle.GetNextAnimatorStateInfo(0);
            Flag(curr.IsName("Rise"));Flag(curr.IsName("Fall"));
            Flag(handle.IsInTransition(0));Flag(next.IsName("Fall"));
            flags.Add(handle.GetCurrentAnimatorClipInfoCount(0));
            flags.Add(handle.GetNextAnimatorClipInfoCount(0));
            handle.GetCurrentAnimatorClipInfo(0,clips);
            Flag(clips.Count>0&&clips[0].clip==lift);
            var upcoming=handle.GetNextAnimatorClipInfo(0);
            Flag(upcoming.Length>0&&upcoming[0].clip==fall);
            values.Add(curr.normalizedTime);
            values.Add(next.normalizedTime);
            values.Add(clips.Count>0?clips[0].weight:0);
            values.Add(upcoming.Length>0?upcoming[0].weight:0);
            values.Add(transform.localPosition.x);
            values.Add((float)handle.GetTime());
            if(phase==32)graph.Destroy();
        }
        public void OnDestroy(){if(graph.IsValid())graph.Destroy();}
    }
}
