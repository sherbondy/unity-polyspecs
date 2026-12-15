using DamageNumbersPro;
using UnityEngine;

public sealed class NumbersTrial : PackageTrial
{
    public DamageNumber worldPrefab, panelPrefab;
    [System.NonSerialized] public double epoch;
    public Transform follow;
    public RectTransform panel;
    DamageNumber world, overlay;
    int step, expired, fading, worldUpdates, panelUpdates;
    float worldFade, panelFade;
    DamageNumber pool, borrowed;

    void Start()
    {
        epoch=Time.timeAsDouble-1d/60d;
        Random.InitState(123456789);
        world = worldPrefab.Spawn(follow.position, 42, follow);
        world.SetColor(Color.cyan);
        overlay = panelPrefab.SpawnGUI(panel, new Vector2(24, 12), 125);
        Check(world != null && world != worldPrefab && overlay != null && overlay != panelPrefab, "spawn");
        world.OnDespawn += () => ++expired;
        overlay.OnDespawn += () => ++expired;
        world.OnFadeOut += () => ++fading;
        overlay.OnFadeOut += () => ++fading;
        world.OnUpdateFade += alpha => { worldFade=alpha; ++worldUpdates; };
        overlay.OnUpdateFade += alpha => { panelFade=alpha; ++panelUpdates; };
        world.SetScale(1.2f);
        overlay.SetColor(Color.yellow);
        world.number = 56;
        world.UpdateText();
        overlay.UpdateText();
    }
    void LateUpdate()
    {
        if (complete) return;
        follow.localPosition += new Vector3(.003f, 0, 0);
        if (step == 2)
        {
            Check(world.GetTextMesh().text.Contains("56"), "mesh number");
            Check(overlay.GetTextMesh().text.Contains("125"), "UI number");
            Check(overlay.transform.IsChildOf(panel), "parent");
            Record(world.number);Record(overlay.number);
            Record(world.GetTextMeshs().Length);Record(overlay.GetTextMeshs().Length);
        }
        if (step == 5)
        {
            var next = worldPrefab.Spawn(follow.position, "Bonus");
            next.SetColor(Color.green);
            next.UpdateText();
            Check(next.GetTextMesh().text.Contains("Bonus"), "text spawn");
            Record(next.GetTextMeshs().Length);
            next.DestroyDNP();
        }
        if(step<120)
        {
            Check(world && overlay,"premature despawn");
            if(!world || !overlay)return;
            Position(world.transform.position);
            Position(overlay.transform.localPosition);
            Record(worldFade);Record(panelFade);
        }
        if(step==72)
        {
            Check(worldUpdates>3 && panelUpdates>3,"fade-in events");
            Check(worldFade>.99f && panelFade>.99f,"opaque interval");
        }
        if(step==148)
        {
            Check(expired==2 && fading==2,"expiry events");
            Check(!world && !overlay,"automatic destruction");
            Record(expired);Record(fading);
            // Configure an independent in-memory template. The installed
            // prefabs and scripts remain untouched.
            pool=Instantiate(worldPrefab);
            pool.gameObject.SetActive(false);
            pool.enablePooling=true;
            pool.poolSize=2;
            borrowed=pool.Spawn(follow.position,86);
        }
        if(step==153)
        {
            Check(borrowed.GetTextMesh().text.Contains("86"),"borrowed");
            borrowed.DestroyDNP();
            Check(!borrowed.gameObject.activeSelf,"pool return");
        }
        if(step==156)
        {
            var again=pool.Spawn(follow.position,37);
            Check(again==borrowed && again.gameObject.activeSelf,"reuse");
            Record(again.number);
        }
        if (++step == 162)
        {
            Check(borrowed.GetTextMesh().text.Contains("37"),"fresh text");
            borrowed.DestroyDNP();
            Destroy(pool.gameObject);
            Finish();
        }
    }
}
