using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Animations;
using UnityEngine.Playables;

namespace PolySpecs.Checks
{
    public sealed class OverrideProbe : MonoBehaviour
    {
        public AnimationClip replacement;
        public Transform second;
        public List<float> positions;
        public List<int> checks;
        public List<float> state;
        public RuntimeAnimatorController shared;
        public AnimatorOverrideController alternate;
        public Animator partner;
        public AnimationClip source;
        public int phase;
        Animator owner;
        AnimatorOverrideController controller;
        RuntimeAnimatorController original;
        AnimationClip key;
        Animator created;
        AnimationClipPlayable playable;
        PlayableGraph graph;

        void Sample(float t)
        {
            owner.Play(0,0,t);
            owner.Update(0);
            positions.Add(transform.localPosition.x);
        }

        public void Start()
        {
            positions=new List<float>();
            checks=new List<int>();
            owner=GetComponent<Animator>();
            original=owner.runtimeAnimatorController;
            state=new List<float>();
            checks.Add(original==shared?1:0);
            checks.Add(partner.runtimeAnimatorController==alternate?1:0);
            checks.Add(alternate.runtimeAnimatorController==original?1:0);
            checks.Add(alternate[source]==replacement?1:0);
            checks.Add(original.animationClips[0]==source?1:0);
            owner.speed=0;partner.speed=0;
            owner.Update(0);partner.Update(0);
            owner.SetFloat("Speed",.7f);
            owner.Play("Move",0,.625f);owner.Update(0);
            controller=new AnimatorOverrideController(original);
            var list=new List<KeyValuePair<AnimationClip,AnimationClip>>(controller.overridesCount);
            controller.GetOverrides(list);
            checks.Add(list.Count);
            key=list[0].Key;
            checks.Add(list[0].Value==null?1:0);
            checks.Add(controller[key]==key?1:0);
            checks.Add(controller.runtimeAnimatorController==original?1:0);
            list[0]=new KeyValuePair<AnimationClip,AnimationClip>(key,replacement);
            controller.ApplyOverrides(list);
            checks.Add(controller[key]==replacement?1:0);
            checks.Add(controller["Default"]==replacement?1:0);
            owner.runtimeAnimatorController=controller;
            void State(){
                owner.Update(0);
                state.Add(owner.GetCurrentAnimatorStateInfo(0).normalizedTime);
                state.Add(owner.GetFloat("Speed"));
                state.Add(transform.localPosition.x);
            }
            State();
            controller[key]=null;State();
            controller[key]=replacement;State();
            owner.runtimeAnimatorController=alternate;State();
            owner.runtimeAnimatorController=original;State();
            owner.runtimeAnimatorController=controller;
            partner.Play("Move",0,.375f);partner.Update(0);
            state.Add(partner.transform.localPosition.x);
            alternate[key]=null;
            partner.Update(0);state.Add(partner.transform.localPosition.x);
            alternate[key]=replacement;
            created=second.gameObject.AddComponent<Animator>();
            graph=PlayableGraph.Create("Generated");
            graph.SetTimeUpdateMode(DirectorUpdateMode.Manual);
            var output=AnimationPlayableOutput.Create(graph,"Local",created);
            playable=AnimationClipPlayable.Create(graph,replacement);
            output.SetSourcePlayable(playable);
            graph.Play();
        }

        public void Update()
        {
            if(phase>=12)return;
            phase++;
            if(phase==4)controller[key]=null;
            if(phase==7)controller["Default"]=replacement;
            if(phase==10)owner.runtimeAnimatorController=original;
            float position=(phase%8)/8f;
            Sample(position);
            playable.SetTime(position);
            graph.Evaluate(0);
            positions.Add(second.localPosition.x);
            checks.Add(controller.animationClips.Length);
            if(phase==12)graph.Destroy();
        }

        public void OnDestroy()
        {
            if(graph.IsValid())graph.Destroy();
            if(controller)DestroyImmediate(controller);
        }
    }
}
