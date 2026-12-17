using UnityEngine;
using UnityEngine.Animations;
using UnityEngine.Playables;
public sealed class FourActor : StateMachineBehaviour
{
    public override void OnStateEnter(Animator a, AnimatorStateInfo s, int i, AnimatorControllerPlayable p)
    {
        ActorStamp.chain += p.IsValid() && p.GetLayerCount() == 1 ? "F" : "-";
    }
    public override void OnStateMove(Animator a, AnimatorStateInfo s, int i, AnimatorControllerPlayable p)
    {
        ActorStamp.chain += "G";
    }
    public override void OnStateUpdate(Animator a, AnimatorStateInfo s, int i, AnimatorControllerPlayable p)
    {
        ActorStamp.chain += "H";
    }
    public override void OnStateMachineEnter(Animator a, int h, AnimatorControllerPlayable p)
    {
        ActorStamp.chain += "J";
    }
    public override void OnStateMachineExit(Animator a, int h, AnimatorControllerPlayable p)
    {
        ActorStamp.chain += "K";
    }
}
