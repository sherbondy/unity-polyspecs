#if POLYSPECS_WORK_PLAYER && UNITY_STANDALONE_OSX && UNITY_6000_7_OR_NEWER && !UNITY_EDITOR
using UnityEngine;
using UnityEngine.SceneManagement;
using System;
using System.Linq;
using UnityEngine.UIElements;
using Unity.U2D.Physics;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;

// Standalone measurement code, excluded from the exported game.
[DefaultExecutionOrder(-30000)]
sealed class WorkshopCapture : MonoBehaviour
{
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Boot(){
        if(!Application.isBatchMode||SceneManager.GetActiveScene().name!="Workshop")return;
        var route=Environment.GetEnvironmentVariable("POLYSPECS_WORKSHOP_CASES");
        if(string.IsNullOrWhiteSpace(route))return;
        var w=UnityEngine.Object.FindFirstObjectByType<WorkshopManager>();
        var cases=route.Split(';');
        w.StartScene=cases[0];
        Time.captureDeltaTime=1f/60;
        var c=new GameObject("Reader").AddComponent<WorkshopCapture>();
        c.manager=w;c.cases=cases;c.previous=Time.realtimeSinceStartupAsDouble;
        int.TryParse(Environment.GetEnvironmentVariable("POLYSPECS_BALL_FRAMES"),out c.playFrames);
        if(c.playFrames>0)c.pad=InputSystem.AddDevice<Keyboard>();
        SceneManager.sceneLoaded+=(scene,mode)=>Debug.Log("Workshop-load "+Time.frameCount+" "+scene.name+" active="+SceneManager.GetActiveScene().name);
        SceneManager.activeSceneChanged+=(p,n)=>Debug.Log("Workshop-active "+Time.frameCount+" "+n.name);
    }
    WorkshopManager manager;
    string[] cases;
    int seen,index;
    double previous;
    bool done;
    int playFrames;
    Keyboard pad;
    bool ReadFrame(string name){
        ++seen;
        var mouse=Mouse.current;
        if(seen==1){
            Vector2 cursor=mouse==null?new Vector2(-1,-1):mouse.position.ReadValue();
            Debug.Log("Workshop-pointer "+name+" "+Screen.width+" "+Screen.height+" "+cursor.x+" "+cursor.y+" "+Time.fixedTime);
        }
        if(name!="Pinball"||playFrames==0)return seen>=10;
        var c=PhysicsWorld.defaultWorld.counters;
        using(var items=PhysicsWorld.defaultWorld.GetBodies(Unity.Collections.Allocator.Temp)){
            var line=new System.Text.StringBuilder();
            line.Append("Workshop-ball ").Append(seen).Append(' ').Append(pad.spaceKey.isPressed?1:0).Append(' ').Append(c.contactCount);
            void Add(float f)=>line.Append(' ').Append(f.ToString("R",System.Globalization.CultureInfo.InvariantCulture));
            for(int i=0;i<items.Length;i++){
                var b=items[i];
                var p=b.position;var r=b.rotation.direction;
                Add(p.x);Add(p.y);Add(r.x);Add(r.y);
            }
            Debug.Log(line);
        }
        int next=seen+1;
        bool press=(next>=20&&next<36)||(next>=83&&next<94)||(next>=151&&next<169)||(next>=196&&next<205)||(next>=238&&next<251)||(next>=284&&next<298);
        InputSystem.QueueStateEvent(pad,press?new KeyboardState(Key.Space):default(KeyboardState));
        return seen>=playFrames;
    }
    void LateUpdate(){
        if(done)return;
        var name=SceneManager.GetActiveScene().name;
        if(Time.realtimeSinceStartupAsDouble>previous+20){
            Debug.Log("Workshop-timeout "+cases[index]+" active="+name);
            Application.Quit(2);done=true;return;
        }
        if(name!=cases[index].Replace(" ",""))return;
        if(!ReadFrame(name))return;
        var scene=SceneManager.GetActiveScene();
        var roots=scene.GetRootGameObjects();
        var baseScene=SceneManager.GetSceneByName("Workshop");
        var c=PhysicsWorld.defaultWorld.counters;
        int clones(GameObject[] r)=>r.Count(x=>x.name.EndsWith("(Clone)",StringComparison.Ordinal));
        var all=baseScene.GetRootGameObjects();
        Debug.Log("Workshop-visit "+string.Join("|",index,cases[index],Time.frameCount,c.bodyCount,c.shapeCount,c.jointCount,c.contactCount,roots.Length,clones(roots),clones(all),all.Length-1));
        previous=Time.realtimeSinceStartupAsDouble;seen=0;
        if(++index==cases.Length){done=true;Application.Quit();return;}
        var panel=manager.GetComponent<UIDocument>().rootVisualElement;
        var choices=panel.Q<DropdownField>("scenes");
        var category=panel.Q<DropdownField>("scene-categories");
        if(!manager.Manifest.TryGetExample(cases[index],out var item))throw new InvalidOperationException("unknown "+cases[index]);
        category.value=item.category;
        choices.value=cases[index];
    }
}
#endif
