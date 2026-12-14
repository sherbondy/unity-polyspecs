using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Animations;
using UnityEngine.Playables;

namespace PolySpecs.Checks
{
    public sealed class ClipProbe : MonoBehaviour
    {
        public AnimationClip first, second;
        public Transform marker;
        public int phase;
        public List<float> result;
        public bool links;
        public AvatarMask mask;
        Animator rig;
        PlayableGraph graph;
        AnimationPlayableOutput output;
        AnimationMixerPlayable mix;
        AnimationLayerMixerPlayable layers;
        AnimationClipPlayable a,b;

        public void Start()
        {
            result = new List<float>();
            rig = GetComponent<Animator>();
            graph = PlayableGraph.Create("Movement");
            graph.SetTimeUpdateMode(DirectorUpdateMode.Manual);
            output = AnimationPlayableOutput.Create(graph, "Pose", rig);
            a = AnimationClipPlayable.Create(graph, first);
            b = AnimationClipPlayable.Create(graph, second);
            mix = AnimationMixerPlayable.Create(graph, 2);
            mix.ConnectInput(0, a, 0, .25f);
            mix.ConnectInput(1, b, 0, .75f);
            output.SetSourcePlayable(mix);
            links = output.GetTarget()==rig && a.GetAnimationClip()==first && rig.runtimeAnimatorController==null
                && ((Playable)a).IsPlayableOfType<AnimationClipPlayable>();
        }

        public void Update()
        {
            if (phase >= 32) return;
            phase++;
            switch (phase)
            {
                case 2: graph.Play(); break;
                case 3: mix.SetInputWeight(0,.125f); mix.SetInputWeight(b,.625f); break;
                case 4: output.SetWeight(.5f); break;
                case 5: output.SetWeight(1); mix.SetInputWeight(1,0); break;
                case 6: mix.SetInputWeight(0,0); break;
                case 7: mix.SetInputWeight(0,1); a.SetTime(.15); break;
                case 8: a.Pause(); break;
                case 10: a.Play(); a.SetSpeed(-.5); break;
                case 11: a.SetSpeed(1); mix.SetInputWeight(1,1); break;
                case 12:
                    mix.DisconnectInput(0);
                    mix.DisconnectInput(1);
                    layers=AnimationLayerMixerPlayable.Create(graph,2);
                    layers.ConnectInput(0,a,0,1);
                    layers.ConnectInput(1,b,0,.25f);
                    output.SetSourcePlayable(layers);
                    a.SetTime(.125);
                    b.SetTime(.25);
                    break;
                case 15: layers.SetLayerAdditive(1,true);break;
                case 17: layers.SetInputWeight(0,.4f);break;
                case 18: layers.SetInputWeight(0,1); layers.SetInputWeight(1,.6f); break;
                case 19: b.SetSpeed(-1);break;
                case 20: layers.SetLayerAdditive(1,false);break;
                case 21: layers.SetInputWeight(1,1); break;
                case 22: layers.SetInputWeight(1,0);break;
                case 23:
                    layers.SetInputWeight(1,1);
                    layers.SetLayerMaskFromAvatarMask(1,mask);
                    links=links&&mask.transformCount==2&&mask.GetTransformPath(1)=="Marker"&&!mask.GetTransformActive(1);
                    a.SetTime(.125);b.SetTime(.625);
                    break;
                case 24: mask.SetTransformActive(1,true);break;
                case 25: layers.SetLayerMaskFromAvatarMask(1,mask);break;
                case 26: mask.SetTransformActive(0,false);layers.SetLayerMaskFromAvatarMask(1,mask);break;
                case 27: layers.SetInputWeight(1,.55f);break;
                case 28:
                    var copy=new AvatarMask();
                    copy.AddTransformPath(transform);
                    links=links&&copy.transformCount==2&&copy.GetTransformPath(1)=="Marker";
                    copy.RemoveTransformPath(marker);
                    links=links&&copy.transformCount==1;
                    copy.transformCount=2;
                    copy.SetTransformPath(1,"Marker");
                    copy.SetTransformActive(1,false);
                    layers.SetLayerMaskFromAvatarMask(1,copy);
                    a.SetTime(.75);b.SetTime(.125);b.SetSpeed(1);
                    DestroyImmediate(copy);
                    break;
                case 29: layers.SetLayerAdditive(1,true);break;
                case 30: layers.SetLayerAdditive(1,false);break;
                case 31: output.SetSourcePlayable(a);break;
                case 32:
                    graph.Destroy();
                    second.SampleAnimation(gameObject, .25f);
                    Save();
                    return;
            }
            graph.Evaluate(.125f);
            Save();
        }

        void Save()
        {
            result.Add(transform.localPosition.x);
            result.Add(transform.localPosition.y);
            result.Add(marker.localPosition.x);
            result.Add(marker.localScale.y);
            result.Add(marker.localRotation.z);
            result.Add(marker.localRotation.w);
        }

        public void OnDestroy(){if(graph.IsValid())graph.Destroy();}
    }
}
