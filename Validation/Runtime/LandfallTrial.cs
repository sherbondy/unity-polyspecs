using System.Collections;
using UnityEngine;
using UnityEngine.AddressableAssets;
using UnityEngine.ResourceManagement.AsyncOperations;
using UnityEngine.ResourceManagement.ResourceProviders;
using UnityEngine.SceneManagement;

public sealed class LandfallTrial : MonoBehaviour
{
    public AssetReference jetty;
    public int checks,count,loads,unloads;
    public bool complete;
    [System.NonSerialized] public string failure;
    public float[] samples=new float[256];

    void Check(bool ok,string topic)
    {
        checks++;
        if(!ok && failure==null)failure=topic;
    }
    void Record(int value)=>samples[count++]=value;
    void Loaded(Scene scene,LoadSceneMode mode)
    {
        if(scene.name!="Jetty" && scene.name!="Quarry")return;
        loads++;
        Check(LandfallMarker.entered==loads && LandfallMarker.active==loads-unloads,"awake and enable");
        Record(scene.name=="Quarry"?11:12);
        Record((int)mode);
        Record(scene.rootCount);
        Check(scene.isLoaded && mode==LoadSceneMode.Additive,"load event");
    }
    void Unloaded(Scene scene)
    {
        if(scene.name!="Jetty" && scene.name!="Quarry")return;
        unloads++;
        Check(LandfallMarker.exited==unloads && LandfallMarker.active==loads-unloads,"disable and destroy");
        Record(scene.name=="Quarry"?21:22);
        Check(!scene.isLoaded,"unload event");
    }
    void Observe(Scene level)
    {
        Check(level.IsValid() && level.isLoaded,"ready");
        var roots=level.GetRootGameObjects();
        Record(roots.Length);
        Check(roots.Length==1 && roots[0].name==level.name+" marker","root");
        if(roots.Length==1)
        {
            Check(roots[0].scene==level,"owner");
            var marker=roots[0].GetComponent<LandfallMarker>();
            Check(marker && marker.ready && marker.delivery==(level.name=="Quarry"?3:7),"level script");
            Record(marker?marker.delivery:0);
            Record(Mathf.RoundToInt(roots[0].transform.position.x*1000));
        }
    }

