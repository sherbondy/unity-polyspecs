#if UNITY_STANDALONE_OSX && POLYSPECS_EXAMPLE_PLAYER && !UNITY_EDITOR
using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.UIElements;
using UnityEngine.SceneManagement;

public sealed class MenuRead : MonoBehaviour
{
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Capture(){
        var root=new DirectoryInfo(Application.dataPath);
        while(root!=null&&root.Name!="Control.app")root=root.Parent;
        var dest=root?.Parent?.FullName;
        if(!Application.isBatchMode||dest==null||!dest.Contains("/.work/Unity67/Patterns/Builds/Examples-"))return;
        var go=new GameObject("Recorder");
        DontDestroyOnLoad(go);
        go.AddComponent<MenuRead>().folder=dest;
    }
    string folder;
    static bool Enabled(VisualElement e){
        while(e!=null){
            if(e.resolvedStyle.display==DisplayStyle.None||e.resolvedStyle.visibility!=Visibility.Visible)return false;
            e=e.parent;
        }
        return true;
    }
    readonly string[] actions=new string[]{"Design patterns","Command","origin","Undo","Redo","Forward","Right","Right","Forward","Left","Back","Undo","Undo","Redo","Redo","Undo","Left","Redo","Forward","Forward","Right","Back","Undo","Undo","Undo","Undo","Redo","Right","Redo","back-button","MVP","read","hit","hit","hit","hit","hit","hit","hit","hit","hit","hit","hit","hit","hit","hit","hit","hit","hit","hit","hit","hit","hit","reset-button","hit","reset-button","back-button","MVVM","read","hit","hit","reset-button","back-button","⟵BACK","end"};
    readonly System.Collections.Generic.List<string> rows=new System.Collections.Generic.List<string>();
    static T Field<T>(object instance,string name)=>(T)instance.GetType().GetField(name,
        System.Reflection.BindingFlags.NonPublic|System.Reflection.BindingFlags.Instance).GetValue(instance);
    static string F(float f)=>f.ToString("R",System.Globalization.CultureInfo.InvariantCulture);
    static string Position(Vector3 p)=>F(p.x)+","+F(p.y)+","+F(p.z);
    static string Tint(Color c)=>F(c.r)+","+F(c.g)+","+F(c.b)+","+F(c.a);
    static Button Target(string key){
        foreach(var d in FindObjectsByType<UIDocument>(FindObjectsInactive.Exclude,FindObjectsSortMode.None)){
            var root=d.rootVisualElement;
            if(root?.panel==null)continue;
            foreach(var b in root.Query<Button>().ToList().Where(Enabled))
                if(b.name==key||b.text==key)return b;
        }
        return null;
    }
    static void Press(string id){
        var button=Target(id);
        if(button==null)throw new InvalidOperationException("Missing button "+id);
        if(id=="reset-button"){
            button.Focus();
            using(var request=NavigationSubmitEvent.GetPooled()){
                request.target=button;button.SendEvent(request);
            }
            return;
        }
        using(var evt=ClickEvent.GetPooled()){evt.target=button;button.SendEvent(evt);}
    }
    static string Command(string id){
        var player=FindFirstObjectByType<DesignPatterns.Command.PlayerMover>();
        var path=Field<LineRenderer>(player.PlayerPath,"lineRenderer");
        var p=new Vector3[path.positionCount];
        path.GetPositions(p);
        return Position(player.transform.position)+"|"+string.Join(";",p.Select(Position));
    }
    static string Health(){
        var presenter=FindFirstObjectByType<DesignPatterns.MVP_UIToolkit.HealthPresenter>();
        var root=Field<UIDocument>(presenter,"m_Document").rootVisualElement;
        var bar=root.Q<ProgressBar>("health-bar");
        var status=root.Q<Label>("health-bar__status-label");
        var value=root.Q<Label>("health-bar__value-label");
        var fill=bar.Q<VisualElement>(className:"unity-progress-bar__progress");
        var model=Field<DesignPatterns.MVP_UIToolkit.HealthModel>(presenter,"m_HealthModelAsset");
        return model.CurrentHealth+"|"+F(bar.value)+"|"+status.text+"|"+value.text+"|"+Tint(status.style.color.value)+"|"+Tint(fill.style.backgroundColor.value);
    }
    static void Damage(){
        var hit=FindFirstObjectByType<DesignPatterns.MVP_UIToolkit.DamageTrigger>();
        var ray=Camera.main.ViewportPointToRay(new Vector3(.5f,.5f,0));
        if(!Physics.Raycast(ray,Mathf.Infinity,Field<LayerMask>(hit,"m_LayerMask")))throw new InvalidOperationException("No target under cursor");
        Field<DesignPatterns.MVP_UIToolkit.HealthPresenter>(hit,"m_HealthPresenter").ApplyDamage(Field<int>(hit,"m_DamageValue"));
    }
    int count,phase;
    bool issued;
    float deadline=1.55f;
    void LateUpdate(){
        if(++count<5||Time.unscaledTime<deadline)return;
        try{
            var action=actions[phase];
            if(!issued){
                var wait=.12f;
                switch(action){
                    case "origin":case "read":case "end":break;
                    case "hit":Damage();break;
                    case "Undo":case "Redo":case "Forward":case "Left":case "Back":case "Right":
                        var input=FindFirstObjectByType<DesignPatterns.Command.ButtonInputs>();
                        Field<UnityEngine.UI.Button>(input,"m_"+action+"Button").onClick.Invoke();
                        break;
                    default:Press(action);if(action!="reset-button")wait=1.55f;break;
                }
                deadline=Time.unscaledTime+wait;
                count=0;issued=true;
                return;
            }
            int scene=SceneManager.sceneCount==2?SceneManager.GetSceneAt(1).buildIndex:0;
            var state=scene==4?Command(action):scene==7||scene==8?Health():"-";
            rows.Add(phase+"|"+action+"|"+scene+"|"+state);
            Debug.Log("Pattern "+rows.Last());
            File.WriteAllLines(Path.Combine(folder,"actions.log"),rows);
            count=0;issued=false;
            if(++phase==actions.Length){enabled=false;Application.Quit(0);}
        }catch(Exception ex){enabled=false;Debug.LogException(ex);Application.Quit(1);}
    }
}
#endif
