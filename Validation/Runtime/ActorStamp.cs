using UnityEngine;
using UnityEngine.Animations;
using UnityEngine.Playables;

public abstract class ActorBase<T> : StateMachineBehaviour
{
    public int number;
    public int enters;
    public static string chain = "";
    protected void Note(string evt)
    {
        chain += number + evt;
    }
    public override void OnStateEnter(Animator a, AnimatorStateInfo s, int i)
    {
        enters++;
        Note("E");
    }
    public override void OnStateUpdate(Animator a, AnimatorStateInfo s, int i)
    {
        Note("U");
    }
    public override void OnStateExit(Animator a, AnimatorStateInfo s, int i)
    {
        Note("X");
    }
    public override void OnStateMove(Animator a, AnimatorStateInfo s, int i)
    {
        Note("M");
    }
    public override void OnStateIK(Animator a, AnimatorStateInfo s, int i)
    {
        Note("I");
    }
    public override void OnStateMachineEnter(Animator a, int h)
    {
        Note("A");
    }
    public override void OnStateMachineExit(Animator a, int h)
    {
        Note("B");
    }
    public override void OnStateEnter(Animator a, AnimatorStateInfo s, int i, AnimatorControllerPlayable p)
    {
        Note(p.IsValid() && p.GetLayerCount() == 1 ? "e" : "!");
    }
    public override void OnStateUpdate(Animator a, AnimatorStateInfo s, int i, AnimatorControllerPlayable p)
    {
        Note("u");
    }
    public override void OnStateExit(Animator a, AnimatorStateInfo s, int i, AnimatorControllerPlayable p)
    {
        Note("x");
    }
    public override void OnStateMove(Animator a, AnimatorStateInfo s, int i, AnimatorControllerPlayable p)
    {
        Note("m");
    }
    public override void OnStateIK(Animator a, AnimatorStateInfo s, int i, AnimatorControllerPlayable p)
    {
        Note("i");
    }
    public override void OnStateMachineEnter(Animator a, int h, AnimatorControllerPlayable p)
    {
        Note("a");
    }
    public override void OnStateMachineExit(Animator a, int h, AnimatorControllerPlayable p)
    {
        Note("b");
    }
}
public sealed class ActorStamp : ActorBase<Transform>
{
}
