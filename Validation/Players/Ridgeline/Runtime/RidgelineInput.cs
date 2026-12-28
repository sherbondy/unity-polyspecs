using UnityEngine;
using StarterAssets;

// Exercise the same public entry points as the sample's virtual controls.
// Keep input injection separate from observation of the post-camera pose.
[DefaultExecutionOrder(-500)]
public sealed class RidgelineInput : MonoBehaviour
{
    public StarterAssetsInputs player;
    public bool running = true;
    public int frame;

    void Awake() => Time.captureFramerate = 60;

    void Update()
    {
        if (!running) return;
        int step = ++frame;
        var move = step < 31 || step > 210 ? Vector2.zero
            : step <= 122 ? Vector2.up
            : step <= 165 ? Vector2.right
            : new Vector2(-.6f, -.8f);
        player.MoveInput(move);
        player.SprintInput(step >= 52 && step <= 145);
        player.JumpInput(step == 70);
        // Rotation is steered separately from camera-relative motion.
        player.LookInput(Vector2.zero);
    }
}
