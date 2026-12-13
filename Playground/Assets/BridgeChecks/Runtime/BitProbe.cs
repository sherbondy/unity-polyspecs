using UnityEngine;

namespace PolySpecs.Checks
{
    public sealed class BitProbe : MonoBehaviour
    {
        public long negative;
        public ulong mask;
        public bool bit,order,recovered;
        public int narrowed;
        public string signedText,shifted,hex,product,quotient;
        void Start()
        {
            ulong value=mask|1UL<<60;
            bit=(value&(1UL<<60))!=0;
            order=value>0x1fffffffffffffUL;
            signedText=negative.ToString();
            shifted=(value>>37).ToString();
            hex=(value^(1UL<<63)).ToString("X16");
            product=unchecked(negative*8765413L).ToString();
            quotient=(negative/47L).ToString();
            narrowed=unchecked((int)negative);
            recovered=(negative/47L)*47L+negative%47L==negative;
        }
    }
}
