#if POLYSPECS_IMPULSE_PLAYER && UNITY_STANDALONE_OSX && UNITY_6000_7_OR_NEWER && !UNITY_EDITOR
using UnityEngine;
using UnityEngine.Rendering.Universal;
using UnityEngine.UIElements;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using Unity.U2D.Physics;
using System;
using System.IO;
using System.Linq;
using System.Globalization;

// Input recording for the isolated Unity player only. Leave the game,
// menu handlers, frame loop and simulation in charge of every shot.
[DefaultExecutionOrder(30000)]
sealed class ImpulseCapture : MonoBehaviour
{
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Boot(){
        if(!Application.isBatchMode||UnityEngine.SceneManagement.SceneManager.GetActiveScene().name!="Shooter")return;
        var root=new DirectoryInfo(Application.dataPath);
        while(root!=null&&root.Name!="TestRun.app")root=root.Parent;
        var dest=root?.Parent?.FullName;
        if(dest==null||!dest.Contains("/.work/Unity67/Impulse/Builds/Performance-"))return;
        int off=0;
        foreach(var f in Resources.FindObjectsOfTypeAll<ScriptableRendererFeature>()){
            if(f.GetType().FullName!="Unity.U2D.RadianceCascades.RadianceCascades2DGIFeature")continue;
            f.SetActive(false);
            off++;
        }
        Time.captureDeltaTime=1f/60;
        UnityEngine.Random.InitState(4859);
        var reader=new GameObject("Recorder").AddComponent<ImpulseCapture>();
        reader.pad=InputSystem.AddDevice<Mouse>();
        reader.output=Path.Combine(dest,"game.txt");
        reader.features=off;
    }
    int frame,features;
    string output;
    bool complete;
    Mouse pad;
    WaveSpawner waves;
    GunController gun;
    Button start;
    readonly System.Collections.Generic.List<string> lines=new();
    static string F(float x)=>x.ToString("R",CultureInfo.InvariantCulture);
    void LateUpdate(){
        if(complete)return;
        if(frame==0){
            waves=FindFirstObjectByType<WaveSpawner>(FindObjectsInactive.Include);
            gun=FindFirstObjectByType<GunController>(FindObjectsInactive.Include);
            start=FindObjectsByType<UIDocument>(FindObjectsInactive.Include,FindObjectsSortMode.None)
                .Select(d=>d.rootVisualElement?.Q<Button>("startButton")).First(x=>x!=null);
            var cam=Camera.main;
            Debug.Log("Impulse-screen "+Screen.width+" "+Screen.height+" "+F(cam.aspect)+" effects-off="+features);
        }
        ++frame;
        if(frame>420){complete=true;Application.Quit(3);return;}
        var g=GameManager.instance;
        if(frame>=10){
            var counters=PhysicsWorld.defaultWorld.counters;
            var b=BulletMovementSystem.instance;
            var p=pad.position.ReadValue();
            var d=gun.transform.right;
            lines.Add(string.Join("|",frame,F(p.x),F(p.y),pad.leftButton.isPressed?1:0,g.isAwaitingStart?0:1,
                g.score,F(g.health),gun.isFiring?1:0,waves.set,waves.aliveCount,b!=null?b.activeCount:0,
                counters.bodyCount,counters.shapeCount,counters.contactCount,F(d.x),F(d.y)));
        }
        if(frame==380){
            complete=true;
            File.WriteAllLines(output,lines);
            Debug.Log("Impulse-captured "+lines.Count+" score="+g.score+" life="+g.health+" playing="+!g.isAwaitingStart);
            Application.Quit(g.isAwaitingStart?2:0);
            return;
        }
        bool down=false;
        int next=frame+1;
        Vector2 point;
        if(next<=16){
            if(next<9)return;
            var rect=start.worldBound;
            var content=start.panel.visualTree.worldBound;
            var p=rect.center;
            float x=(p.x-content.xMin)/content.width,y=(p.y-content.yMin)/content.height;
            if(next==10)Debug.Log("Impulse-button "+rect+" on "+content+" at "+F(x)+" "+F(1f-y));
            point=new Vector2(x*Screen.width,(1f-y)*Screen.height);
            down=next>=12&&next<=13;
        }else{
            float angle=(next-17)/21f;
            point=new Vector2((.5f+.25f*Mathf.Sin(angle))*Screen.width,(.5f+.4f*Mathf.Cos(angle))*Screen.height);
            down=next>17&&next<378;
        }
        InputSystem.QueueStateEvent(pad,new MouseState{position=point}.WithButton(UnityEngine.InputSystem.LowLevel.MouseButton.Left,down));
    }
}
#endif
