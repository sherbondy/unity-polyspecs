using System;
using System.Collections;
using UnityEngine;
using UnityEngine.SceneManagement;

// Three additive and single-load levels. Only this controller is persistent.
public sealed class CapacityTrial : MonoBehaviour
{
    public int checks;
    public string summary;

    public bool level;
    int awakeFrame, total, passes;

    void Awake()
    {
        if (!level) return;
        awakeFrame = Time.frameCount;
        passes++;
    }

    static int Accumulate(int seed)
    {
        int value = seed;
        for (int i = 0; i < 131072; ++i)
            value += (i + seed) & 31;
        return value;
    }

    static float Average(int value)
    {
        return (Accumulate(value) - value) / 131072f;
    }

    void OnEnable()
    {
        if (!level) return;
        total = Accumulate(passes);
        if (Time.frameCount == awakeFrame && Average(total) == 15.5f)
            passes++;
    }

    bool Valid()
    {
        return total == 2031617 && passes == 2;
    }

    void Check(bool ok)
    {
        if (!ok) throw new InvalidOperationException("Capacity step " + checks);
        checks++;
    }

    Transform Inspect(string name, int rows)
    {
        var grid = GameObject.Find(name).transform;
        Check(grid.GetComponent<CapacityTrial>().Valid());
        Check(grid.childCount == rows);
        var row = grid.GetChild(rows - 1);
        Check(row.childCount == 127);
        var end = row.GetChild(126);
        Check(end.parent == row);
        Check(end.position == new Vector3(rows - 1, 0, 126));
        Check(end.gameObject.scene.name == name);
        return end;
    }

    IEnumerator Start()
    {
        if (level) yield break;
        DontDestroyOnLoad(gameObject);
        Check(SceneManager.GetActiveScene().name == "Station");
        var start = Inspect("Station", 32);
        yield return SceneManager.LoadSceneAsync("Ridge", LoadSceneMode.Single);
        Check(!start && !GameObject.Find("Station"));
        Check(SceneManager.GetActiveScene().name == "Ridge");
        var ridge = Inspect("Ridge", 160);
        var first = SceneManager.GetActiveScene();
        int count = SceneManager.sceneCount;
        yield return SceneManager.LoadSceneAsync("Basin", LoadSceneMode.Additive);
        Check(SceneManager.sceneCount == count + 1 && first.isLoaded);
        Check(ridge && ridge.gameObject.scene == first);
        var basin = Inspect("Basin", 95);
        var second = SceneManager.GetSceneByName("Basin");
        Check(SceneManager.SetActiveScene(second));
        yield return SceneManager.UnloadSceneAsync(first);
        Check(!ridge && basin && !first.isLoaded && second.isLoaded);
        Check(SceneManager.sceneCount == count);
        yield return SceneManager.LoadSceneAsync("Ridge", LoadSceneMode.Additive);
        Check(Inspect("Ridge", 160) != ridge);
        Check(SceneManager.GetActiveScene() == second && basin);
        yield return SceneManager.LoadSceneAsync("Basin", LoadSceneMode.Single);
        Check(!basin && !GameObject.Find("Ridge"));
        Check(SceneManager.sceneCount == count && SceneManager.GetActiveScene().name == "Basin");
        Inspect("Basin", 95);
        summary = "Capacity PASS";
    }
}
