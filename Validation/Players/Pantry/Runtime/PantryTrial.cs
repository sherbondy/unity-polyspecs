using System;
using UnityEngine;
using System.Collections.Generic;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class PantryTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[8];
    public float[] samples = new float[4096];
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

    [Serializable]
    public sealed class Stash
    {
        public string title;
        public List<int> scores;
        public long coins;
        public bool unlocked;
        public Vector2 checkpoint;
        public string[] slots;
    }
    int step;
    string prefix;
    string Key(string leaf) => prefix + "/" + leaf;
    void Text(string word)
    {
        if (word == null) { Note(-1); return; }
        Note(word.Length);
        for (int i = 0; i < word.Length; ++i) Note((int)word[i]);
    }
    void Read(string leaf)
    {
        string key = Key(leaf);
        Note(PlayerPrefs.HasKey(key));
        Note(PlayerPrefs.GetInt(key));
        Note(PlayerPrefs.GetInt(key, -17));
        Note(PlayerPrefs.GetFloat(key));
        Note(PlayerPrefs.GetFloat(key, .375f));
        Text(PlayerPrefs.GetString(key));
        Text(PlayerPrefs.GetString(key, "empty"));
    }
    void Score(int value)
    {
        PlayerPrefs.SetInt(Key("score"), value);
        int score = PlayerPrefs.GetInt(Key("score"));
        Check(score == value, "Signed score");
        Note((score >> 16) & 65535); Note(score & 65535);
    }
    void Update()
    {
        if(complete)return;
        switch (++step)
        {
            case 1:
                prefix = "PolySpecsValidation-" + Guid.NewGuid().ToString("N");
                Check(!PlayerPrefs.HasKey(Key("score")), "Fresh save");
                Read("score"); Read("音楽 / café"); End(); break;
            case 2:
                PlayerPrefs.SetString(Key("score"), "42");
                Read("score");
                PlayerPrefs.SetInt(Key("score"), 42);
                Read("score");
                PlayerPrefs.SetFloat(Key("score"), 42.875f);
                Read("score"); End(); break;
            case 3:
                foreach (string value in new[] { "", "007", "stage \u2606", "Line\nTwo", "北風 🍉", "mark\0tail" })
                {
                    PlayerPrefs.SetString(Key("音楽 / café"), value);
                    Read("音楽 / café");
                }
                PlayerPrefs.SetString(Key("Score"), "Case");
                Read("Score"); Read("score"); End(); break;
            case 4:
                foreach (int value in new[] { 0, -1, 123, 123456789, int.MaxValue, int.MinValue })
                    Score(value);
                End(); break;
            case 5:
                foreach (float volume in new[] { 0, .1f, 1f/3, -.5f, 32.125f })
                {
                    PlayerPrefs.SetFloat(Key("volume"), volume);
                    Check(PlayerPrefs.GetFloat(Key("volume")) == volume, "Exact setting");
                    Read("volume");
                }
                End(); break;
            case 6:
                var data = new Stash {
                    title = "Café \"été\"\\庭", scores = new List<int> { 2, 8, 77, 42 },
                    unlocked = true, coins = 9007199254740993L,
                    checkpoint = new Vector2(18.25f, -.125f),
                    slots = new[] { "緑", "K", "", "\t" }
                };
                PlayerPrefs.SetString(Key("state"), JsonUtility.ToJson(data));
                PlayerPrefs.Save();
                Note(PlayerPrefs.HasKey(Key("state"))); Read("score"); End(); break;
            case 7:
                var stash = JsonUtility.FromJson<Stash>(PlayerPrefs.GetString(Key("state")));
                Check(stash != null && stash.unlocked && stash.scores.Count == 4, "Load saved progress");
                Check(stash.coins == 9007199254740993L, "Preserve 64-bit wallet");
                Note(stash.coins == 9007199254740993L); Note(stash.unlocked); Text(stash.title);
                foreach(int value in stash.scores) Note(value);
                Note(stash.checkpoint);
                foreach (string slot in stash.slots) Text(slot);
                End(); break;
            case 8:
                foreach(string leaf in new[] { "Score", "score", "volume", "state", "音楽 / café" })
                {
                    string key = Key(leaf);
                    Check(PlayerPrefs.HasKey(key), "Independent keys");
                    PlayerPrefs.DeleteKey(key);
                    Check(!PlayerPrefs.HasKey(key), "Removed");
                    Read(leaf);
                }
                PlayerPrefs.Save();
                End(); complete = true; break;
        }
    }
}
