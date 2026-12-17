using System;
using System.Collections;
using UnityEngine;
using UnityEngine.SceneManagement;

public sealed class SceneCopiesTrial : MonoBehaviour
{
    public bool cargo;
    public Transform mast;
    public Camera view;
    public string assetPath;
    public string directory;
    public int checks;
    public string summary;
    int arrivals;
    int exits;

    void Check(bool success)
    {
        if (!success) throw new InvalidOperationException("SceneCopies step " + checks);
        ++checks;
    }

    void Arrival(Scene level, LoadSceneMode mode)
    {
        if (mode == LoadSceneMode.Additive) ++arrivals;
    }

    void Exit(Scene level) { ++exits; }

    SceneCopiesTrial FindCargo(Scene level)
    {
        foreach (var item in level.GetRootGameObjects())
        {
            var box = item.GetComponent<SceneCopiesTrial>();
            if (box && box.cargo) return box;
        }
        throw new InvalidOperationException("Missing cargo");
    }

    IEnumerator Start()
    {
        if (cargo) yield break;
        var entry = gameObject.scene;
        int count = SceneManager.sceneCount;
        SceneManager.sceneLoaded += Arrival;
        SceneManager.sceneUnloaded += Exit;
        try
        {
            var runtime = SceneManager.CreateScene("Transit");
            Check(runtime.isLoaded && arrivals == 0);
            yield return SceneManager.UnloadSceneAsync(runtime);
            Check(!runtime.IsValid() && exits == 1);

            string relative = directory + "/cOvE";
            int index = SceneUtility.GetBuildIndexByScenePath(assetPath);
            Check(index >= 0 && SceneUtility.GetScenePathByBuildIndex(index) == assetPath);
            Check(SceneUtility.GetBuildIndexByScenePath(relative) == index);
            Check(Application.CanStreamedLevelBeLoaded(relative));
            Check(Application.CanStreamedLevelBeLoaded("cove"));
            Check(!Application.CanStreamedLevelBeLoaded("Cove.unity"));
            Check(!Application.CanStreamedLevelBeLoaded("Assets/" + relative));

            yield return SceneManager.LoadSceneAsync(relative, LoadSceneMode.Additive);
            yield return SceneManager.LoadSceneAsync(index, LoadSceneMode.Additive);
            Check(SceneManager.sceneCount == count + 2 && arrivals == 2);
            var first = SceneManager.GetSceneAt(count);
            var last = SceneManager.GetSceneAt(count + 1);
            Check(first != last && first.name == last.name && first.path == last.path);
            Check(first == SceneManager.GetSceneByName("Cove"));
            Check(first == SceneManager.GetSceneByBuildIndex(index));
            Check(first == SceneManager.GetSceneByPath(assetPath));
            Check(first == SceneManager.GetSceneByName("Assets/" + relative));
            Check(!SceneManager.GetSceneByName(assetPath).IsValid());

            var a = FindCargo(first);
            var b = FindCargo(last);
            Check(a != b && a.mast != b.mast && a.view != b.view);
            Check(a.mast.parent == a.transform && b.mast.parent == b.transform);
            Check(a.view.gameObject.scene == first && b.view.gameObject.scene == last);
            b.mast.localPosition = Vector3.up;
            Check(a.mast.localPosition == Vector3.zero && b.mast.localPosition == Vector3.up);
            Check(SceneManager.SetActiveScene(last));
            yield return SceneManager.UnloadSceneAsync("Cove");
            Check(!first.isLoaded && last.isLoaded && exits == 2);
            Check(!a && b && b.mast && b.view);
            Check(SceneManager.GetActiveScene() == last && SceneManager.GetSceneByName("Cove") == last);
            Check(SceneManager.SetActiveScene(entry));
            yield return SceneManager.UnloadSceneAsync(last);
            Check(!b && exits == 3 && SceneManager.sceneCount == count);
            summary = "SceneCopies PASS";
        }
        finally
        {
            SceneManager.sceneLoaded -= Arrival;
            SceneManager.sceneUnloaded -= Exit;
        }
    }
}
