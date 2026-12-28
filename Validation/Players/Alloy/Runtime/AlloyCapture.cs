#if POLYSPECS_ALLOY_PLAYER && UNITY_STANDALONE_OSX && UNITY_6000_7_OR_NEWER && !UNITY_EDITOR
using System.IO;
using UnityEngine;
using UnityEngine.SceneManagement;

// Preserve the exact UTF-16 code units, including embedded zero bytes.
public sealed class AlloyCapture : MonoBehaviour
{
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Install(){
        if(SceneManager.GetActiveScene().name!="AlloyClient"||!Application.isBatchMode)return;
        Application.runInBackground=true;
        Time.captureFramerate=60;
        new GameObject("Recorder").AddComponent<AlloyCapture>();
    }
    void LateUpdate(){
        var trial=GameObject.Find("Client").GetComponent<AlloyTrial>();
        if(!trial.complete&&Time.frameCount<240)return;
        var root=new DirectoryInfo(Application.dataPath);
        while(root!=null&&root.Name!="Alloy.app")root=root.Parent;
        var dest=root?.Parent?.FullName;
        if(!trial.complete||trial.count!=AlloyTrial.Total||dest==null||
            !dest.Contains("/Alloy/Builds/Alloy-")){Application.Quit(3);return;}
        using(var file=new BinaryWriter(File.Open(Path.Combine(dest,"alloy.values"),FileMode.CreateNew))){
            file.Write(trial.count);
            foreach(string value in trial.results){
                file.Write(value.Length);
                foreach(char c in value)file.Write((ushort)c);
            }
        }
        Debug.Log("Alloy measurements "+trial.count+" "+trial.complete);
        Application.Quit(0);
    }
}
#endif
