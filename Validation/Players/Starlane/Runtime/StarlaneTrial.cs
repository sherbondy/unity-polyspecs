using System;
using System.Collections.Generic;
using UnityEngine.AddressableAssets;
using UnityEngine.ResourceManagement.AsyncOperations;
using UnityEngine;
using UnityEngine.SceneManagement;

// Follow the stock bootstrapper into the addressable scene. Start the
// gameplay clock on the first actual pilot. Bundle loading and local
// catalog lookup have very different completion times.
[DefaultExecutionOrder(-31000)]
public sealed class StarlaneTrial : MonoBehaviour
{
    public int count, checks, stage, age, loadingFrames;
    public int[] sections = new int[72];
    public float[] samples = new float[5000];
    public string failure;
    public bool complete;
    public static bool Firing { get; private set; }
    Done_GameController controller;
    Done_PlayerController pilot;
    int balls, hazards, peak, shots, effects, score;
    float travel;
    public bool firing;
    // Let Unity finish disk I/O before comparing frame-by-frame motion.
    // Keep asset handles, never instantiate the pilot or the hazards here.
    // The sample's own bootstrap, spawners and collisions run unmodified.
    public string[] prefabKeys;
    public SceneLoader bootstrap;
    AsyncOperationHandle<GameObject>[] prefabs;
    AsyncOperationHandle<IList<UnityEngine.ResourceManagement.ResourceLocations.IResourceLocation>> locations;
    bool booted;
    void Preload()
    {
        bootstrap.enabled=false;
        prefabs=new AsyncOperationHandle<GameObject>[prefabKeys.Length];
        for(int i=0;i<prefabKeys.Length;i++)
            prefabs[i]=Addressables.LoadAssetAsync<GameObject>(prefabKeys[i]);
        locations=Addressables.LoadResourceLocationsAsync("spaceHazards");
    }
    void Launch()
    {
        if(!locations.IsDone)return;
        for(int i=0;i<prefabs.Length;i++)if(!prefabs[i].IsDone)return;
        Check(prefabKeys.Length>0,"empty prefab catalog");
        bool ready=true;
        foreach(var op in prefabs)
            if(op.Status!=AsyncOperationStatus.Succeeded||!op.Result)ready=false;
        Check(ready,"preload");
        Check(locations.Status==AsyncOperationStatus.Succeeded&&locations.Result.Count==4,"wave locations");
        if(!string.IsNullOrEmpty(failure))return;
        Note(prefabKeys.Length);
        foreach(var row in locations.Result){
            string key=row.PrimaryKey;
            Note(key.Length);
            int digest=0;
            foreach(char c in key)digest=(digest*31+c)%65521;
            Note(digest);
        }
        End();
        bootstrap.enabled=true;
        booted=true;
    }
    void Unload()
    {
        foreach(var op in prefabs)Addressables.Release(op);
        Addressables.Release(locations);
        prefabs=null;
    }
    void Awake()
    {
        DontDestroyOnLoad(gameObject);
        Time.captureFramerate=30;
        UnityEngine.Random.InitState(37921);
        Firing=false;
        Time.fixedDeltaTime=1f/60f;
        Preload();
    }
    void Check(bool ok,string reason)
    {
        checks++;
        if(!ok&&string.IsNullOrEmpty(failure))failure=reason;
    }
    void Note(float value)
    {
        if(!float.IsFinite(value)&&string.IsNullOrEmpty(failure))failure="non-finite measurement";
        samples[count++]=value;
    }
    void Note(bool v)=>Note(v?1:0);
    void End()=>sections[stage++]=count;
    void LateUpdate()
    {
        if(complete||!string.IsNullOrEmpty(failure))return;
        if(age==0)
        {
            loadingFrames++;
            if(loadingFrames>480){failure="loading timeout";return;}
            if(!booted){Launch();return;}
            pilot=FindFirstObjectByType<Done_PlayerController>();
            if(!pilot)return;
            controller=FindFirstObjectByType<Done_GameController>();
            Check(controller!=null,"loaded scene");
            Check(SceneManager.GetActiveScene().name=="SpaceShooter","addressable scene");
            Check(controller.player.RuntimeKeyIsValid()&&pilot.shot.RuntimeKeyIsValid(),"inspector references");
            Check(controller.hazardsLabel.labelString=="spaceHazards","hazard label");
            UnityEngine.Random.InitState(1621);
            Firing=firing=true;
            Note(pilot.speed);Note(pilot.tilt);Note(pilot.fireRate);
            Note(controller.hazardCount);Note(controller.spawnWait);Note(controller.startWait);Note(controller.waveWait);
            Note(controller.spawnValues.x);Note(controller.spawnValues.y);Note(controller.spawnValues.z);
            End();
        }
        age++;
        if(age>245||!pilot)Firing=firing=false;
        // Observe, never create or destroy, the original shots and targets.
        var moving=FindObjectsByType<Done_Mover>(FindObjectsSortMode.None);
        int countNow=0;
        float front=-100;
        foreach(var m in moving)
            if(m.name.StartsWith("Done_Bolt("))
            {
                countNow++;
                front=Mathf.Max(front,m.transform.position.z);
            }
        if(countNow>balls)shots+=countNow-balls;
        balls=countNow;
        if(countNow>0)travel=Mathf.Max(travel,front);
        var targets=FindObjectsByType<Done_DestroyByContact>(FindObjectsSortMode.None);
        int enemies=0;
        foreach(var h in targets)if(h.CompareTag("Enemy"))enemies++;
        peak=Mathf.Max(peak,enemies);
        if(enemies>0)hazards++;
        var transient=FindObjectsByType<Done_DestroyByTime>(FindObjectsSortMode.None);
        effects=Mathf.Max(effects,transient.Length);
        var status=controller.scoreText.text;
        if(status.StartsWith("Score: "))int.TryParse(status.Substring(7),out score);
        if(age%5==0)
        {
            Note(age);Note(pilot!=null);Note(firing);Note(balls);Note(enemies);
            Note(transient.Length);Note(score);Note(front);
            Note(pilot?pilot.transform.position.z:0);
            Note(controller.gameOverText.text.Length);Note(controller.restartText.text.Length);
            Note(controller.loadingText.text.Length);
            End();
        }
        if(age<300)return;
        Check(shots>2&&travel>1,"fired projectiles");
        Check(peak>0&&hazards>0,"hazard wave");
        Check(string.IsNullOrEmpty(controller.loadingText.text),"preload completed");
        Check(shots>balls,"retired projectiles");
        Check(score>0,"earned score");
        Note(shots);Note(peak);Note(effects);Note(score);Note(travel);Note(hazards);
        End();
        Unload();
        complete=string.IsNullOrEmpty(failure);
    }
}
