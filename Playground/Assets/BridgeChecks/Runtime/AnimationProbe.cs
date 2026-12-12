using UnityEngine;
namespace PolySpecs.Checks
{
    public sealed class AnimationProbe : MonoBehaviour
    {
        public Animator animator;
        public Transform indicator;
        public int frame;
        public int played;
        public bool passed;
        static readonly int Rising=Animator.StringToHash("Rising");
        static readonly int Mix=Animator.StringToHash("Mix");
        public void Apply(int tick)
        {
            if(tick==10)animator.SetBool(Rising,true);
            if(tick==31)animator.SetFloat(Mix,.65f);
            if(tick==65)animator.SetTrigger("Dip");
            if(tick==77)animator.SetBool("Rising",false);
            if(tick==135)animator.CrossFadeInFixedTime("Base Layer.Float",.20f,0,0);
            if(tick==160)animator.Play(Animator.StringToHash("Base Layer.Idle"),0,0);
            if(tick==177)animator.speed=.5f;
        }
        void Update(){Apply(frame);frame++;}
        public void Pulse(int code){played+=code;}
        void LateUpdate()
        {
            if(frame!=48)return;
            var info=animator.GetCurrentAnimatorStateInfo(0);
            passed=animator.GetBool(Rising)&&animator.GetFloat("Mix")>.6f&&info.IsName("Float")&&
                info.IsTag("Rising")&&!animator.IsInTransition(0)&&played>=3&&indicator.localPosition.y>.15f;
            LensBridge.Send("check.animation",passed?"PASS":"FAIL");
        }
    }
}
