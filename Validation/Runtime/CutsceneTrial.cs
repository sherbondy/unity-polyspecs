#if UNITY_6000_7_OR_NEWER
using UnityEngine;
using UnityEngine.Playables;

// The original sequence owns the director, its clocks and all the bindings.
// Take one reading in LateUpdate after the animation and director have run.
[DefaultExecutionOrder(31000)]
public sealed class CutsceneTrial : MonoBehaviour
{
    public const int Length = 660;
    public const int Targets = 12;
    public PlayableDirector movie, nested;
    public AudioSource jogging;
    public Transform[] targets;
    public int frame, active, movieState, canState;
    public float movieTime, canTime, volume;
    public readonly Vector3[] positions = new Vector3[Targets];
    public readonly Quaternion[] rotations = new Quaternion[Targets];

    void LateUpdate()
    {
        if (frame >= Length) return;
        ++frame;
        movieState = (int)movie.state;
        canState = (int)nested.state;
        movieTime = (float)movie.time;
        canTime = (float)nested.time;
        volume = jogging.volume;
        active = 0;
        for (int i = 0; i < Targets; ++i)
        {
            var t = targets[i];
            if (t.gameObject.activeInHierarchy) active |= 1 << i;
            positions[i] = t.position;
            rotations[i] = t.rotation;
        }
    }
}
#endif
