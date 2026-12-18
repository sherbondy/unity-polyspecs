using System;
using UnityEngine;

// A static volume, a controller and no Rigidbody, as in a checkpoint
// or respawn trigger. Both participants keep independent event counts.
public sealed class GateTrial : MonoBehaviour
{
    public bool run;
    public int checks;
    public string summary;
    Collider expected;
    int entered, stayed, exited, mismatch;

    void OnTriggerEnter(Collider other)
    {
        if (other != expected || other.attachedRigidbody != null) mismatch++;
        entered++;
    }

    void OnTriggerStay(Collider other)
    {
        if (other != expected || entered != exited + 1) mismatch++;
        stayed++;
    }

    void OnTriggerExit(Collider other)
    {
        if (other != expected) mismatch++;
        exited++;
    }

    void Check(bool ok)
    {
        if (!ok) throw new InvalidOperationException("Gate step " + checks);
        checks++;
    }

    void Counts(GateTrial side, int enter, int stay, int exit)
    {
        Check(side.entered == enter);
        Check(side.stayed == stay);
        Check(side.exited == exit);
        Check(side.mismatch == 0);
    }

    void Step(GateTrial sensor, GateTrial walker, int enter, int stay, int exit)
    {
        Physics.SyncTransforms();
        Physics.Simulate(.02f);
        Counts(sensor, enter, stay, exit);
        Counts(walker, enter, stay, exit);
    }

    void Start()
    {
        if (!run) return;
        var mode = Physics.simulationMode;
        var a = new GameObject("Checkpoint");
        var b = new GameObject("Character");
        try
        {
            Physics.simulationMode = SimulationMode.Script;
            var box = a.AddComponent<BoxCollider>();
            box.size = new Vector3(3, 3, 3);
            box.isTrigger = true;
            var driver = b.AddComponent<CharacterController>();
            driver.radius = .35f;
            driver.height = 1.7f;
            var sensor = a.AddComponent<GateTrial>();
            var walker = b.AddComponent<GateTrial>();
            sensor.expected = driver;
            walker.expected = box;

            Step(sensor, walker, 1, 1, 0);
            Step(sensor, walker, 1, 2, 0);
            driver.Move(Vector3.right * .5f);
            Step(sensor, walker, 1, 3, 0);
            driver.Move(Vector3.right * 3);
            // Move supplies a kinematic target. Unity reports the exit one
            // step later, while direct Transform assignments teleport.
            Step(sensor, walker, 1, 4, 0);
            Step(sensor, walker, 1, 4, 1);
            b.transform.position = new Vector3(.2f, 0, 0);
            Step(sensor, walker, 2, 5, 1);
            a.transform.position = Vector3.up * 4;
            Step(sensor, walker, 2, 5, 2);
            a.transform.position = Vector3.zero;
            Step(sensor, walker, 3, 6, 2);
            b.transform.position = Vector3.right * 4;
            Step(sensor, walker, 3, 6, 3);
            driver.Move(Vector3.left * 1.1f);
            driver.Move(Vector3.left * 2.7f);
            Step(sensor, walker, 3, 6, 3);
            Step(sensor, walker, 4, 7, 3);
            driver.Move(Vector3.right * 5);
            b.transform.position = new Vector3(.2f, 0, 0);
            Step(sensor, walker, 4, 8, 3);
            Check(b.GetComponent<Rigidbody>() == null);
            Check(b.GetComponent<Collider>() == driver);
            Check((b.transform.position - new Vector3(.2f, 0, 0)).sqrMagnitude < .000001f);
            summary = "Gate PASS";
        }
        finally
        {
            DestroyImmediate(a);
            DestroyImmediate(b);
            Physics.simulationMode = mode;
        }
    }
}
