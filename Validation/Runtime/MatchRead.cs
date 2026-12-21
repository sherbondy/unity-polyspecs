#if UNITY_STANDALONE_OSX && POLYSPECS_EXAMPLE_PLAYER && !UNITY_EDITOR
using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Globalization;
using UnityEngine;
using TMPro;

// Measurement only. The scene's own bot, rules, prefabs and timers run the game.
[DefaultExecutionOrder(30000)]
public sealed class MatchRead : MonoBehaviour
{
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Capture(){
        var root=new DirectoryInfo(Application.dataPath);
        while(root!=null&&root.Name!="Control.app"&&root.Name!="Glass.app"&&root.Name!="Hands.app")root=root.Parent;
        string dest=root?.Parent?.FullName;
        if(!Application.isBatchMode||dest==null||!dest.Contains("/.work/Unity67/Match/Builds/Matches-"))return;
        Time.captureDeltaTime=1f/32;
        UnityEngine.Random.InitState(4);
        var reader=new GameObject("Recorder").AddComponent<MatchRead>();
        reader.manual=root.Name=="Hands.app";
        reader.file=Path.Combine(dest,reader.manual?"touch.log":root.Name=="Glass.app"?"glass.log":"match.log");
        reader.model=GameObject.Find("Match3").GetComponent<Match3>();
        reader.model.OnLevelSet+=(sender,e)=>reader.cells=e.grid;
        reader.visual=GameObject.Find("Match3Visual").GetComponent<Match3Visual>();
        var ui=GameObject.Find("Match3UI").transform;
        reader.moves=ui.Find("movesText").GetComponent<TMP_Text>();
        reader.score=ui.Find("scoreText").GetComponent<TMP_Text>();
        reader.glass=ui.Find("glassText").GetComponent<TMP_Text>();
        reader.target=ui.Find("targetScoreText").GetComponent<TMP_Text>();
        reader.result=ui.Find("winLose/text").GetComponent<TMP_Text>();
    }
    string file,last;
    Match3 model;
    Match3Visual visual;
    TMP_Text moves,score,target,result,glass;
    int steps,settled;
    readonly List<string> rows=new List<string>();
    static string F(double v)=>v.ToString("G12",CultureInfo.InvariantCulture);
    Grid<Match3.GemGridPosition> cells;
    static int Code(Sprite sprite){
        string id=sprite.name;
        if(id=="Orange")return 5;
        if(!id.StartsWith("Gems_",StringComparison.Ordinal)||id.Length!=6||id[5]<'0'||id[5]>'4')
            throw new InvalidDataException("Unexpected gem");
        return id[5]-'0';
    }
    // Keep raw sprite samples local. Each observation includes identity,
    // world position, scale, opacity and activation of the effect object.
    string ReadGrid(){
        var gems=UnityEngine.Object.FindObjectsByType<SpriteRenderer>(FindObjectsSortMode.None)
            .Where(s=>s.name=="sprite"&&s.transform.parent&&s.transform.parent.name.StartsWith("pfGemGridVisual",StringComparison.Ordinal))
            .ToArray();
        var model=new char[100];
        for(int y=0;y<10;y++)for(int x=0;x<10;x++){
            var cell=cells.GetGridObject(x,y);
            int id=cell.HasGemGrid()?1+Code(cell.GetGemGrid().GetGem().sprite):0;
            model[10*y+x]=(char)('A'+id+(cell.HasGlass()?8:0));
        }
        using var ms=new MemoryStream();
        using var writer=new BinaryWriter(ms);
        int count=0;
        double xSum=0,ySum=0,xx=0,yy=0,xy=0;
        var board=Enumerable.Repeat('.',100).ToArray();
        foreach(var gem in gems){
            if(!gem.enabled||!gem.sprite)throw new InvalidOperationException("Invisible gem");
            int code=Code(gem.sprite);
            var t=gem.transform;
            Vector3 p=t.position,scale=t.lossyScale;
            var tint=gem.color;
            if(p.z!=0||tint.r!=1||tint.g!=1||tint.b!=1)throw new InvalidDataException("Unexpected plane or color");
            bool effect=t.parent.Find("destroyParticles").gameObject.activeInHierarchy;
            bool animated=scale.x!=1||scale.y!=1||tint.a!=1;
            writer.Write((byte)(code|(effect?8:0)|(animated?16:0)));
            writer.Write(p.x);writer.Write(p.y);
            if(animated){writer.Write(scale.x);writer.Write(scale.y);writer.Write(tint.a);}
            int a=Mathf.FloorToInt(p.x),b=Mathf.FloorToInt(p.y);
            if(a>=0&&a<10&&b>=0&&b<10){
                int slot=a+10*b;
                board[slot]=board[slot]=='.'?(char)('0'+code):'x';
            }
            double w=1+code;
            xSum+=w*p.x;ySum+=w*p.y;
            xx+=w*p.x*p.x;yy+=w*p.y*p.y;xy+=w*p.x*p.y;
            count++;
        }
        return string.Join("|",new[]{count.ToString(),new string(board),F(xSum),F(ySum),F(xx),F(yy),F(xy),
            new string(model),Convert.ToBase64String(ms.ToArray())});
    }
    bool manual;
    // Unity's standalone legacy mouse backend cannot accept synthetic
    // hands. At each release run the game's own swap validation and then
    // the same command as its mouse handler. The Lens receives only poses.
    static readonly int[,] route={
        {34,0,0,0,1},
        {40,2,0,2,1},
        {181,1,0,2,0},
        {286,5,0,6,0},
        {353,1,1,1,2},
        {421,0,1,1,1},
        {488,0,0,1,0},
        {593,2,0,2,1},
        {697,1,1,1,2},
        {765,1,0,1,1},
        {832,1,1,2,1}
    };
    void ApplyMove(){
        for(int i=0;i<route.GetLength(0);i++){
            if(route[i,0]!=steps)continue;
            if(visual.GetState()!=Match3Visual.State.WaitingForUser)throw new InvalidOperationException("Unexpected state.");
            int x=route[i,1],y=route[i,2],a=route[i,3],b=route[i,4];
            bool legal=model.CanSwapGridPositions(x,y,a,b);
            if(legal!=(i>0))throw new InvalidOperationException("Unexpected move validity.");
            if(legal)visual.SwapGridPositions(x,y,a,b);
        }
    }
    void LateUpdate(){
        try{
            steps++;
            if(manual)ApplyMove();
            var state=visual.GetState();
            bool ended=state==Match3Visual.State.GameOver;
            string text=result.gameObject.activeInHierarchy?result.text:"-";
            var fields=string.Join("|",new[]{((int)state).ToString(),model.GetMoveCount().ToString(),model.GetScore().ToString(),
                model.GetGlassAmount().ToString(),moves.text,score.text,target.gameObject.activeInHierarchy?"score="+target.text:"glass="+glass.text,text});
            if(ended)settled++;
            if(last!=fields||steps%16==0||settled==40){
                rows.Add(steps+"|"+fields+"|"+ReadGrid());
                last=fields;
                File.WriteAllLines(file,rows);
            }
            if(settled==40){enabled=false;Application.Quit(0);}
            else if(steps>=2400)throw new TimeoutException("Game stalled");
        }catch(Exception ex){enabled=false;Debug.LogException(ex);Application.Quit(1);}
    }
}
#endif