    IEnumerator Start()
    {
        LandfallMarker.entered=LandfallMarker.active=LandfallMarker.exited=0;
        var start=SceneManager.GetActiveScene();
        int before=SceneManager.sceneCount;
        SceneManager.sceneLoaded+=Loaded;
        SceneManager.sceneUnloaded+=Unloaded;
        var init=Addressables.InitializeAsync(false);
        yield return init;
        Check(init.Status==AsyncOperationStatus.Succeeded,"init");

        var locations=Addressables.LoadResourceLocationsAsync("coast",typeof(SceneInstance));
        yield return locations;
        Record(locations.Result.Count);
        Check(locations.Result.Count==2,"locations");
        if(locations.Result.Count!=2)yield break;
        var quarry=locations.Result[0];
        if(quarry.PrimaryKey!="port/Quarry")quarry=locations.Result[1];
        Check(quarry.PrimaryKey=="port/Quarry","location");
        var first=Addressables.LoadSceneAsync(quarry,LoadSceneMode.Additive,false,74);
        var empty=default(SceneInstance);
        Check(!empty.Scene.IsValid() && !empty.Scene.isLoaded,"default scene");
        // The Editor can reach the activation gate before LoadSceneAsync returns.
        Check(first.IsDone ? first.Result.Scene.IsValid() && !first.Result.Scene.isLoaded :
            first.Result.Equals(empty),"activation gate result");
        yield return first;
        Check(first.IsDone && first.Status==AsyncOperationStatus.Succeeded,"held handle");
        var instance=first.Result;
        var level=instance.Scene;
        Record((int)first.Status);
        Record(level.IsValid()?1:0);
        Record(level.isLoaded?1:0);
        Record(loads);
        Check(level.IsValid() && !level.isLoaded && loads==0,"held");
        Check(SceneManager.GetActiveScene()==start && !GameObject.Find("Quarry marker"),"hidden");
        var activation=instance.ActivateAsync();
        Record(activation.priority);
        Check(activation.priority==74,"priority");
        yield return activation;
        Check(activation.isDone && loads==1,"activated");
        Check(first.Result.Equals(instance) && first.Result.GetHashCode()==instance.GetHashCode(),"identity");
        Observe(level);
        Check(SceneManager.GetActiveScene()==start,"additive");
        Record(SceneManager.sceneCount-before);

        var second=jetty.LoadSceneAsync(LoadSceneMode.Additive);
        yield return second;
        var pier=second.Result.Scene;
        Check(jetty.IsValid() && jetty.IsDone && jetty.Asset==null,"reference");
        Observe(pier);
        Record(SceneManager.sceneCount-before);
        Check(!instance.Equals(second.Result) && pier!=level,"distinct");
        Check(SceneManager.SetActiveScene(pier) && SceneManager.GetActiveScene()==pier,"active");
        Check(SceneManager.SetActiveScene(start),"return");
        var release=Addressables.UnloadSceneAsync(instance,UnloadSceneOptions.None,false);
        yield return release;
        Record((int)release.Status);
        Record(SceneManager.sceneCount-before);
        Check(release.Status==AsyncOperationStatus.Succeeded && !first.IsValid(),"release by instance");
        Check(!level.isLoaded && !GameObject.Find("Quarry marker"),"clean level");
        Addressables.Release(release);
        yield return jetty.UnLoadScene();
        Check(!pier.isLoaded && !second.IsValid() && !jetty.IsValid(),"unload reference");
        Record(SceneManager.sceneCount-before);

        var owned=Addressables.LoadSceneAsync("port/Quarry",new LoadSceneParameters(LoadSceneMode.Additive),
            SceneReleaseMode.OnlyReleaseSceneOnHandleRelease,true,36);
        yield return owned;
        var saved=owned.Result.Scene;
        Observe(saved);
        yield return SceneManager.UnloadSceneAsync(saved);
        Record(owned.IsValid()?1:0);
        Check(owned.IsValid() && !saved.isLoaded,"manual ownership");
        Addressables.Release(owned);

        var final=Addressables.LoadSceneAsync("port/Jetty",LoadSceneMode.Additive);
        yield return final;
        Observe(final.Result.Scene);
        AsyncOperationHandle untyped=final;
        var last=Addressables.UnloadSceneAsync(untyped,false);
        yield return last;
        Check(last.Status==AsyncOperationStatus.Succeeded && !final.IsValid(),"untyped release");
        Addressables.Release(last);
        var parameters = new LoadSceneParameters(LoadSceneMode.Additive);
        const SceneReleaseMode releaseWithScene = SceneReleaseMode.ReleaseSceneWhenSceneUnloaded;
        const SceneReleaseMode keep = SceneReleaseMode.OnlyReleaseSceneOnHandleRelease;
        for (int i = 0; i < 5; i++)
        {
            AsyncOperationHandle<SceneInstance> visit;
            switch (i)
            {
                case 0:
                    visit=Addressables.LoadSceneAsync("port/Jetty",LoadSceneMode.Additive,releaseWithScene);
                    break;
                case 1:
                    visit=Addressables.LoadSceneAsync("port/Jetty",parameters);
                    break;
                case 2:
                    visit=Addressables.LoadSceneAsync(quarry,LoadSceneMode.Additive,releaseWithScene);
                    break;
                case 3:
                    visit=Addressables.LoadSceneAsync(quarry,parameters);
                    break;
                default:
                    visit=Addressables.LoadSceneAsync(quarry,parameters,keep,false,47);
                    break;
            }
            yield return visit;
            Check(visit.Status==AsyncOperationStatus.Succeeded && visit.IsDone,"revisit");
            var destination=visit.Result.Scene;
            if(i==4)
            {
                var gate=visit.Result.ActivateAsync();
                Check(!destination.isLoaded && gate.priority==47,"held revisit");
                yield return gate;
            }
            Observe(destination);
            Check(destination.name==(i<2?"Jetty":"Quarry") && SceneManager.GetSceneByName(destination.name)==destination,
                "destination");
            AsyncOperationHandle<SceneInstance> leaving;
            if(i==0)leaving=Addressables.UnloadSceneAsync(visit.Result,false);
            else if(i==1)leaving=Addressables.UnloadSceneAsync((AsyncOperationHandle)visit,UnloadSceneOptions.None,false);
            else leaving=Addressables.UnloadSceneAsync(visit,false);
            yield return leaving;
            Record((int)leaving.Status);
            Record(SceneManager.sceneCount-before);
            Check(leaving.Status==AsyncOperationStatus.Succeeded && !visit.IsValid(),"released");
            Check(!destination.isLoaded && SceneManager.sceneCount==before,"departed");
            Addressables.Release(leaving);
        }
        Addressables.Release(locations);
        Addressables.Release(init);
        SceneManager.sceneLoaded-=Loaded;
        SceneManager.sceneUnloaded-=Unloaded;
        Record(loads);
        Record(unloads);
        Record(SceneManager.sceneCount-before);
        Check(loads==9 && unloads==9 && SceneManager.sceneCount==before,"counts");
        Check(SceneManager.GetActiveScene()==start && !GameObject.Find("Jetty marker"),"restored");
        complete=true;
    }
}
