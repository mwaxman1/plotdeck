import CoreBluetooth
import ExpoModulesCore
import ExternalAccessory

/// Capability inspection only. Bluetooth Classic SPP is not presumed accessible on iOS.
/// No output stream, motor command, or synthetic success result is exposed.
public class PlotdeckMotorDiagnosticsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PlotdeckMotorDiagnostics")

    AsyncFunction("inspect") { () -> [String: Any] in
      let accessories = EAAccessoryManager.shared().connectedAccessories.map { accessory in
        [
          "name": accessory.name,
          "address": "not-exposed-on-ios",
          "services": accessory.protocolStrings,
          "manufacturer": accessory.manufacturer,
          "model": accessory.modelNumber,
          "protocols": accessory.protocolStrings
        ] as [String: Any]
      }
      return [
        "platform": "ios",
        "status": "inspection-only",
        "reason": "A connected External Accessory protocol does not establish i-Pilot access.",
        "devices": accessories
      ]
    }

    // Slice 20: three independent results, each from an API read at call time. Nothing here
    // creates a Bluetooth manager, scans, opens an accessory session or requests a permission.
    AsyncFunction("inspectCapability") { () -> [String: Any] in
      return [
        "coreBluetooth": PlotdeckMotorDiagnosticsModule.coreBluetooth(),
        "externalAccessory": PlotdeckMotorDiagnosticsModule.externalAccessory(),
        "classicSpp": PlotdeckMotorDiagnosticsModule.classicSpp()
      ]
    }

    AsyncFunction("connectDiagnostic") { (_: String, _: String) -> [String: Any] in
      return [
        "platform": "ios",
        "phase": "unsupported",
        "reason": "No supported i-Pilot External Accessory protocol or BLE control service has been demonstrated.",
        "movementEnabled": false,
        "propState": "unknown"
      ]
    }

    AsyncFunction("status") { () -> [String: Any] in
      return ["platform": "ios", "phase": "unsupported", "movementEnabled": false, "propState": "unknown"]
    }

    AsyncFunction("disconnect") { () -> [String: Any] in
      return ["platform": "ios", "phase": "unsupported", "movementEnabled": false, "propState": "unknown"]
    }
  }

  private static func result(_ outcome: String, _ evidence: String) -> [String: Any] {
    return ["outcome": outcome, "at": ISO8601DateFormatter().string(from: Date()), "evidence": evidence]
  }

  private static func declared(_ key: String) -> Bool {
    return Bundle.main.object(forInfoDictionaryKey: key) != nil
  }

  /// Static authorization read: no manager is created, so no prompt and no radio power state.
  private static func coreBluetooth() -> [String: Any] {
    let plist = declared("NSBluetoothAlwaysUsageDescription") ? "usage description declared" : "no NSBluetoothAlwaysUsageDescription"
    switch CBManager.authorization {
    case .allowedAlways: return result("available", "CBManager.authorization = allowedAlways; radio power state not read")
    case .notDetermined: return result("not-determined", "CBManager.authorization = notDetermined; \(plist)")
    case .denied: return result("permission-denied", "CBManager.authorization = denied")
    case .restricted: return result("permission-denied", "CBManager.authorization = restricted")
    @unknown default: return result("unexpected", "CBManager.authorization raw value \(CBManager.authorization.rawValue)")
    }
  }

  /// Lists connected MFi accessories and the protocols this app declares; opens no session.
  private static func externalAccessory() -> [String: Any] {
    let accessories = EAAccessoryManager.shared().connectedAccessories
    let protocols = Bundle.main.object(forInfoDictionaryKey: "UISupportedExternalAccessoryProtocols") as? [String] ?? []
    let names = accessories.map { "\($0.name) [\($0.protocolStrings.joined(separator: ", "))]" }.joined(separator: "; ")
    return result("available", "\(accessories.count) connected accessories\(names.isEmpty ? "" : ": \(names)"); \(protocols.count) protocols declared by this app")
  }

  /// iOS has no public RFCOMM API; the only serial path is an External Accessory protocol the app declares.
  private static func classicSpp() -> [String: Any] {
    #if canImport(IOBluetooth)
    let rfcommApi = true
    #else
    let rfcommApi = false
    #endif
    let protocols = Bundle.main.object(forInfoDictionaryKey: "UISupportedExternalAccessoryProtocols") as? [String] ?? []
    if !rfcommApi && protocols.isEmpty {
      return result("unsupported", "IOBluetooth is not available on iOS and this app declares no External Accessory protocol")
    }
    return result("unexpected", "RFCOMM API importable: \(rfcommApi); declared protocols: \(protocols.joined(separator: ", ")) — needs review, not a transport")
  }
}
