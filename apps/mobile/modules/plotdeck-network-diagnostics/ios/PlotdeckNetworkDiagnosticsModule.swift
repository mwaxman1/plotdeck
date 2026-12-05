import ExpoModulesCore
import Network

/// Foreground DNS-SD observation. Only an advertised, plotter-named HTTP service receives OPTIONS *.
public class PlotdeckNetworkDiagnosticsModule: Module {
  private let queue = DispatchQueue(label: "plotdeck.network.discovery")
  private var browsers: [NWBrowser] = []
  private var connections: [NWConnection] = []
  private var monitor: NWPathMonitor?
  private var active = false
  private var seenTypes = Set<String>()

  public func definition() -> ModuleDefinition {
    Name("PlotdeckNetworkDiagnostics")
    Events("onDiscovery")
    AsyncFunction("start") { () in self.start() }
    AsyncFunction("stop") { () in self.stop() }
    OnAppEntersBackground { self.stop() }
    OnDestroy { self.stop() }
  }

  private func emit(_ fields: [String: Any]) {
    guard active else { return }
    var event = fields
    event["at"] = ISO8601DateFormatter().string(from: Date())
    sendEvent("onDiscovery", event)
  }

  private func start() {
    stop()
    active = true
    let path = NWPathMonitor(requiredInterfaceType: .wifi)
    monitor = path
    path.pathUpdateHandler = { [weak self] update in
      self?.queue.async {
        guard let self = self, self.active else { return }
        let connected = update.status == .satisfied
        self.emit(["kind": "association", "connected": connected,
                   "evidence": connected ? "Wi-Fi transport available" : "No Wi-Fi transport observed"])
        if connected && self.browsers.isEmpty { self.browse("_services._dns-sd._udp", meta: true) }
      }
    }
    path.start(queue: queue)
  }

  private func browse(_ type: String, meta: Bool) {
    let browser = NWBrowser(for: .bonjour(type: type, domain: nil), using: meta ? .udp : .tcp)
    browsers.append(browser)
    browser.stateUpdateHandler = { [weak self] state in
      if case .failed(let error) = state {
        self?.emit(["kind": "error", "evidence": "DNS-SD browse failed: \(error)"])
      }
    }
    browser.browseResultsChangedHandler = { [weak self] results, changes in
      guard let self = self, self.active else { return }
      for result in results {
        guard case let .service(name, serviceType, _, _) = result.endpoint else { continue }
        if meta {
          let found = name
          if found.range(of: "^_[A-Za-z0-9-]+\\._(?:tcp|udp)$", options: .regularExpression) != nil,
             self.seenTypes.insert(found).inserted {
            self.browse(found, meta: false)
          }
        } else if name.range(of: "garmin|echomap|uhd2", options: [.regularExpression, .caseInsensitive]) != nil {
          let id = "\(name)|\(serviceType)"
          self.emit(["kind": "advertised", "id": id, "name": name,
                     "serviceType": serviceType, "evidence": "DNS-SD advertisement"])
          if serviceType.lowercased().trimmingCharacters(in: CharacterSet(charactersIn: ".")) == "_http._tcp" {
            self.probe(result.endpoint, id: id)
          }
        }
      }
    }
    browser.start(queue: queue)
  }

  private func probe(_ endpoint: NWEndpoint, id: String) {
    let connection = NWConnection(to: endpoint, using: .tcp)
    connections.append(connection)
    connection.stateUpdateHandler = { [weak self, weak connection] state in
      guard let self = self, let connection = connection, self.active else { return }
      if case .ready = state {
        connection.send(content: "OPTIONS * HTTP/1.0\r\n\r\n".data(using: .ascii), completion: .contentProcessed { _ in })
        connection.receive(minimumIncompleteLength: 1, maximumLength: 256) { data, _, _, _ in
          self.queue.async {
            guard let data = data, let text = String(data: data, encoding: .ascii),
                  let line = text.components(separatedBy: "\r\n").first,
                  line.range(of: "^HTTP/1\\.[01] [1-5][0-9][0-9]", options: .regularExpression) != nil else { return }
            self.emit(["kind": "response", "id": id, "evidence": String(line.prefix(80))])
            connection.cancel()
          }
        }
        self.queue.asyncAfter(deadline: .now() + 2) { connection.cancel() }
      }
    }
    connection.start(queue: queue)
  }

  private func stop() {
    active = false
    monitor?.cancel(); monitor = nil
    browsers.forEach { $0.cancel() }; browsers.removeAll()
    connections.forEach { $0.cancel() }; connections.removeAll()
    seenTypes.removeAll()
  }
}
