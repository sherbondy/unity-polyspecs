using TMPro;
using UnityEngine;

// Compare the installed UI package in both modes. Exercise the public text
// API exactly as a game would, independently from the test harness.
public sealed class ScoreCardTrial : MonoBehaviour
{
    public TextMeshProUGUI caption;
    public float[] values;
    public int writes;
    public string history;

    public int frame;
    public int changes;
    public int rendered;

    public void Update()
    {
        frame++;
        if(frame<65||frame>364)return;
        if((frame-65)%10==0)
        {
            var step=changes++;
            caption.enableAdvancedText=(step&1)!=0;
            caption.text="Score "+(step*7)+" / 210";
        }
        else if((frame-65)%10==9)
        {
            if(caption.textInfo.characterCount!=caption.text.Length||
               caption.textInfo.meshInfo[0].vertexCount==0)
                throw new System.Exception("Scoreboard geometry did not follow the label");
            rendered++;
        }
    }

    public void Start()
    {
        values=new float[8*10];
        history=string.Empty;
        writes=0;
        foreach(bool advanced in new[]{false,true})
        {
            caption.enableAdvancedText=advanced;
            foreach(var s in new[]{"A V","Level 2","Left\nRight","<b>Gold</b> 18"})
                ReadLabel(s);
        }
    }

    void ReadLabel(string value)
    {
        caption.text=value;
        caption.ForceMeshUpdate(true,true);
        var content=caption.textInfo;
        var start=writes*10;
        values[start]=content.characterCount;
        values[start+1]=content.lineCount;
        values[start+2]=content.wordCount;
        values[start+3]=content.meshInfo[0].vertexCount;
        values[start+4]=content.characterInfo[0].bottomLeft.x;
        values[start+5]=content.characterInfo[0].bottomLeft.y;
        values[start+6]=content.characterInfo[content.characterCount-1].topRight.x;
        values[start+7]=content.characterInfo[content.characterCount-1].topRight.y;
        var preferred=caption.GetPreferredValues();
        values[start+8]=preferred.x;
        values[start+9]=preferred.y;
        history+=value+"|";
        writes++;
    }
}
