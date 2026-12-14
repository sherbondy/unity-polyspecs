using UnityEngine;

public sealed class AddressCrate : MonoBehaviour
{
    public Texture2D decal;
    public int serial;
    public bool awake;

    void Awake()
    {
        awake = true;
        serial++;
    }
}
