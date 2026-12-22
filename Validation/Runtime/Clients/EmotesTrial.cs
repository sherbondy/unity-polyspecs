using System;
using TMPro;
using UnityEngine;

// The desktop and the Lens resolve different physical fonts. Check the
// resolved Unicode scalar, fallback ownership, coverage, ranges and actual
// submitted quads without assuming matching native emoji metrics or color.
public sealed class EmotesTrial : HallTrial
{
    public TMP_Text line;
    TMP_FontAsset fallback;
#if UNITY_EDITOR
    public override void Prepare(string assets,Camera camera){
        var font=Resources.Load<TMP_FontAsset>("Fonts & Materials/LiberationSans SDF");
        if(!font||!TMP_Settings.useOSFontFallbacks)throw new InvalidOperationException("Import TMP Essential Resources and enable system fallbacks.");
        line=new GameObject("Chat").AddComponent<TextMeshPro>();
        line.font=font;line.fontSize=4;
        line.rectTransform.sizeDelta=new Vector2(16,5);
        line.text="A😊B";line.color=Color.white;
    }
#endif
    void Inspect(){
        line.ForceMeshUpdate();
        var info=line.textInfo;
        var text=line.text;
        int extras=0,chars=0;
        for(int i=0;i<text.Length;i++){
            int cp=char.ConvertToUtf32(text,i);
            var row=info.characterInfo[chars++];
            Check(row.index==i&&row.isVisible);
            Check(row.textElement!=null&&(int)row.textElement.unicode==cp);
            bool alt=cp>65535;
            if(alt){
                extras++;
                Check(row.fontAsset!=line.font&&row.materialReferenceIndex>0);
                if(!fallback)fallback=row.fontAsset;
                Add(row.fontAsset==fallback);
                i++;
            }else Check(row.fontAsset==line.font&&row.materialReferenceIndex==0);
            Add(row.index);Add(row.stringLength);
            var mesh=info.meshInfo[row.materialReferenceIndex];
            int k=row.vertexIndex;
            Check(k>=0&&k+3<mesh.vertexCount);
            Check(mesh.vertices[k+2].x>mesh.vertices[k].x&&mesh.vertices[k+2].y>mesh.vertices[k].y);
            Check(mesh.colors32[k].a>0);
            Add(mesh.vertexCount);
        }
        Check(chars==info.characterCount&&extras==(phase==2?0:phase==1?3:1));
        Add(chars);Add(extras);Add(info.materialCount);Add(line.havePropertiesChanged);
    }
    void Update(){
        if(complete||failure!=null)return;
        try{
            switch(phase){
                case 1:line.text="🚀Z🚀😊";break;
                case 2:line.text="Ready";break;
                case 3:line.text="OK🙌";break;
                case 4:line.text="A😊B";break;
            }
            Inspect();
            if(phase==4){Finish();return;}
            Mark();
        }catch(Exception ex){Fail(ex);}
    }
}
