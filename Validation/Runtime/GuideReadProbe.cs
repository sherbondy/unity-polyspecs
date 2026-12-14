using UnityEngine;

public sealed class GuideReadProbe : MonoBehaviour
{
    public WebRead request;
    public DockCue cue;
    public Transform[] cubes;
    public bool moved, played;

    void Start()
    {
        cue.Confirm();
        played = cue.GetComponent<AudioSource>().isPlaying;
    }

    void Update()
    {
        if (moved || cubes.Length != 2) return;
        moved = Mathf.Abs(cubes[0].localPosition.x + .15f) < .0001f &&
                Mathf.Abs(cubes[1].localPosition.x - .25f) < .0001f;
    }
}
