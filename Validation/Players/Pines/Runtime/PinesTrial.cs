using System;
using UnityEngine;
using Platformer.Mechanics;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
// This client uses public Unity APIs. The desktop and Lens recorders are
// separate from the gameplay code and have no expected poses or samples.
[DefaultExecutionOrder(28000)]
public sealed class PinesTrial : MonoBehaviour
{
    public PlayerController player;
    public GameController game;
    public Rigidbody2D motor;
    public Animator anim;
    public SpriteRenderer photo;
    public TokenInstance[] tokens;
    public Camera follow;
    public CapsuleCollider2D enemyCollider;
    const int frames=160;
    int tick, active, picked;
    float high, far;
    bool grounded, jump, landed, facingLeft;
    Keyboard pad;

    public int count, stage, checks;
    public int[] sections = new int[40];
    public float[] samples = new float[6144];
    public string failure;
    public bool complete;

    void Check(bool success, string reason)
    {
        checks++;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Note(float x)
    {
        if (!float.IsFinite(x)) failure = "Nonfinite measurement";
        samples[count++] = x;
    }

    void Note(bool b) => Note(b ? 1f : 0f);
    void Note(Vector3 p) { Note(p.x); Note(p.y); Note(p.z); }
    void Note(Quaternion q) { Note(q.x); Note(q.y); Note(q.z); Note(q.w); }
    void End() => sections[stage++] = count;

    void Awake()
    {
        UnityEngine.Random.InitState(4072);
        pad=InputSystem.AddDevice<Keyboard>();
    }

    // One virtual keyboard drives the original project's actions in both
    // players. No writes to the controller, physics world or animation.
    void Update()
    {
        if (complete) return;
        tick++;
        bool run=tick>=19&&tick<76;
        bool back=tick>=16&&tick<19;
        bool leap=tick>=35&&tick<66;
        KeyboardState next;
        if (run) next=leap ? new KeyboardState(Key.D,Key.Space) : new KeyboardState(Key.D);
        else if (back) next=leap ? new KeyboardState(Key.A,Key.Space) : new KeyboardState(Key.A);
        else next=leap ? new KeyboardState(Key.Space) : new KeyboardState();
        InputSystem.QueueStateEvent(pad,next);
    }

    void LateUpdate()
    {
        if (complete) return;
        var p=player.transform.position;
        bool down=player.IsGrounded;
        far=Mathf.Max(far,p.x);
        high=Mathf.Max(high,p.y);
        if (down) grounded=true;
        if (grounded && player.jumpState==PlayerController.JumpState.InFlight) jump=true;
        if (jump && down) landed=true;
        if (photo.flipX) facingLeft=true;

        Check(game.model.player==player && player.collider2d.attachedRigidbody==motor,"Player identity");
        Check(photo.sprite!=null,"Missing player sprite");
        Note(p);
        Note(motor.position);
        Note(player.velocity);
        Note(down);
        Note((int)player.jumpState);
        Note(player.controlEnabled);
        Note(player.health.IsAlive);
        Note(photo.flipX);
        Note(anim.GetBool("grounded"));
        Note(anim.GetFloat("velocityX"));
        var state=anim.GetCurrentAnimatorStateInfo(0);
        Note(state.shortNameHash&65535);
        Note((state.shortNameHash>>16)&65535);
        Note(state.normalizedTime);
        Note(follow.transform.position);
        Note(follow.orthographicSize);
        Note(photo.sprite.rect.position);
        Note(follow.aspect);
        Note(enemyCollider.offset.y);
        Note(enemyCollider.size.x);
        Note(enemyCollider.size.y);
        if (tick%4!=0) return;
        active=picked=0;
        foreach (var t in tokens)
        {
            if (t.gameObject.activeSelf) active++;
            if (t.collected) picked++;
        }
        Note(active);
        Note(picked);
        End();
        if (tick==frames)
        {
            Check(far>5 && high>0 && grounded,"Movement");
            Check(jump && landed,"Jump and landing");
            Check(facingLeft,"Turn");
            Check(picked>0 && active<tokens.Length,"Token");
            InputSystem.RemoveDevice(pad);
            complete=true;
        }
    }
}
