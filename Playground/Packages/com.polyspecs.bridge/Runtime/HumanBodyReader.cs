#if UNITY_EDITOR
using UnityEngine;

namespace PolySpecs
{
    // Only installed on the transform-only preview. Unity allows reading the
    // Animator's body target during its IK pass, before constraints run.
    [ExecuteAlways,AddComponentMenu("")]
    internal sealed class HumanBodyReader:MonoBehaviour
    {
        internal bool sampled, readGoals, calibrating, bending;
        internal readonly Vector3[] targets=new Vector3[4];
        internal readonly Vector3[] goals=new Vector3[4], hints=new Vector3[4];
        internal readonly Quaternion[] axes=new Quaternion[4];
        internal readonly Vector3[] weights=new Vector3[4];
        internal Vector3 position;
        internal Quaternion rotation;
        void OnAnimatorIK(int layer)
        {
            var player=GetComponent<Animator>();
            position=player.bodyPosition;
            rotation=player.bodyRotation;
            if(readGoals)for(int i=0;i<4;i++){
                var goal=(AvatarIKGoal)i;
                var hint=(AvatarIKHint)i;
                if(bending){
                    player.SetIKRotationWeight(goal,0);
                    player.SetIKHintPositionWeight(hint,0);
                    player.SetIKPosition(goal,targets[i]);
                    player.SetIKPositionWeight(goal,1);
                    continue;
                }
                if(calibrating){
                    player.SetIKPositionWeight(goal,0);
                    player.SetIKRotationWeight(goal,1);
                    player.SetIKRotation(goal,Quaternion.identity);
                    continue;
                }
                goals[i]=player.GetIKPosition(goal);
                axes[i]=player.GetIKRotation(goal);
                hints[i]=player.GetIKHintPosition(hint);
                weights[i]=new Vector3(player.GetIKPositionWeight(goal),player.GetIKRotationWeight(goal),
                    player.GetIKHintPositionWeight(hint));
            }
            sampled=true;
        }
    }
}
#endif
