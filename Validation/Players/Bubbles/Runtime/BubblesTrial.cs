using System;
using UnityEngine;
using System.Collections.Generic;
using UnityEngine.VFX;
using Match3;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class BubblesTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[12];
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

    public VisualEffect bubbles, gems, reward, variant;
    public VisualEffectAsset ink;
    readonly VFXPoolSystem pool = new VFXPoolSystem();
    readonly List<VFXExposedProperty> properties = new List<VFXExposedProperty>();
    readonly List<string> names = new List<string>();
    const string Size = "EffectSizeMultiplier";
    VisualEffect first, second, third, current;
    float previousStep, previousMax;
    int sizeID;

    void Awake()
    {
        sizeID = Shader.PropertyToID(Size);
        previousStep = VFXManager.fixedTimeStep;
        previousMax = VFXManager.maxDeltaTime;
        pool.AddNewInstance(bubbles, 3);
    }

    void Record(VisualEffect fx)
    {
        var graph = fx.visualEffectAsset;
        Note(graph == bubbles.visualEffectAsset);
        Note(graph == ink);
        Note(graph == gems.visualEffectAsset);
        Note(fx == first); Note(fx == second); Note(fx == third);
        Note(fx.gameObject.activeInHierarchy);
        Note(fx.enabled);
        Note(fx.transform.position);
        Note(fx.playRate);
        Note(fx.pause);
        Note(fx.startSeed);
        Note(fx.resetSeedOnPlay);
        Note(fx.initialEventID == Shader.PropertyToID(fx.initialEventName));
        Note(fx.HasFloat(sizeID));
        Note(fx.HasInt(sizeID));
        Note(fx.HasVector4("Color"));
        Note(fx.HasTexture("Texture"));
        if (fx.HasFloat(Size)) Note(fx.GetFloat(sizeID));
        if (fx.HasVector4("Color")) {
            var c = fx.GetVector4("Color");
            Note(c.x); Note(c.y); Note(c.z); Note(c.w);
        }
        if (fx.HasTexture("Texture")) {
            var texture = fx.GetTexture("Texture");
            Note(texture != null);
            Note((int)fx.GetTextureDimension("Texture"));
            Note((int)graph.GetTextureDimension("Texture"));
            Note(texture ? texture.width : -1);
            Note(texture ? texture.height : -1);
        }
        graph.GetExposedProperties(properties);
        Note(properties.Count);
        int mask = 0;
        foreach (var prop in properties) {
            if (prop.name == Size && prop.type == typeof(float)) mask |= 1;
            if (prop.type == typeof(Vector4)) mask |= 2;
            if (prop.type == typeof(Texture2D)) mask |= 4;
            if (prop.type == typeof(Color)) mask |= 8;
            if (prop.type == typeof(Texture)) mask |= 16;
        }
        Note(mask);
        graph.GetEvents(names);
        Note(names.Count);
        fx.GetSystemNames(names);
        Note(names.Count);
        Note(names.Count > 0 && fx.HasSystem(names[0]));
        fx.GetSpawnSystemNames(names);
        Note(names.Count);
        if (stage == 1) {
            var name = names[0];
            int stateID = Shader.PropertyToID(name);
            using (var original = fx.GetSpawnSystemInfo(name))
            using (var other = fx.GetSpawnSystemInfo(stateID))
            using (var destination = new VFXSpawnerState()) {
                fx.GetSpawnSystemInfo(stateID, destination);
                Note(original.loopState == other.loopState);
                Note(original.playing == other.playing);
                Note(original.newLoop == other.newLoop);
                Note(original.loopCount == destination.loopCount);
                Note(original.loopIndex == destination.loopIndex);
                Note(original.spawnCount == destination.spawnCount);
                Note(original.deltaTime == destination.deltaTime);
                Note(original.totalTime == destination.totalTime);
                Note(original.delayBeforeLoop == destination.delayBeforeLoop);
                Note(original.loopDuration == destination.loopDuration);
                Note(original.delayAfterLoop == destination.delayAfterLoop);
                // Always attach the state to an actual spawner before reading.
                // Compare native transitions as well as managed playing.
                Note(original.playing == (original.loopState == VFXSpawnerLoopState.Looping));
                Note((int)destination.loopState);
                destination.playing = false;
                Note((int)destination.loopState);
                destination.playing = true;
                Note((int)destination.loopState);
                Note(destination.playing);
                for (int step = 0; step < 4; step++) {
                    destination.loopState = (VFXSpawnerLoopState)step;
                    Note((int)destination.loopState);
                    Note(destination.playing);
                }
                // Exercise each independent constraint on a reusable
                // spawner, then restore it from the original graph.
                for (int trial = 0; trial < 8; trial++) {
                    fx.GetSpawnSystemInfo(stateID, destination);
                    destination.loopCount = trial == 4 ? -1 : (trial & 1);
                    destination.loopDuration = (trial & 2) != 0 ? 1f : 0f;
                    destination.loopIndex = trial >= 5 ? trial-4 : 0;
                    destination.loopState = VFXSpawnerLoopState.Looping;
                    Note(destination.loopCount);
                    Note(destination.loopIndex);
                    Note(destination.loopDuration);
                    Note((int)destination.loopState);
                    Note(destination.playing);
                    destination.delayBeforeLoop = .5f;
                    destination.delayAfterLoop = .25f;
                    destination.loopState = VFXSpawnerLoopState.DelayingBeforeLoop;
                    Note((int)destination.loopState);
                    destination.loopState = VFXSpawnerLoopState.DelayingAfterLoop;
                    Note((int)destination.loopState);
                }
                for(int trial=0;trial<8;trial++) {
                    for(int step=0;step<4;step++) {
                        fx.GetSpawnSystemInfo(stateID,destination);
                        destination.loopCount = 3;
                        destination.loopIndex = 0;
                        destination.delayBeforeLoop = (trial&1)!=0 ? .25f : 0;
                        destination.loopDuration = (trial&2)!=0 ? .5f : 0;
                        destination.delayAfterLoop = (trial&4)!=0 ? .75f : 0;
                        destination.loopState=(VFXSpawnerLoopState)step;
                        Note((int)destination.loopState);Note(destination.loopIndex);
                        Note(destination.newLoop);Note(destination.playing);
                    }
                }
                for(int trial=0;trial<4;trial++){
                    fx.GetSpawnSystemInfo(stateID,destination);
                    destination.delayBeforeLoop=0;
                    destination.loopDuration=0;
                    destination.delayAfterLoop=0;
                    destination.loopCount=trial-1;
                    destination.loopIndex=0;
                    for(int step=0;step<4;step++) {
                        destination.loopState=(VFXSpawnerLoopState)(step==3?0:3);
                        Note((int)destination.loopState);Note(destination.loopIndex);
                        Note(destination.newLoop);Note(destination.playing);
                    }
                }
                destination.loopCount = 8;
                destination.loopIndex = 3;
                destination.spawnCount = 5.25f;
                destination.deltaTime = .25f;
                destination.totalTime = .75f;
                destination.delayBeforeLoop = .125f;
                destination.loopDuration = 1.5f;
                destination.delayAfterLoop = .625f;
                Note(destination.loopCount);
                Note(destination.loopIndex);
                Note(destination.spawnCount);
                Note(destination.deltaTime);
                Note(destination.totalTime);
                Note(destination.delayBeforeLoop);
                Note(destination.loopDuration);
                Note(destination.delayAfterLoop);
                destination.playing = true;
                Note((int)destination.loopState);
                Note(destination.playing);
                destination.playing = false;
                Note((int)destination.loopState);
                Note(destination.playing);
                fx.GetSpawnSystemInfo(stateID, destination);
                Note(original.spawnCount == destination.spawnCount);
            }
        }
        fx.GetParticleSystemNames(names);
        Note(names.Count);
        if (stage == 1) {
            foreach (var name in names) {
                var info = fx.GetParticleSystemInfo(name);
                var other = fx.GetParticleSystemInfo(Shader.PropertyToID(name));
                Note((int)info.capacity);
                Note(info.aliveCount <= info.capacity);
                Note(info.capacity == other.capacity);
                Note(info.sleeping == other.sleeping);
                Note(info.bounds.center == other.bounds.center);
                Note(info.bounds.size == other.bounds.size);
            }
        }
        fx.GetOutputEventNames(names);
        Note(names.Count);
        int owners = 0;
        foreach (var component in VFXManager.GetComponents()) {
            if (component == first) owners |= 1;
            if (component == second) owners |= 2;
            if (component == third) owners |= 4;
        }
        Note(owners);
        Note(VFXManager.fixedTimeStep);
        Note(VFXManager.maxDeltaTime);
        Note(bubbles.GetFloat(Size));
        Note(variant.GetFloat(Size));
    }
    void Update()
    {
        if (complete) return;
        switch (stage) {
            case 0:
                current = first = pool.PlayInstanceAt(bubbles, Vector3.left);
                Check(first != null && first != bubbles && first.HasFloat(Size), "Original pool activation");
                Check(ink == reward.visualEffectAsset, "Shared graph reference");
                break;
            case 1:
                current = second = pool.PlayInstanceAt(bubbles, Vector3.zero);
                current.SetFloat(sizeID, 2);
                Check(first != second && first.GetFloat(Size) != second.GetFloat(Size), "Independent overrides");
                break;
            case 2:
                current = third = pool.PlayInstanceAt(bubbles, Vector3.right);
                VFXManager.fixedTimeStep = .0125f;
                VFXManager.maxDeltaTime = .125f;
                current.pause = true;
                current.AdvanceOneFrame();
                current.Simulate(.0625f, 4);
                break;
            case 3:
                current = pool.GetInstance(bubbles);
                Check(current == first && third != first && third != second, "Queue wraparound");
                current.Stop();
                current.playRate = .75f;
                current.startSeed = 345;
                current.Reinit();
                break;
            case 4:
                current = second;
                current.ResetOverride(Size);
                Check(current.GetFloat(Size) == bubbles.GetFloat(Size), "Default restored");
                current.SendEvent(Shader.PropertyToID("OnPlay"));
                break;
            case 5:
                current.visualEffectAsset = ink;
                Check(current.HasVector4("Color") && !current.HasFloat(sizeID), "Switched asset");
                current.SetVector4("Color", new Vector4(.25f,.5f,.75f,1));
                break;
            case 6:
                current.visualEffectAsset = gems.visualEffectAsset;
                Check(current.HasTexture("Texture"), "Texture binding");
                current.SetTexture("Texture", gems.GetTexture("Texture"));
                current.Play();
                break;
            case 7:
                current.visualEffectAsset = bubbles.visualEffectAsset;
                current.SetFloat(Size, 2);
                current.gameObject.SetActive(false);
                break;
            case 8:
                current = pool.PlayInstanceAt(bubbles, Vector3.up);
                Check(current == second && current.GetFloat(sizeID) == 2, "Override after reuse");
                break;
            case 9:
                current = third;
                current.pause = false;
                current.Reinit();
                first.enabled = false;
                break;
            case 10:
                first.enabled = true;
                current = first;
                current.initialEventID = Shader.PropertyToID("OnStop");
                current.Reinit();
                break;
            case 11:
                current.initialEventName = "OnPlay";
                current.Play();
                VFXManager.fixedTimeStep = previousStep;
                VFXManager.maxDeltaTime = previousMax;
                break;
        }
        pool.Update();
        Record(current);
        if (stage == 11) { pool.Clean(); complete = true; }
        End();
    }
}
