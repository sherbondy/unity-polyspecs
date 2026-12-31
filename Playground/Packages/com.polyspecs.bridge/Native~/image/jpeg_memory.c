// Bind the pinned libjpeg memory backend to the same scratch budget as PNG.
// These definitions replace the static archive's default jmemnobs object.
// This software is based in part on the work of the Independent JPEG Group.
#define JPEG_INTERNALS
#include "jinclude.h"
#include "jpeglib.h"
#include "jmemsys.h"

extern void *psImageAllocate(size_t);
extern void psImageRelease(void *);
extern size_t psImageAvailable(void);

void *jpeg_get_small(j_common_ptr c, size_t n) { return psImageAllocate(n); }
void *jpeg_get_large(j_common_ptr c, size_t n) { return psImageAllocate(n); }
void jpeg_free_small(j_common_ptr c, void *p, size_t n) { psImageRelease(p); }
void jpeg_free_large(j_common_ptr c, void *p, size_t n) { psImageRelease(p); }
long jpeg_mem_init(j_common_ptr c) { return (long)psImageAvailable(); }
void jpeg_mem_term(j_common_ptr c) {}
size_t jpeg_mem_available(j_common_ptr c, size_t min, size_t max, size_t allocated) {
    size_t left = psImageAvailable();
    return left < max ? left : max;
}
void jpeg_open_backing_store(j_common_ptr c, backing_store_ptr info, long n) {
    ERREXIT(c, JERR_NO_BACKING_STORE);
}
