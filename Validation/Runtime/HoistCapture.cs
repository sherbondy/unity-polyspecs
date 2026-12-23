#if POLYSPECS_HOIST_PLAYER && UNITY_STANDALONE_OSX && UNITY_6000_7_OR_NEWER && !UNITY_EDITOR
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.SceneManagement;

// Standalone observer. Runs only inside the isolated validation player.
public sealed class HoistCapture : MonoBehaviour
{
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Install(){
        if(SceneManager.GetActiveScene().name!="HoistClient")return;
        if(!Application.isBatchMode&&!System.Environment.GetCommandLineArgs().Contains("-polyHoistReference"))return;
        Application.runInBackground=true;
        new GameObject("Recorder").AddComponent<HoistCapture>();
    }
    void LateUpdate(){
        var trial=GameObject.Find("Client").GetComponent<HoistTrial>();
        if(!trial.complete&&string.IsNullOrEmpty(trial.failure)&&Time.frameCount<240)return;
        var root=new DirectoryInfo(Application.dataPath);
        while(root!=null&&root.Name!="Hoist.app")root=root.Parent;
        var dest=root?.Parent?.FullName;
        if(dest==null||!dest.Contains("/Hoist/Builds/Hoist-")){Application.Quit(3);return;}

        using(var file=new BinaryWriter(File.Create(Path.Combine(dest,"hoist.values")))){
            file.Write(trial.stage);
            file.Write(trial.checks);
            for(int i=0;i<trial.stage;i++)file.Write(trial.sections[i]);
            for(int i=0;i<trial.count;i++)file.Write(trial.samples[i]);
        }
        Debug.Log("Hoist measurements "+trial.checks+" "+trial.count+" "+trial.complete+" "+trial.failure);
        Application.Quit(trial.complete?0:2);
    }
}
#endif
