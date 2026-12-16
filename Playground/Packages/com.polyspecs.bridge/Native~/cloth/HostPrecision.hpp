#pragma once

// NvCloth's NEON path refines both estimates before using them. On
// x86 the raw SSE estimates vary by CPU and can move a collision across
// a contact boundary. Evaluate these two operations at full precision
// in the host reference build. Keep all other vector operations.
#if defined(__x86_64__) || defined(__i386__)
#include <xmmintrin.h>
#define _mm_rcp_ps(v) _mm_div_ps(_mm_set1_ps(1.0f), (v))
#define _mm_rsqrt_ps(v) _mm_div_ps(_mm_set1_ps(1.0f), _mm_sqrt_ps(v))
#endif
