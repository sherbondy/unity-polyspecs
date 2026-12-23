#if UNITY_6000_7_OR_NEWER
using System.Collections.Generic;
using UnityEngine;

// Exercise the original VR scene and record consequences of input. The
// scene owns the raycast, agent destination, trigger, wave and ammunition.
[DefaultExecutionOrder(-30000)]
public sealed class SentryTrial : MonoBehaviour
{
    public const int Frames = 360;
    public int frame, observed;
    public int state, navigations, presses, releases, enemies, shots;
    public Vector2 stick;
    public Vector3 position, muzzle;
    public float health;
    public bool onMesh, menu;
    public string wave;
    readonly HashSet<ImpartImpulse> observedShots = new HashSet<ImpartImpulse>();
    FireBullet weapon;

    void Awake() => Random.InitState(1812);

    void Start()
    {
        var input = GameManager.instance.inputAbstraction;
        input.NavActive += () => ++navigations;
        input.FireActive += () => ++presses;
        input.FireInactive += () => ++releases;
        input.AxisChanged += value => stick = value;
    }

    void Update()
    {
        if (frame >= Frames) return;
        ++frame;
        var game = GameManager.instance;
        // Simulate a head pose aimed through the pad onto the floor.
        var camera = Camera.main.transform;
        var pad = game.startGameTrigger.transform.position;
        pad.y = game.playerSpawn.position.y;
        camera.LookAt(pad);
#if POLYSPECS_SENTRY_PLAYER && UNITY_STANDALONE_OSX && !UNITY_EDITOR
        // The batch player has no VR controller. Onslaught also exposes an
        // AR input surface. Feed just those inputs on the desktop side.
        var input = game.inputAbstraction;
        if (frame == 12) input.ARSetNav();
        if (frame == 146 || frame == 244)
        {
            var heading = new Vector2(camera.forward.x, camera.forward.z).normalized;
            var aim = frame == 146 ? new Vector2(0.8f, 0.6f) : new Vector2(-0.6f, 0.8f);
            input.ARSetFireDirection(new Vector2(aim.x * heading.y - aim.y * heading.x,
                aim.x * heading.x + aim.y * heading.y));
            input.ARSetFire();
        }
        if (frame == 208 || frame == 306) input.ARUnsetFire();
#endif
    }

    void LateUpdate()
    {
        if (observed == frame) return;
        var game = GameManager.instance;
        var player = game.player;
        state = (int)game.state;
        menu = game.startGameTrigger.gameObject.activeInHierarchy;
        position = player.transform.position;
        onMesh = player.GetComponent<UnityEngine.AI.NavMeshAgent>().isOnNavMesh;
        health = player.GetComponent<Player>().healthValue;
        wave = game.waveManager.waveDisplayText.text;
        if (!weapon) weapon = player.GetComponentInChildren<FireBullet>();
        muzzle = weapon.transform.forward;
        enemies = FindObjectsByType<WaveEnemy>(FindObjectsSortMode.None).Length;
        foreach (var bullet in FindObjectsByType<ImpartImpulse>(FindObjectsSortMode.None))
            if (observedShots.Add(bullet)) ++shots;
        observed = frame;
    }
}
#endif
