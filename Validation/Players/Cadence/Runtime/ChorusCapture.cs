#if POLYSPECS_CHORUS_PLAYER && UNITY_STANDALONE_OSX && UNITY_6000_7_OR_NEWER && !UNITY_EDITOR
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.SceneManagement;

// Standalone observer. Runs only inside the isolated validation player.
public sealed class ChorusCapture : MonoBehaviour
{
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Install(){
        if(SceneManager.GetActiveScene().name!="ChorusClient")return;
        if(!Application.isBatchMode&&!System.Environment.GetCommandLineArgs().Contains("-polyChorusReference"))return;
        Application.runInBackground=true;
        new GameObject("Recorder").AddComponent<ChorusCapture>();
    }
    void LateUpdate(){
        var trial=GameObject.Find("Client").GetComponent<ChorusTrial>();
        if(!trial.complete&&Time.frameCount<240)return;
        var root=new DirectoryInfo(Application.dataPath);
        while(root!=null&&root.Name!="Chorus.app")root=root.Parent;
        var dest=root?.Parent?.FullName;
        if(dest==null||!dest.Contains("/Cadence/Builds/Chorus-")){Application.Quit(3);return;}

        using(var file=new BinaryWriter(File.Create(Path.Combine(dest,"chorus.values")))){
            file.Write(trial.phase);
            file.Write(trial.count);
            for(int i=0;i<trial.phase;i++)file.Write(trial.marks[i]);
            for(int i=0;i<trial.count;i++)file.Write(trial.readings[i]);
        }
        Debug.Log("Chorus checks "+trial.count+" "+trial.phase+" "+trial.complete);
        Application.Quit(trial.complete?0:2);
    }
}
#endif
