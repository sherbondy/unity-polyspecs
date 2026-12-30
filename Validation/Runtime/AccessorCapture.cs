#if UNITY_STANDALONE_OSX && UNITY_6000_7_OR_NEWER && !UNITY_EDITOR && POLYSPECS_TEST_PLAYER
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.Rendering;

// Standalone observer. Runs only inside the isolated validation player.
public sealed class AccessorCapture : MonoBehaviour
{
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Install(){
        if(!Application.isBatchMode||SceneManager.GetActiveScene().name!="AccessorClient")return;
        var doc=GameObject.Find("Client").GetComponent<AccessorTrial>().doc;
        var target=new RenderTexture(800,640,24);
        target.Create();
        doc.panelSettings.targetTexture=target;
        Debug.Log("Accessor DPI screen "+Screen.dpi+" reference "+doc.panelSettings.referenceDpi+" fallback "+doc.panelSettings.fallbackDpi);
        new GameObject("Recorder").AddComponent<AccessorCapture>();
    }
    void LateUpdate(){
        var trial=GameObject.Find("Client").GetComponent<AccessorTrial>();
        if(!trial.complete&&string.IsNullOrEmpty(trial.failure)&&Time.frameCount<240){
            return;
        }
        var root=new DirectoryInfo(Application.dataPath);
        while(root!=null&&root.Name!="Accessor.app")root=root.Parent;
        var dest=root?.Parent?.FullName;
        if(dest==null||!dest.Contains("/Builds/AccessorCase-")){Application.Quit(3);return;}
        using(var file=new BinaryWriter(File.Create(Path.Combine(dest,"accessor.values")))){
            file.Write(trial.checks);
            for(int i=0;i<trial.count;i++)file.Write(trial.samples[i]);
        }
        using(var file=new BinaryWriter(File.Create(Path.Combine(dest,"accessor.phases")))){
            for(int i=0;i<trial.phase;i++){
                file.Write(trial.phaseChecks[i]);file.Write(trial.phaseValues[i]);
            }
        }
        Debug.Log("Accessor measurements "+trial.checks+" "+trial.count+" "+trial.complete+" "+trial.failure);
        Application.Quit(trial.complete?0:2);
    }
}
#endif
