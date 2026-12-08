#include <jni.h>
#include <sys/auxv.h>

#if defined(__aarch64__)
#include <asm/hwcap.h>
#endif

#define LSE_ATOMICS_ABSENT 0
#define LSE_ATOMICS_PRESENT 1
#define NOT_ARM64 -1

JNIEXPORT jint JNICALL
Java_expo_modules_cpufeatures_LseAtomicsProbe_hwcapAtomics(JNIEnv *env, jclass type) {
  (void)env;
  (void)type;
#if defined(__aarch64__)
  return (getauxval(AT_HWCAP) & HWCAP_ATOMICS) ? LSE_ATOMICS_PRESENT : LSE_ATOMICS_ABSENT;
#else
  return NOT_ARM64;
#endif
}
