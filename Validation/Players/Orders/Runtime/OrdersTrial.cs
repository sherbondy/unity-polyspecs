using System;
using UnityEngine;
using Bagel;
using System.Collections.Generic;
using Unity.Localization;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class OrdersTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[10];
    public float[] samples = new float[8192];
    public string failure;
    public bool complete;
    void Check(bool success, string reason)
    {
        checks++;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Note(float x)
    {
        if (!float.IsFinite(x)) failure = "Nonfinite measurement";
        samples[count++] = x;
    }

    void Note(bool b) => Note(b ? 1f : 0f);
    void Note(Vector2 v) { Note(v.x); Note(v.y); }
    void Note(Vector3 v) { Note(v.x); Note(v.y); Note(v.z); }
    void Note(Quaternion v) { Note(v.x); Note(v.y); Note(v.z); Note(v.w); }
    void Note(Rect v) { Note(v.x); Note(v.y); Note(v.width); Note(v.height); }
    void End() => sections[stage++] = count;

    public BakeryState template;
    int events, earned, bonuses, frames;
    BakeryState bakery;
    string progress;
    long savedCoins;

    void Watch()
    {
        bakery.propertyChanged += (sender, e) => events++;
        bakery.coinsCollected += value => earned += (int)value;
        bakery.milestoneReached += (shop,reward) => bonuses += reward;
    }

    void Record()
    {
        var b = bakery;
        Note(b.playerLevel); Note(b.coins); Note(b.gems); Note(b.tickets);
        Note(b.tutorialDone); Note((float)b.register); Note(b.registerFill); Note(b.isRegisterFull);
        Note(b.openShopCount); Note(b.upgradeableShopCount);
        Note(b.ownedRecipeCount); Note(b.recipeCount); Note(b.newRecipeCount);
        Note(b.recipeMultiplier); Note((float)b.incomePerSecond); Note((float)b.registerCapacity);
        Note((int)b.mood); Note(b.tapBakeValue); Note(b.canDrawOne); Note(b.canDrawFive); Note(b.canBuyTicket);
        Note(events); Note(earned); Note(bonuses);
        foreach (var s in b.shops)
        {
            Note(s.level); Note(s.unlocked); Note(s.milestoneProgress);
            Note(s.isNextUpgradeMilestone); Note((float)s.incomePerSecond);
            Note(s.upgradeCost); Note(s.canAffordUpgrade); Note(s.canAffordUnlock);
        }
        foreach (var r in b.recipes) { Note(r.owned); Note(r.isNew); }
        End();
    }

    void Text(string value)
    {
        Check(!string.IsNullOrEmpty(value), "Translated text");
        Note(value.Length);
        for (int i = 0; i < value.Length; ++i) Note((int)value[i]);
    }

    void Update()
    {
        if (complete) return;
        switch (++frames)
        {
            case 1:
                bakery = BakeryState.CreateRuntimeCopy(template);
                Check(bakery && bakery != template && bakery.catalog == template.catalog, "Runtime clone");
                Check(bakery.shops.Count >= 3 && bakery.recipeCount > 0, "Catalog");
                Check(bakery.playerName == template.playerName && bakery.shops[0] != template.shops[0], "Separate save");
                Watch();
                Record();
                break;
            case 2:
                var balance = bakery.coins;
                bakery.Tick(0f); bakery.Tick(-2f); bakery.Tick(0.125f);
                var amount = bakery.Collect();
                Check(amount > 0 && earned == amount && bakery.coins == balance + amount, "Register");
                Check(bakery.Collect() == 0, "Empty register");
                Note(amount); Note(bakery.TapBake());
                Check(events > 0 && bakery.coins > balance + amount, "Collection events");
                Record();
                break;
            case 3:
                var level = bakery.playerLevel;
                Check(!bakery.TryUpgradeShop(-1, out _), "Invalid shop");
                Check(!bakery.TryUpgradeShop(2, out _), "Locked shop");
                Check(bakery.TryUpgradeShop(0, out var milestone) && milestone, "First milestone");
                Check(bakery.playerLevel == level + 1 && bonuses == bakery.catalog.milestoneGemReward, "Milestone event");
                Check(template.shops[0].level < bakery.shops[0].level, "Template isolation");
                Record();
                break;
            case 4:
                Check(!bakery.TryUnlockShop(2), "Insufficient coins");
                for (int i = 0; i < 12 && !bakery.shops[2].canAffordUnlock; i++)
                {
                    bakery.Tick(120f);
                    Check(bakery.isRegisterFull, "Idle cap");
                    bakery.Collect();
                }
                Check(bakery.TryUnlockShop(2) && !bakery.TryUnlockShop(2), "Buy once");
                bakery.Tick(4.5f);
                Record();
                break;
            case 5:
                int before = bakery.tickets;
                var first = new List<DrawResult>();
                Check(bakery.TryBuyTicket() && bakery.tickets == before + 1, "Ticket counter");
                Check(!bakery.TryDraw(99, first) && first.Count == 0, "Stock protection");
                Check(bakery.TryDraw(1, first) && first.Count == 1, "Tutorial recipe");
                Check(first[0].pastry.id == bakery.catalog.firstDrawRecipeId, "Guaranteed first draw");
                Note(first[0].isNew); Note(first[0].duplicateCoins);
                Record();
                break;
            case 6:
                bakery.tutorialDone = true;
                bakery.playerName = "Fleur かわいい";
                bakery.MarkRecipesSeen();
                progress = JsonUtility.ToJson(bakery.ToSaved());
                savedCoins = bakery.coins;
                Check(!string.IsNullOrEmpty(progress) && bakery.newRecipeCount == 0, "Encode progress");
                Record();
                BakeryState.DestroyRuntimeCopy(bakery);
                break;
            case 7:
                Check(!bakery, "Destroy runtime instance");
                bakery = BakeryState.CreateRuntimeCopy(template);
                Watch();
                bakery.Load(JsonUtility.FromJson<BakeryState.Saved>(progress));
                Check(bakery.coins == savedCoins && bakery.tutorialDone && bakery.playerName == "Fleur かわいい", "Recover progress");
                Check(bakery.shops[2].unlocked && bakery.shops[0].level == 5 && bakery.newRecipeCount == 0, "Restored purchases");
                Record();
                break;
            case 8:
                // The sample seeds its own draw. Compare the guarantees on every
                // run without requiring two separate players to roll the same item.
                var batch = new List<DrawResult>();
                long purse = bakery.coins;
                int owned = bakery.ownedRecipeCount;
                int tickets = bakery.tickets;
                Check(bakery.TryDraw(5, batch), "Draw five");
                bool rare = false;
                foreach (var result in batch)
                {
                    if (result.isNew) owned++;
                    else purse += result.duplicateCoins;
                    if (result.pastry.rarity >= bakery.catalog.multiDrawMinimumRarity) rare = true;
                }
                Check(rare && bakery.coins == purse && bakery.ownedRecipeCount == owned, "Rewards");
                Check(batch.Count == 5 && bakery.tickets == tickets - 5, "Spent tickets");
                Note(batch.Count); Note(rare); Note(bakery.tickets); Note(bakery.coins == purse); Note(bakery.ownedRecipeCount == owned);
                End();
                break;
            case 9:
                events = 0;
                bakery.ResetTo(template);
                Check(bakery.coins == template.coins && !bakery.shops[2].unlocked && bakery.playerName == template.playerName, "Reset");
                Check(bakery.shops[0].level == 4 && !template.shops[2].unlocked, "Original state");
                Record();
                break;
            case 10:
                var set = LocalizationSettings.Instance;
                string original = null;
                foreach (var tag in new [] { "en", "ja", "fr" })
                {
                    LocalizationSettings.SelectedLocale = set.GetLocale(tag);
                    Check(LocalizedText.localeCode == tag, "Locale");
                    Note(LocalizedText.isFrench); Note(LocalizedText.isJapanese);
                    var headline = bakery.recipes[0].description;
                    if (original == null) original = headline;
                    else Check(headline != original, "Locale switch");
                    foreach (var shop in bakery.shops) { Text(shop.displayName); Text(shop.secondaryName); }
                    foreach (var recipe in bakery.recipes) Text(recipe.displayName);
                    Text(headline);
                }
                End();
                BakeryState.DestroyRuntimeCopy(bakery);
                complete = true;
                break;
        }
    }
}
