using System.Collections.Generic;
using UnityEngine;

// A generic database may use a managed element type in one game and
// close over a ScriptableObject in another.
public abstract class AssetLinks<T> : ScriptableObject where T : class
{
    [SerializeReference] public List<T> entries;
}

public sealed class ReferenceCatalog : AssetLinks<ReferenceCatalog>
{
    public int number;
}
