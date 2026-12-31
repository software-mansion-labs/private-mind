import ExpoModulesCore

final class AlarmsNotAllowedException: Exception {
  override var reason: String {
    "the user has not allowed Private Mind to set alarms. Alarms can be allowed in Settings > Private Mind > Alarms"
  }
}

final class AlarmKitMissingException: Exception {
  override var reason: String {
    "alarms need iOS 26 or newer"
  }
}

public class ClockIntentsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ClockIntents")

    Function("isAvailable") { () -> Bool in
      if #available(iOS 26.0, *) {
        return true
      }
      return false
    }

    AsyncFunction("setTimer") { (seconds: Int, label: String) async throws -> Bool in
      guard #available(iOS 26.0, *) else { throw AlarmKitMissingException() }
      try await Self.translatingRefusal { try await AlarmScheduler.setTimer(seconds: seconds, label: label) }
      return true
    }

    AsyncFunction("setAlarm") { (hour: Int, minute: Int, label: String) async throws -> Bool in
      guard #available(iOS 26.0, *) else { throw AlarmKitMissingException() }
      try await Self.translatingRefusal {
        try await AlarmScheduler.setAlarm(hour: hour, minute: minute, label: label)
      }
      return true
    }

    AsyncFunction("dismissAlarm") { (hour: Int, minute: Int) throws -> Bool in
      guard #available(iOS 26.0, *) else { throw AlarmKitMissingException() }
      return try AlarmScheduler.dismissAlarm(hour: hour, minute: minute)
    }
  }

  private static func translatingRefusal(_ work: () async throws -> Void) async throws {
    do {
      try await work()
    } catch AlarmSchedulingError.notAllowed {
      throw AlarmsNotAllowedException()
    }
  }
}
