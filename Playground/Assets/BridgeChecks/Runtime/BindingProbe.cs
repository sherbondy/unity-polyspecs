using System.Collections;
using UnityEngine;
using Unity.XR.CoreUtils.Bindings;
using Unity.XR.CoreUtils.Bindings.Variables;
using UnityEngine.XR.Interaction.Toolkit.Utilities.Tweenables.Primitives;
using Unity.Mathematics;

namespace PolySpecs.Checks
{
    public sealed class BindingProbe : MonoBehaviour
    {
        readonly BindingsGroup group=new BindingsGroup();
        readonly FloatTweenableVariable fade=new FloatTweenableVariable();
        readonly Vector3TweenableVariable motion=new Vector3TweenableVariable();
        readonly QuaternionTweenableVariable turn=new QuaternionTweenableVariable();
        public int changes, count;
        public bool bound,unbound,completed;
        public float value,first,second,result;
        public Vector3 point;
        public Quaternion orientation;

        void Start()
        {
            Measure();
            StartCoroutine(FadeSequence());
        }
        public void Measure()
        {
            var score=new BindableVariable<float>(3);
            var handle=score.SubscribeAndUpdate(OnScore);
            group.AddBinding(handle);
            score.Value=7;score.Value=7;
            group.Unbind();
            score.Value=9;
            unbound=!handle.IsBound&&value==7;
            group.Bind();
            bound=handle.IsBound;
            score.SetValueWithoutNotify(13);
            score.BroadcastValue();
            group.Clear();
            count=score.BindingCount;
            fade.Value=2;
            fade.target=10;
            fade.HandleTween(.25f);
            first=fade.Value;
            fade.HandleTween(.5f);
            second=fade.Value;
            fade.HandleTween(1);
            result=fade.Value;
            group.AddBinding(motion.Subscribe(SetPoint));
            motion.Value=float3.zero;
            motion.target=new Vector3(8,6,-4);
            motion.HandleTween(.25f);
            motion.HandleTween(.5f);
            turn.Value=Quaternion.identity;
            turn.target=Quaternion.Euler(0,90,0);
            turn.HandleTween(.5f);
            orientation=turn.Value;
        }
        void OnScore(float score){value=score;changes++;}
        void SetPoint(float3 next){point=next;}
        IEnumerator FadeSequence()
        {
            yield return fade.PlaySequence(3,11,.15f,()=>completed=true);
            if(completed&&fade.Value==11&&unbound&&bound&&count==0&&changes==3&&value==13&&first==2&&second==4&&result==10)
                Debug.Log("PolySpecs bindings and tween sequence PASS");
        }
        void OnDestroy(){group.Clear();motion.Dispose();fade.Dispose();}
    }
}
