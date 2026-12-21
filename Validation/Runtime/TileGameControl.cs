#if UNITY_STANDALONE_OSX && POLYSPECS_EXAMPLE_PLAYER && !UNITY_EDITOR
using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.Tilemaps;
using UnityEngine.SceneManagement;

// Batch-only observer. Feed the regular Input System, observe in LateUpdate.
// Leave the scenes, tile assets, behaviors and fixed timestep untouched.
[DefaultExecutionOrder(30000)]
public sealed class TileGameControl : MonoBehaviour
{
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Capture(){
        var root=new DirectoryInfo(Application.dataPath);
        while(root!=null&&root.Name!="Control.app")root=root.Parent;
        var dest=root?.Parent?.FullName;
        if(!Application.isBatchMode||dest==null||!dest.Contains("/.work/Unity67/Tiles/Builds/Examples-"))return;
        Time.captureFramerate=30;
        var go=new GameObject("Gameplay observer");
        DontDestroyOnLoad(go);
        go.AddComponent<TileGameControl>().folder=dest;
        UnityEngine.Random.InitState(417);
    }

    string folder;
    int f,index;
    Mouse pointer;
    Keyboard keys;
    static readonly int[] levels={0,8,3};
    void Prepare(){
        Debug.Log("Play "+level+" "+Screen.width+"x"+Screen.height+" "+Camera.main.aspect);
        pointer=Mouse.current??InputSystem.AddDevice<Mouse>();
        keys=Keyboard.current??InputSystem.AddDevice<Keyboard>();
    }
    int level=>levels[index];

    void Feed(int frame){
        if(level==8){
            if(frame%30==3)InputSystem.QueueStateEvent(keys,new KeyboardState(frame<120?Key.Digit2:Key.Digit1));
            else if(frame%30==7)InputSystem.QueueStateEvent(keys,new KeyboardState());
        }
        if(level==3&&frame<216){
            int phase=frame%54;
            if(phase==3||phase==6||phase==9){
                var p=new Vector2(.5f+((frame/54-1)*2+.5f)/(Camera.main.aspect*16),.5f+.5f/16);
                var state=new MouseState{position=new Vector2(p.x*Screen.width,p.y*Screen.height)};
                InputSystem.QueueStateEvent(pointer,state.WithButton(MouseButton.Left,phase==6));
            }
        }
    }
    static string Name(UnityEngine.Object o)=>o?o.name:"";
    void Read(){
        var path=Path.Combine(folder,"game"+level+".bin");
        using(var w=new BinaryWriter(File.Open(path,FileMode.Append))){
            w.Write(f);
            if(level==0){
                var b=FindFirstObjectByType<Ball>();
                w.Write(b.transform.position.x);
                w.Write(b.transform.position.y);
                w.Write(b.GetComponent<Rigidbody2D>().linearVelocity.x);
                w.Write(b.GetComponent<Rigidbody2D>().linearVelocity.y);
            }
            if(level==8)w.Write(FindFirstObjectByType<TilePaletteSwap>().m_ActiveTilePaletteIdx);
            if(level==3)w.Write(FindObjectsByType<Explosion>(FindObjectsSortMode.None).Length);
            var maps=FindObjectsByType<Tilemap>(FindObjectsSortMode.None).OrderBy(m=>m.name,StringComparer.Ordinal).ToArray();
            w.Write(maps.Length);
            foreach(var map in maps){
                w.Write(map.name);
                int n=0;foreach(var pos in map.cellBounds.allPositionsWithin)if(map.HasTile(pos))n++;
                w.Write(n);
                foreach(var pos in map.cellBounds.allPositionsWithin){
                    var tile=map.GetTile(pos);if(!tile)continue;
                    w.Write(pos.x);w.Write(pos.y);w.Write(pos.z);w.Write(tile.name);w.Write(Name(map.GetSprite(pos)));
                }
            }
        }
    }
    void LateUpdate(){
        if(index>=levels.Length)return;
        if(SceneManager.GetActiveScene().buildIndex!=index){if(Time.frameCount>810)Application.Quit(3);return;}
        try{
            if(f==0)Prepare();

            if(f==0||level==0&&f%5==0||level==8&&f%30==11||
                level==3&&(f%54==5||f%54==8||f%54==14||f%54==47))Read();
            Feed(++f);
            if(f<216)return;
            f=0;
            if(++index>=levels.Length){
                // Allow Unity to deliver cancellation before the game camera
                // disappears. All captured frames already ended above.
                Debug.Log("Recording complete. Releasing player input.");
                foreach(var p in FindObjectsByType<PlayerInput>(FindObjectsSortMode.None))p.DeactivateInput();
                Application.Quit();
            }
            else SceneManager.LoadScene(index);
        }catch(Exception e){Debug.LogException(e);Application.Quit(2);}
    }
}
#endif
