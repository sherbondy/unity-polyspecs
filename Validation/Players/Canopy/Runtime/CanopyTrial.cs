using System;
using UnityEngine;
using UnityEngine.U2D;

// Observe the sample's own Button and its seven asynchronous callbacks.
// The player and the embedded catalog can complete at different times.
[DefaultExecutionOrder(23000)]
public sealed class CanopyTrial : MonoBehaviour
{
    public SpriteControlTest source;
    public int count, checks, stage;
    public int[] sections = new int[10];
    public float[] samples = new float[1024];
    public string failure;
    public bool complete;
    bool waiting;
    int frames;
    Sprite before;

    void Check(bool ok, string reason)
    {
        checks++;
        if(!ok&&string.IsNullOrEmpty(failure))failure=reason;
    }

    void Note(float value)
    {
        if(!float.IsFinite(value)&&string.IsNullOrEmpty(failure))failure="non-finite measurement";
        samples[count++]=value;
    }

    void Text(string value, int capacity)
    {
        if(value.Length>capacity)failure="unexpected label length";
        Note(value.Length);
        for(int i=0;i<capacity;i++)Note(i<value.Length?value[i]:0);
    }

    void LateUpdate()
    {
        if(complete||!string.IsNullOrEmpty(failure))return;
        if(++frames>600){failure="no completion at button "+(stage+1);return;}
        var target=source.spritesToChange[stage];
        if(!waiting)
        {
            if(!source.button.interactable)return;
            before=target.sprite;
            waiting=true;
            source.button.onClick.Invoke();
            return;
        }
        if(before==target.sprite||!target.sprite)return;
        if(stage<6&&!source.button.interactable)return;
        var image=target.sprite;
        string label=source.buttonText.text;
        Check(target.enabled&&target.gameObject.activeInHierarchy,"image not enabled");
        Check(source.button.interactable==(stage<6),"unexpected button state");
        Check(image.rect.width>0&&image.rect.height>0&&image.texture,"image region");
        Check(!string.IsNullOrEmpty(label),"empty prompt");
        Text(image.name,32);
        Text(label,48);
        Note(source.button.interactable?1:0);
        Note(image.rect.x); Note(image.rect.y);
        Note(image.rect.width); Note(image.rect.height);
        Note(image.pivot.x); Note(image.pivot.y);
        Note(image.bounds.size.x); Note(image.bounds.size.y);
        Note(image.pixelsPerUnit);
        Note(target.transform.position.x); Note(target.transform.position.y);
        sections[stage++]=count;
        waiting=false;
        if(stage<7)return;
        Check(label=="The End","final prompt");
        var atlas=source.spriteAtlasReference.Asset as SpriteAtlas;
        Check(atlas&&atlas.spriteCount==7,"atlas membership");
        if(!atlas)return;
        var items=new Sprite[2];
        int n=atlas.GetSprites(items,"u5");
        Check(n==1&&items[0]&&items[0]!=source.spritesToChange[4].sprite,"unique clone");
        Check(source.spriteSubAssetReference.SubObjectName=="sprite_sheet_1","sheet name");
        Check(source.atlasSubAssetReference.SubObjectName=="u5","atlas name");
        Check(source.singleSpriteReference.IsValid()&&source.spriteSheetReference.IsValid(),"live handles");
        Text(atlas.tag,32); Note(atlas.isVariant?1:0); Note(atlas.spriteCount); Note(n);
        Text(items[0].name,32);
        sections[stage++]=count;
        var sheet=source.spriteSheetReference.OperationHandle.Result as System.Collections.Generic.IList<Sprite>;
        Check(!source.spriteSheetReference.Asset&&sheet!=null&&sheet.Count==6,"complete sheet");
        if(sheet==null||sheet.Count!=6)return;
        for(int i=0;i<sheet.Count;i++)Text(sheet[i].name,20);
        sections[stage++]=count;
        var members=new Sprite[atlas.spriteCount];
        int copied=atlas.GetSprites(members);
        Check(copied==members.Length,"full atlas");
        Note(copied);
        for(int i=0;i<copied;i++){
            Text(members[i].name,12);
            Note(atlas.CanBindTo(members[i])?1:0);
            Destroy(members[i]);
        }
        sections[stage++]=count;
        Destroy(items[0]);
        complete=string.IsNullOrEmpty(failure);
    }
}
