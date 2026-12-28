using UnityEngine;
using StarterAssets;

// Observe the original controller, animation graph and follow camera.
// Both players run identical inputs. No poses or reference scores enter the build.
[DefaultExecutionOrder(20000)]
public sealed class RidgelineTrial : MonoBehaviour
{
    public const int Frames = 240, Width = 58;
    public RidgelineInput controls;
    public ThirdPersonController game;
    public CharacterController motor;
    public Animator animator;
    public Camera follow;
    public Transform[] joints;
    public int stage, count, checks;
    public float[] samples = new float[Width * Frames];
    public int[] sections = new int[Frames/4];
    public bool complete;
    public string failure;
    Vector3 home;
    float peak, far, fast;
    bool air, landed;
    readonly Vector3[] start = new Vector3[8];
    readonly float[] motion = new float[8];

    void Check(bool ok, string condition)
    {
        checks++;
        if (!ok && string.IsNullOrEmpty(failure)) failure = condition;
    }

    void Write(float value)
    {
        if (!float.IsFinite(value) && string.IsNullOrEmpty(failure)) failure = "non-finite measurement";
        samples[count++] = value;
    }

    void Write(Vector3 p)
    {
        Write(p.x); Write(p.y); Write(p.z);
    }

    void LateUpdate()
    {
        if (complete || !string.IsNullOrEmpty(failure)) return;
        int frame = controls.frame;
        Check(count == (frame - 1) * Width, "input update order");
        var root = game.transform;
        var position = root.position;
        var speed = motor.velocity;
        if (frame == 30) home = position;
        if (frame > 30)
        {
            var delta = position - home;
            peak = Mathf.Max(peak, delta.y);
            far = Mathf.Max(far, new Vector2(delta.x, delta.z).magnitude);
            fast = Mathf.Max(fast, new Vector2(speed.x, speed.z).magnitude);
        }
        if (frame >= 70 && peak > .3f && !motor.isGrounded) air = true;
        if (air && motor.isGrounded) landed = true;

        Write(frame); Write(Time.deltaTime);
        Write(position); Write(root.forward); Write(speed);
        Write((int)motor.collisionFlags); Write(motor.isGrounded ? 1 : 0);
        Write(game.Grounded ? 1 : 0);
        var target = game.CinemachineCameraTarget.transform;
        Write(target.position); Write(target.forward);
        Write(follow.transform.position); Write(follow.transform.forward);
        Write(follow.fieldOfView);
        var info = animator.GetCurrentAnimatorStateInfo(0);
        Write(info.fullPathHash & 65535); Write((info.fullPathHash >> 16) & 65535);
        Write(info.normalizedTime);
        Write(animator.GetFloat("Speed"));
        Write(animator.GetBool("Jump") ? 1 : 0);
        Write(animator.GetBool("FreeFall") ? 1 : 0);
        Write(animator.GetBool("Grounded") ? 1 : 0);
        var hips = root.InverseTransformPoint(joints[0].position);
        for (int i = 0; i < joints.Length; i++)
        {
            var p = root.InverseTransformPoint(joints[i].position);
            Write(p);
            var offset = i == 0 ? hips : p - hips;
            if (frame == 1) start[i] = offset;
            motion[i] = Mathf.Max(motion[i], (offset - start[i]).sqrMagnitude);
        }
#if POLYSPECS_RIDGELINE_PLAYER && !UNITY_EDITOR
        // The foreground camera first marks the actor visible after
        // LateUpdate. Keep the same initial bind pose in batch mode, then
        // evaluate offscreen, where no camera will issue that notification.
        if (Application.isBatchMode && frame == 1)
            animator.cullingMode = AnimatorCullingMode.AlwaysAnimate;
#endif
        Check(count == frame * Width, "actor sample length");
        if ((frame & 3) == 0) sections[stage++] = count;
        if (frame != Frames) return;
        controls.running = false;
        Check(far > 2, "walk across the playground");
        Check(fast > 3, "sprint");
        Check(peak > .7f && air, "airborne jump");
        Check(landed, "landing");
        // A valid state machine can keep stepping while visibility culls
        // every Transform write. Check all eight joints independently.
        for (int i = 0; i < joints.Length; i++)
            Check(motion[i] > .0001f, "stationary tracked joint");
        Check(motor.isGrounded && game.Grounded, "rest");
        complete = string.IsNullOrEmpty(failure);
    }
}
