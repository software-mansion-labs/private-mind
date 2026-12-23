import AlarmKit
import Foundation
import SwiftUI

@available(iOS 26.0, *)
struct PrivateMindAlarm: AlarmMetadata {}

enum AlarmSchedulingError: Error {
  case notAllowed
}

@available(iOS 26.0, *)
enum AlarmScheduler {
  static func ensureAllowed() async throws {
    let manager = AlarmManager.shared
    var state = manager.authorizationState
    if state == .notDetermined {
      state = try await manager.requestAuthorization()
    }
    if state != .authorized {
      throw AlarmSchedulingError.notAllowed
    }
  }

  static func setAlarm(hour: Int, minute: Int, label: String) async throws {
    let time = Alarm.Schedule.Relative.Time(hour: hour, minute: minute)
    try await schedule(.relative(.init(time: time, repeats: .never)), label: label)
  }

  static func setTimer(seconds: Int, label: String) async throws {
    try await schedule(.fixed(Date().addingTimeInterval(TimeInterval(seconds))), label: label)
  }

  private static func schedule(_ schedule: Alarm.Schedule, label: String) async throws {
    try await ensureAllowed()
    let alert = alertTitled(LocalizedStringResource(stringLiteral: label))
    let attributes = AlarmAttributes<PrivateMindAlarm>(
      presentation: AlarmPresentation(alert: alert),
      tintColor: .accentColor
    )
    let configuration = AlarmManager.AlarmConfiguration<PrivateMindAlarm>.alarm(
      schedule: schedule,
      attributes: attributes
    )
    _ = try await AlarmManager.shared.schedule(id: UUID(), configuration: configuration)
  }

  private static func alertTitled(_ title: LocalizedStringResource) -> AlarmPresentation.Alert {
    if #available(iOS 26.1, *) {
      return AlarmPresentation.Alert(title: title)
    }
    return AlarmPresentation.Alert(
      title: title,
      stopButton: AlarmButton(text: "OK", textColor: .white, systemImageName: "stop.fill")
    )
  }

  static func dismissAlarm(hour: Int, minute: Int) throws -> Bool {
    let manager = AlarmManager.shared
    let matching = try manager.alarms.filter { alarm in
      switch alarm.schedule {
      case .relative(let relative)?:
        return relative.time.hour == hour && relative.time.minute == minute
      case .fixed(let date)?:
        let parts = Calendar.current.dateComponents([.hour, .minute], from: date)
        return parts.hour == hour && parts.minute == minute
      default:
        return false
      }
    }
    for alarm in matching {
      try manager.cancel(id: alarm.id)
    }
    return !matching.isEmpty
  }
}
