#if POLYSPECS_MENUS_PLAYER && UNITY_STANDALONE_OSX && UNITY_6000_7_OR_NEWER && !UNITY_EDITOR
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.SceneManagement;

// Standalone observer. Runs only inside the isolated validation player.
public sealed class MenusCapture : MonoBehaviour
{
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Install(){
        if(SceneManager.GetActiveScene().name!="MenusClient")return;
        if(!Application.isBatchMode&&!System.Environment.GetCommandLineArgs().Contains("-polyMenusReference"))return;
        Application.runInBackground=true;
        new GameObject("Recorder").AddComponent<MenusCapture>();
    }
    void LateUpdate(){
        var trial=GameObject.Find("Client").GetComponent<MenusTrial>();
        if(!trial.complete&&string.IsNullOrEmpty(trial.failure)&&Time.frameCount<240)return;
        var root=new DirectoryInfo(Application.dataPath);
        while(root!=null&&root.Name!="Menus.app")root=root.Parent;
        var dest=root?.Parent?.FullName;
        if(dest==null||!dest.Contains("/Menus/Builds/Menus-")){Application.Quit(3);return;}

        using(var file=new BinaryWriter(File.Create(Path.Combine(dest,"menus.values")))){
            file.Write(trial.stage);
            file.Write(trial.checks);
            file.Write(trial.used);
            for(int i=0;i<trial.stage;i++)file.Write(trial.counts[i]);
            for(int i=0;i<trial.used;i++)file.Write(trial.readings[i]);
        }
        Debug.Log("Menus checks "+trial.checks+" "+trial.stage+" "+trial.complete+" "+trial.failure);
        Application.Quit(trial.complete&&string.IsNullOrEmpty(trial.failure)?0:2);
    }
}
#endif
