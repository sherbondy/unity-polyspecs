using System;
using UnityEngine;

// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class ShaleTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[13];
    public float[] samples = new float[1024];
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
    void Note(Vector2 v) { Note(v.x); Note(v.y); }
    void Note(Vector3 v) { Note(v.x); Note(v.y); Note(v.z); }
    void Note(Quaternion v) { Note(v.x); Note(v.y); Note(v.z); Note(v.w); }
    void Note(Rect v) { Note(v.x); Note(v.y); Note(v.width); Note(v.height); }
    void End() => sections[stage++] = count;

    public Rigidbody2D first, second;

    void Layers(int a, int b, int c)
    {
        foreach (int i in new[]{a,b,c})
        {
            int mask = Physics2D.GetLayerCollisionMask(i);
            foreach (int j in new[]{a,b,c})
            {
                bool collides = (mask & (1 << j)) != 0;
                Note(collides);
                Note(Physics2D.GetIgnoreLayerCollision(i, j));
                Check(collides == !Physics2D.GetIgnoreLayerCollision(j, i), "symmetric masks");
            }
        }
        End();
    }

    void Record()
    {
        Note(first.position); Note(second.position);
        Note(first.linearVelocity); Note(second.linearVelocity);
        Note(Physics2D.simulationLayers.value);
        End();
    }

    void Start()
    {
        Physics2D.simulationMode = SimulationMode2D.Script;
        Physics2D.gravity = Vector2.zero;
        Physics2D.useSubStepping = false;
        Physics2D.autoSyncTransforms = false;
        Physics2D.callbacksOnDisable = true;
        Physics2D.reuseCollisionCallbacks = false;
        Physics2D.velocityIterations = 10;
        Physics2D.positionIterations = 4;
        Physics2D.maxLinearCorrection = .3f;
        Physics2D.maxAngularCorrection = 6;
        Physics2D.maxTranslationSpeed = 80;
        Physics2D.maxRotationSpeed = 300;
        Physics2D.defaultContactOffset = .0125f;
        Physics2D.bounceThreshold = 2;
        Physics2D.baumgarteScale = .3f;
        Physics2D.baumgarteTOIScale = .6f;
        Physics2D.timeToSleep = .625f;
        Physics2D.linearSleepTolerance = .012f;
        Physics2D.angularSleepTolerance = 3;
        Physics2D.minSubStepFPS = 64;
        Physics2D.maxSubStepCount = 8;
        Physics2D.useSubStepContacts = true;
        Note(Physics2D.gravity); Note(Physics2D.autoSyncTransforms);
        Note(Physics2D.callbacksOnDisable); Note(Physics2D.reuseCollisionCallbacks);
        Note(Physics2D.velocityIterations); Note(Physics2D.positionIterations);
        Note(Physics2D.maxLinearCorrection); Note(Physics2D.maxAngularCorrection);
        Note(Physics2D.maxTranslationSpeed); Note(Physics2D.maxRotationSpeed);
        Note(Physics2D.defaultContactOffset); Note(Physics2D.bounceThreshold);
        Note(Physics2D.baumgarteScale); Note(Physics2D.baumgarteTOIScale);
        Note(Physics2D.timeToSleep); Note(Physics2D.linearSleepTolerance);
        Note(Physics2D.angularSleepTolerance); Note(Physics2D.minSubStepFPS);
        Note(Physics2D.maxSubStepCount); Note(Physics2D.useSubStepContacts);
        End();
        const int a = 8, b = 9, c = 31;
        Physics2D.SetLayerCollisionMask(a, (1 << a) | (1 << c));
        Layers(a, b, c);
        Physics2D.IgnoreLayerCollision(a, c);
        Layers(a, b, c);
        Physics2D.IgnoreLayerCollision(b, a, false);
        Layers(a, b, c);
        Physics2D.SetLayerCollisionMask(c, (1 << a) | (1 << b));
        Layers(a, b, c);
        int invalid = 0;
        try { Physics2D.SetLayerCollisionMask(32, 0); } catch (ArgumentOutOfRangeException) { invalid++; }
        try { Physics2D.GetLayerCollisionMask(-1); } catch (ArgumentOutOfRangeException) { invalid++; }
        try { Physics2D.IgnoreLayerCollision(0, -1); } catch (ArgumentOutOfRangeException) { invalid++; }
        try { Physics2D.GetIgnoreLayerCollision(32, 31); } catch (ArgumentOutOfRangeException) { invalid++; }
        Note(invalid); Check(invalid == 4, "out of range layers"); End();

        first.linearVelocity = new Vector2(4, 0);
        second.linearVelocity = new Vector2(-4, 0);
        Physics2D.simulationLayers = 1 << a;
        Physics2D.SyncTransforms();
        Record();
        const float delta = 1f / 32f;
        Note(Physics2D.Simulate(delta, 1 << b));
        Record();
        Note(Physics2D.Simulate(delta));
        Record();
        Note(Physics2D.defaultPhysicsScene.Simulate(delta, 1 << a));
        Record();
        Note(Physics2D.defaultPhysicsScene.Simulate(delta));
        Record();
        Physics2D.simulationLayers = 0;
        Note(Physics2D.Simulate(delta));
        Record();
        Physics2D.useSubStepping = true;
        Note(Physics2D.useSubStepping);
        Note(Physics2D.Simulate(delta));
        Record();
        complete = true;
    }
}
