using System;
using DamageNumbersPro;
using UnityEngine;
using UnityEngine.UI;

// Attach the optional sprite component supplied with the library to a
// mesh and a canvas popup. No source or prefab is edited by this test.
public sealed class BadgesTrial : PackageTrial
{
    public DamageNumber worldPrefab,panelPrefab;
    public RectTransform panel;
    public SpriteRenderer backdrop,medal;
    public Image fill;
    DamageNumber world,overlay;
    int frame,worldText,panelText,worldFade,panelFade;
    float initialWidth,expandedWidth;

    void Attach(Component view,DamageNumber owner)
    {
        view.transform.SetParent(owner.transform,false);
        var size=view.gameObject.AddComponent<DamageNumberSprite>();
        size.matchTextSize=true;
        view.gameObject.SetActive(true);
    }
    void Start()
    {
        try{
            UnityEngine.Random.InitState(761);
            world=worldPrefab.Spawn(Vector3.zero,8);
            overlay=panelPrefab.SpawnGUI(panel,new Vector2(52,17),9);
            Check(world&&overlay&&world.IsMesh()&&!overlay.IsMesh(),"popup types");
            Attach(backdrop,world);
            Attach(medal,world);
            Attach(fill,overlay);
            world.OnUpdateText+=()=>++worldText;
            overlay.OnUpdateText+=()=>++panelText;
            world.OnUpdateFade+=v=>++worldFade;
            overlay.OnUpdateFade+=v=>++panelFade;
        }catch(Exception e){failure=e.Message;complete=true;}
    }
    void ColorSample(Color c){Record(c.r);Record(c.g);Record(c.b);Record(c.a);}
    void Pair(Vector2 v){Record(v.x);Record(v.y);}
    void Text(DamageNumber item){
        var label=item.GetTextMesh();
        Record(label.text.Length);Record(label.textInfo.characterCount);
        Pair(label.textBounds.size);
    }
    void LateUpdate()
    {
        if(complete)return;
        try{
            if(++frame<4)return;
            int i=frame-4;
            if(i%5==0){
                int amount=i==0?8:i==5?906:67154;
                world.number=amount;
                overlay.number=amount+1;
                world.SetColor(i==5?Color.green:Color.yellow);
                overlay.SetColor(i==0?Color.red:Color.cyan);
                world.UpdateText();overlay.UpdateText();
                Check(world.GetTextMesh().text.Contains(amount.ToString().Substring(0,1)),"mesh digits");
                Check(overlay.GetTextMesh().text.Length>0,"canvas digits");
                Check(backdrop.size.x>0&&fill.rectTransform.sizeDelta.y>0,"text size");
                if(i==0)initialWidth=backdrop.size.x;
                if(i==5)expandedWidth=backdrop.size.x;
            }
            float opacity=.1f+i*.05f;
            world.UpdateAlpha(opacity);overlay.UpdateAlpha(1-opacity);
            Text(world);Text(overlay);
            Pair(backdrop.size);
            Position(medal.transform.localScale);
            Pair(fill.rectTransform.sizeDelta);
            ColorSample(backdrop.color);ColorSample(medal.color);ColorSample(fill.color);
            Check(Mathf.Abs(backdrop.color.a-opacity*.75f)<.0001f,"sprite alpha");
            Check(Mathf.Abs(fill.color.a-(1-opacity)*.5f)<.0001f,"image alpha");
            Check(medal.color!=backdrop.color,"independent colors");
            if(i<14)return;
            Check(expandedWidth>initialWidth,"wider text expands the sprite");
            Check(worldFade>=15&&panelFade>=15,"fade callbacks");
            Check(worldText>=3&&panelText>=3,"size callbacks");
            var materials=world.GetMaterials();
            Check(materials.Length>0&&materials[0]&&world.GetSharedMaterials().Length==materials.Length,"material selection");
            Record(materials.Length);Record(overlay.GetMaterials().Length);
            Record(initialWidth);Record(expandedWidth);
            world.DestroyDNP();overlay.DestroyDNP();
            Finish();
        }catch(Exception e){failure=e.Message;complete=true;}
    }
}
