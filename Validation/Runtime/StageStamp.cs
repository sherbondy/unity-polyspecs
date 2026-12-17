using UnityEngine;
[SharedBetweenAnimators]
public sealed class StageStamp : StateMachineBehaviour
{
    public int visits;
    public override void OnStateEnter(Animator a, AnimatorStateInfo s, int i)
    {
        visits++;
    }
}
