using UnityEngine;

public sealed class WakeTrial : MonoBehaviour
{
    public bool run;
    public int checks;
    public string summary;
    public static string trace;
    public static void Mark(string value) => trace += value;
    GameObject group, host, nested;
    int stage;
    void Record(string expected)
    {
        if (trace != expected)
            throw new System.InvalidOperationException("Wake callback sequence " + checks + " was " + trace);
        checks++;
        trace = "";
    }
    void Update()
    {
        if (!run) return;
        if (stage++ == 0)
        {
            trace = "";
            group = new GameObject("Group");
            group.SetActive(false);
            group.transform.SetParent(transform, false);
            group.AddComponent<WakeLast>();
            group.AddComponent<WakeMiddle>();
            group.AddComponent<WakeFirst>();
            group.SetActive(true);
            Record("aEeEaMeMaLeL");
        }
        else if (stage == 2)
        {
            Record("sEsMsL");
            group.SetActive(false);
            Record("dLdMdE");
            group.SetActive(true);
            Record("eEeMeL");
            host = new GameObject("Host");
            host.SetActive(false);
            host.transform.SetParent(transform, false);
            host.AddComponent<WakeLast>();
            nested = new GameObject("Nested");
            nested.transform.SetParent(host.transform, false);
            nested.AddComponent<WakeMiddle>();
            nested.AddComponent<WakeFirst>();
            host.SetActive(true);
            Record("aEeEaMeMaLeL");
        }
        else if (stage == 3)
        {
            Record("sEsMsL");
            host.SetActive(false);
            Record("dMdEdL");
            nested.transform.SetParent(transform, false);
            Record("eEeM");
            nested.transform.SetParent(host.transform, false);
            Record("dMdE");
            host.SetActive(true);
            Record("eEeMeL");
            Destroy(group);
            Record("dLdMdE");
        }
        else if (stage == 4)
        {
            Record("xLxMxE");
            group = new GameObject("Separate");
            group.SetActive(false);
            group.transform.SetParent(transform, false);
            group.AddComponent<WakeLast>();
            group.SetActive(true);
            var second = new GameObject("Second");
            second.SetActive(false);
            second.transform.SetParent(transform,false);
            second.AddComponent<WakeFirst>();
            second.SetActive(true);
            Record("aLeLaEeE");
        }
        else if (stage == 5)
        {
            Record("sLsE");
            summary = "Wake PASS";
            run = false;
        }
    }
}
