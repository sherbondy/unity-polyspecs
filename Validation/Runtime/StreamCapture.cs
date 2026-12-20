#if UNITY_STANDALONE_OSX && UNITY_6000_7_OR_NEWER && !UNITY_EDITOR && POLYSPECS_TEST_PLAYER
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.Rendering;

// Standalone observer. Runs only inside the isolated validation player.
public sealed class StreamCapture : MonoBehaviour
{
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Install(){
        if(!Application.isBatchMode||SceneManager.GetActiveScene().name!="StreamClient")return;
        new GameObject("Recorder").AddComponent<StreamCapture>();
    }
    void LateUpdate(){
        var trial=GameObject.Find("Client").GetComponent<StreamTrial>();
        if(!trial.complete&&string.IsNullOrEmpty(trial.failure)&&Time.frameCount<240){
            return;
        }
        var root=new DirectoryInfo(Application.dataPath);
        while(root!=null&&root.Name!="Stream.app")root=root.Parent;
        var dest=root?.Parent?.FullName;
        if(dest==null||!dest.Contains("/Builds/StreamCase-")){Application.Quit(3);return;}
        using(var file=new BinaryWriter(File.Create(Path.Combine(dest,"stream.values")))){
            file.Write(trial.checks);
            for(int i=0;i<trial.count;i++)file.Write(trial.samples[i]);
        }
        using(var file=new BinaryWriter(File.Create(Path.Combine(dest,"stream.phases")))){
            for(int i=0;i<trial.phase;i++){
                file.Write(trial.phaseChecks[i]);file.Write(trial.phaseValues[i]);
            }
        }
        Debug.Log("Stream measurements "+trial.checks+" "+trial.count+" "+trial.complete+" "+trial.failure);
        Application.Quit(trial.complete?0:2);
    }
}
#endif
