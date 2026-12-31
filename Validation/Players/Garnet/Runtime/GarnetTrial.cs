using System;
using System.Collections.Generic;
using UnityEngine;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;
using Cysharp.Threading.Tasks;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class GarnetTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[12];
    public float[] samples = new float[2048];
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


    int notifications;
    readonly StringBuilder ledger = new StringBuilder();

    void Arrived(string item, int count, float rating, byte slot, bool fresh)
    {
        notifications++;
        ledger.Append(item).Append(" x").Append(count).Append(' ');
        ledger.AppendFormat(CultureInfo.InvariantCulture, "{0:F2}", rating);
        ledger.Append("/").Append(slot).Append(fresh ? '+' : '-');
    }

    void Start() { Collect().Forget(); }

    static async UniTask<int> WaitFor(int i)
    {
        await UniTask.NextFrame();
        return i;
    }

    async UniTask Collect()
    {
        var qty = new UniTaskCompletionSource<int>();
        var label = new UniTaskCompletionSource<string>();
        var together = UniTask.WhenAll(label.Task, qty.Task, UniTask.FromResult(2.75f),
            UniTask.FromResult((byte)4), UniTask.FromResult(true), UniTask.FromResult(new Vector3(3, -2, 1)));
        Note((int)together.Status);
        Note(qty.TrySetResult(9));
        Note((int)together.Status);
        Check(together.Status == UniTaskStatus.Pending, "partial delivery");
        End();
        await UniTask.NextFrame();
        Note(label.TrySetResult("Gem"));
        Note((int)together.Status);
        var first = await together;
        Note(first.Item1 == "Gem");
        Note(first.Item2);
        Note(first.Item3);
        Note(first.Item4);
        Note(first.Item5);
        Note(first.Item6);
        Check(first.Item1 == "Gem" && first.Item2 == 9 && first.Item6.y == -2, "independent completions");
        End();

        Action<string,int,float,byte,bool> notify = Arrived;
        notify += Arrived;
        notify(first.Item1, first.Item2, first.Item3, first.Item4, first.Item5);
        notify -= Arrived;
        notify("Map", 2, .5f, 6, false);
        Note(notifications); Note(ledger.Length);
        foreach (char c in ledger.ToString()) Note((int)c);
        Check(ledger.ToString() == "Gem x9 2.75/4+Gem x9 2.75/4+Map x2 0.50/6-", "delivery log");
        End();

        var page = await UniTask.WhenAll(WaitFor(1), UniTask.FromResult(2), WaitFor(3),
            UniTask.FromResult(4), WaitFor(5), WaitFor(6), UniTask.FromResult(7),
            WaitFor(8), WaitFor(9), UniTask.FromResult(10), WaitFor(11), WaitFor(12),
            UniTask.FromResult(13), WaitFor(14), WaitFor(15));
        var all = new[] { page.Item1, page.Item2, page.Item3, page.Item4, page.Item5,
            page.Item6, page.Item7, page.Item8, page.Item9, page.Item10, page.Item11,
            page.Item12, page.Item13, page.Item14, page.Item15 };
        for (int i = 0; i < all.Length; i++)
        {
            Note(all[i]);
            Check(all[i] == i + 1, "long tuple order");
        }
        End();

        var lookup = all.ToLookup(i => i % 4, i => i + 100);
        for (int i = 0; i < 5; i++)
        {
            Note(lookup.Contains(i));
            Note(lookup[i].Count());
            Note(lookup[i].Sum());
        }
        foreach (var group in all.GroupBy(i => i % 4))
        {
            Note(group.Key);
            Note(group.First()); Note(group.Last());
        }
        Check(lookup[0].Sum() == 324 && !lookup[5].Any(), "lookup");
        End();

        var shelf = new GameObject("Shelf");
        var gem = new GameObject("Item");
        gem.SetActive(false);
        var operation = UnityEngine.Object.InstantiateAsync(gem, lookup[0].Count(), shelf.transform);
        AsyncInstantiateOperation batch = operation;
        var items = await operation.ToUniTask();
        var objects = batch.Result;
        Note(items.Length); Note(objects.Length);
        for (int i = 0; i < items.Length; i++)
        {
            Note(items[i] == objects[i]);
            Note(items[i].transform.parent == shelf.transform);
            items[i].name = "Slot " + i;
            Note(!items[i].activeSelf);
        }
        Check(items.Length == 3 && objects[2] == items[2], "delivery batch");
        End();

        var delivered = new UniTaskCompletionSource<int>();
        SendOrPostCallback reveal = item => ((GameObject)item).SetActive(true);
        var context = SynchronizationContext.Current;
        context.Post(arg => {
            int shown = 0;
            foreach (var item in (UnityEngine.Object[])arg)
            {
                reveal(item);
                if (((GameObject)item).activeInHierarchy) shown++;
            }
            delivered.TrySetResult(shown);
        }, objects);
        Note((int)delivered.Task.Status);
        int visible = await delivered.Task;
        Note(visible); Note(shelf.transform.childCount); Note(gem.activeSelf);
        Check(visible == items.Length && !gem.activeSelf, "delivered to main loop");
        Destroy(gem); Destroy(shelf);
        End();

        var failed = new UniTaskCompletionSource<int>();
        var errors = UniTask.WhenAll(UniTask.FromResult(1), WaitFor(2), failed.Task,
            WaitFor(4), WaitFor(5), UniTask.FromResult(6));
        failed.TrySetException(new FormatException("invalid quantity"));
        bool caught = false;
        try { await errors; }
        catch (FormatException error) { caught = error.Message == "invalid quantity"; }
        Note(caught);
        Check(caught, "first fault");
        await UniTask.NextFrame();
        End();

        using (var stop = new CancellationTokenSource())
        {
            var pending = UniTask.WaitUntil(() => false, cancellationToken: stop.Token);
            stop.Cancel();
            bool cancelled = await pending.SuppressCancellationThrow();
            Note(cancelled);
            Check(cancelled, "cancel pending request");
        }
        End();

        var path = Path.Combine(Application.temporaryCachePath, "cargo-" + Guid.NewGuid().ToString("N"));
        var dir = Directory.CreateDirectory(path);
        var file = new FileInfo(Path.Combine(dir.FullName, "receipt.txt"));
        try
        {
            Note(file.Name == "receipt.txt");
            Note(file.Extension == ".txt");
            Note(file.Directory.Name == dir.Name);
            Note(file.Directory.FullName == dir.FullName);
            Note(file.Exists);
            Check(!file.Exists && file.Directory.Exists, "new receipt");
            End();
            File.WriteAllText(file.FullName, ledger.ToString());
            file.Refresh();
            Note(file.Exists);
            Note((int)file.Length);
            Note(file.Directory.GetFiles("*.txt").Length);
            Check(file.Exists && File.ReadAllText(file.FullName) == ledger.ToString(), "receipt text");
            End();
            var copy = file.CopyTo(Path.Combine(dir.FullName, "recent.txt"));
            Note(copy.Name == "recent.txt");
            Note(copy.Directory.FullName == dir.FullName);
            Note((int)copy.Length);
            Note(dir.GetFiles("*.txt").Length);
            Check(copy.Length == file.Length, "receipt copy");
        }
        finally
        {
            Directory.Delete(path, true);
        }
        file.Refresh();
        Note(file.Exists);
        Check(!Directory.Exists(path) && !file.Exists, "retired receipts");
        End();
        complete = true;
    }
}
