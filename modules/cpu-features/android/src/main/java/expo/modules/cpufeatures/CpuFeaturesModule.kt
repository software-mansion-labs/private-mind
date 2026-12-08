package expo.modules.cpufeatures

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val LSE_ATOMICS_PRESENT = "present"
private const val LSE_ATOMICS_ABSENT = "absent"
private const val NOT_ARM64 = "not-arm64"
private const val UNKNOWN = "unknown"

internal object LseAtomicsProbe {
  init {
    System.loadLibrary("pm-cpu-features")
  }

  fun read(): String = when (hwcapAtomics()) {
    1 -> LSE_ATOMICS_PRESENT
    0 -> LSE_ATOMICS_ABSENT
    -1 -> NOT_ARM64
    else -> UNKNOWN
  }

  @JvmStatic
  private external fun hwcapAtomics(): Int
}

class CpuFeaturesModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("CpuFeatures")

    Function("readLseAtomics") {
      runCatching { LseAtomicsProbe.read() }.getOrDefault(UNKNOWN)
    }
  }
}
