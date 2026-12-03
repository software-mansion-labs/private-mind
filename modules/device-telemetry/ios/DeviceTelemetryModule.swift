import ExpoModulesCore
import os

public class DeviceTelemetryModule: Module {
  public func definition() -> ModuleDefinition {
    Name("DeviceTelemetry")

    Function("snapshot") { () -> [String: Any] in
      UIDevice.current.isBatteryMonitoringEnabled = true
      let battery = UIDevice.current.batteryLevel
      return [
        "thermalState": Self.thermalName(ProcessInfo.processInfo.thermalState),
        "lowPowerMode": ProcessInfo.processInfo.isLowPowerModeEnabled,
        "availableMemoryBytes": Double(os_proc_available_memory()),
        "batteryLevel": battery < 0 ? -1.0 : Double(battery),
      ]
    }
  }

  private static func thermalName(_ state: ProcessInfo.ThermalState) -> String {
    switch state {
    case .nominal: return "nominal"
    case .fair: return "fair"
    case .serious: return "serious"
    case .critical: return "critical"
    @unknown default: return "unknown"
    }
  }
}
