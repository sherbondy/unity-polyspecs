using UnityEngine;
[ExecuteAlways]
public class GazeSample : MonoBehaviour
{
    public Vector3 at;
    public float strength,body,head,clamp;
    public int count;
    void OnAnimatorIK(int layer)
    {
        var p=GetComponent<Animator>();
        count++;
        p.SetLookAtPosition(at);
        p.SetLookAtWeight(strength,body,head,.75f,clamp);
    }
}
