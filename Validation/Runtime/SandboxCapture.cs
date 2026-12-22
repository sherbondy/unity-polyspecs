#if POLYSPECS_SANDBOX_PLAYER && UNITY_STANDALONE_OSX && UNITY_6000_7_OR_NEWER && !UNITY_EDITOR
using UnityEngine;
using UnityEngine.SceneManagement;
using System;
using System.Globalization;
using UnityEngine.UIElements;
using Unity.U2D.Physics;

// This observer is compiled into the macOS reference player only.
[DefaultExecutionOrder(-30000)]
sealed class SandboxCapture : MonoBehaviour
{
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Boot()
    {
        if(!Application.isBatchMode||SceneManager.GetActiveScene().name!="Sandbox")return;
        var route=Environment.GetEnvironmentVariable("POLYSPECS_SANDBOX_CASES");
        if(string.IsNullOrWhiteSpace(route))return;
        var w=UnityEngine.Object.FindFirstObjectByType<SandboxManager>();
        var cases=route.Split(';');
        w.StartScene=cases[0];
        Time.captureDeltaTime=1f/60;
        var c=new GameObject("Reader").AddComponent<SandboxCapture>();
        c.manager=w;c.cases=cases;c.previous=Time.realtimeSinceStartupAsDouble;
    }
    SandboxManager manager;
    string[] cases;
    int seen,index;
    double previous;
    bool done;
    void LateUpdate()
    {
        if(done)return;
        if(Time.realtimeSinceStartupAsDouble>previous+25){
            Debug.LogError("Sandbox-timeout "+cases[index]);Application.Quit(2);done=true;return;
        }
        if(manager.SceneManifest.LoadedSceneName!=cases[index])return;
        if(++seen!=10)return;
        var c=PhysicsWorld.defaultWorld.counters;
        var active=UnityEngine.Object.FindObjectsByType<SandboxExampleBehaviour>(FindObjectsInactive.Exclude,FindObjectsSortMode.None);
        if(active.Length!=1)throw new InvalidOperationException("Multiple or missing examples");
        string fields=string.Join("|",index,cases[index],Time.frameCount,active[0].GetType().Name,c.bodyCount,c.shapeCount,c.jointCount,c.contactCount);
        using(var bodies=PhysicsWorld.defaultWorld.GetBodies(Unity.Collections.Allocator.Temp)){
            int count=Math.Min(8,bodies.Length);
            for(int i=0;i<count;i++){
                var b=bodies[count==1?0:(bodies.Length-1)*i/(count-1)];
                var p=b.position;
                var d=b.rotation.direction;
                foreach(var v in new[]{p.x,p.y,d.x,d.y})
                    fields+="|"+v.ToString("R",CultureInfo.InvariantCulture);
            }
        }
        Debug.Log("Sandbox-visit "+fields);
        previous=Time.realtimeSinceStartupAsDouble;seen=0;
        if(++index==cases.Length){done=true;Application.Quit();return;}
        var panel=manager.GetComponent<UIDocument>().rootVisualElement;
        var choices=panel.Q<DropdownField>("scenes");
        var category=panel.Q<DropdownField>("scene-categories");
        if(!manager.SceneManifest.TryGetSceneItem(cases[index],out var item))
            throw new InvalidOperationException("Unknown example "+cases[index]);
        category.value=item.Category;
        choices.value=cases[index];
    }
}
#endif
