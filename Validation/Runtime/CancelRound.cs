using System.Threading;
using UnityEngine;

// Hold the managed reference beyond destruction to check the bonus was
// never written. Checking only Unity's null comparison can miss late work.
public sealed class CancelRound : MonoBehaviour
{
    public RoundGate gate;
    public int after=-1;
    public bool cancelled,removed;
    CancellationToken lifetime;
    int updates;

    void Start(){lifetime=gate.destroyCancellationToken;}
    void Update()
    {
        if(++updates==1)Destroy(gate.gameObject);
        if(updates!=15)return;
        cancelled=lifetime.IsCancellationRequested;
        removed=gate==null;
        after=gate.points;
    }
}
