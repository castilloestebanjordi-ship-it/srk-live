// SRK Live para iPhone — © 2026 Jordi Castillo Esteban (Soul Racing Kart).
//
// Todo lo que la pantalla le pide al iPhone pasa por srkapp://app/…: los ficheros de la app, las páginas de
// Apex Timing (/__net, porque el navegador no puede leer otra web), lo que se guarda (/__data/…),
// los avisos (/__notify) y la pantalla encendida (/__awake).

import Foundation
import UIKit
import UserNotifications
import WebKit

final class AppScheme: NSObject, WKURLSchemeHandler {
    static let scheme = "srkapp"
    private var stopped = Set<ObjectIdentifier>()
    private let lock = NSLock()

    static let session: URLSession = {
        let c = URLSessionConfiguration.default
        c.requestCachePolicy = .reloadIgnoringLocalCacheData
        c.urlCache = nil
        c.timeoutIntervalForResource = 60
        return URLSession(configuration: c)
    }()

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        let req = task.request
        let path = req.url?.path ?? "/"
        let method = (req.httpMethod ?? "GET").uppercased()
        let body = req.httpBody ?? Data()
        let query = req.url.flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false)?.queryItems } ?? []
        func q(_ name: String) -> String? { query.first(where: { $0.name == name })?.value }

        switch path {
        case "/__info":
            reply(task, json: ["shell": AppFiles.bundledVersion, "app": AppFiles.version(AppFiles.appDir), "platform": "ios"])
        case _ where path.hasPrefix("/__data/"):
            let rel = String(path.dropFirst("/__data/".count))
            guard !rel.isEmpty, !rel.split(separator: "/").contains("..") else { return reply(task, status: 400, data: Data()) }
            let url = AppFiles.data.appendingPathComponent(rel)
            switch method {
            case "GET":
                guard let d = try? Data(contentsOf: url) else { return reply(task, status: 404, data: Data("null".utf8)) }
                reply(task, status: 200, data: d, type: "application/json")
            case "DELETE":
                try? FileManager.default.removeItem(at: url)
                reply(task, json: ["ok": true])
            default:
                try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
                try? body.write(to: url, options: .atomic)
                reply(task, json: ["ok": true])
            }
        case "/__net":
            let reqs = (try? JSONSerialization.jsonObject(with: body) as? [[String: Any]]) ?? []
            Task {
                let out = await Net.fetchAll(reqs)
                await MainActor.run { self.reply(task, json: out) }
            }
        case "/__notify-ask":
            Notify.ask()
            reply(task, json: ["ok": true])
        case "/__notify":
            let m = (try? JSONSerialization.jsonObject(with: body) as? [String: Any]) ?? [:]
            Notify.send(title: m["title"] as? String ?? "SRK Live", text: m["text"] as? String ?? "")
            reply(task, json: ["ok": true])
        case "/__awake":
            let on = q("on") != "0"
            DispatchQueue.main.async { UIApplication.shared.isIdleTimerDisabled = on }
            reply(task, json: ["ok": true])
        case "/__log":
            AppScheme.log(String(data: body, encoding: .utf8) ?? "")
            reply(task, json: ["ok": true])
        case "/__reload":
            reply(task, json: ["ok": true])
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { WebController.current?.load() }
        case "/__booted":
            UserDefaults.standard.set(AppFiles.version(AppFiles.appDir), forKey: "lastGoodVersion")
            reply(task, json: ["ok": true])
        case "/__bootfail":
            let dir = AppFiles.appDir
            AppScheme.log("no arrancó: " + (String(data: body, encoding: .utf8) ?? ""))
            reply(task, json: ["ok": true])
            if dir != AppFiles.bundled {   // una versión bajada falló: se vuelve a la que trae la app
                AppFiles.bad = AppFiles.bad + [AppFiles.version(dir)]
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { WebController.current?.load() }
            }
        default:
            let rel = String(path.dropFirst())
            let file = AppFiles.appDir.appendingPathComponent(rel.isEmpty ? "index.html" : rel)
            guard !rel.split(separator: "/").contains(".."), let data = try? Data(contentsOf: file) else {
                return reply(task, status: 404, data: Data("not found".utf8), type: "text/plain")
            }
            reply(task, status: 200, data: data, type: Self.mime(file.pathExtension))
        }
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {
        lock.lock(); stopped.insert(ObjectIdentifier(task)); lock.unlock()
    }

    private func reply(_ task: WKURLSchemeTask, json: Any) {
        let d = (try? JSONSerialization.data(withJSONObject: json)) ?? Data("null".utf8)
        reply(task, status: 200, data: d, type: "application/json")
    }

    private func reply(_ task: WKURLSchemeTask, status: Int, data: Data, type: String = "application/json") {
        if !Thread.isMainThread {
            return DispatchQueue.main.async { self.reply(task, status: status, data: data, type: type) }
        }
        lock.lock()
        let gone = stopped.remove(ObjectIdentifier(task)) != nil
        lock.unlock()
        if gone { return }
        let headers = ["Content-Type": type, "Content-Length": String(data.count), "Cache-Control": "no-store"]
        let resp = HTTPURLResponse(url: task.request.url!, statusCode: status, httpVersion: "HTTP/1.1", headerFields: headers)!
        task.didReceive(resp)
        task.didReceive(data)
        task.didFinish()
    }

    static let logURL = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("app.log")

    static func log(_ text: String) {
        let line = Data((ISO8601DateFormatter().string(from: Date()) + " " + text + "\n").utf8)
        if let h = try? FileHandle(forWritingTo: logURL) {
            h.seekToEndOfFile(); h.write(line); try? h.close()
            if let size = try? FileManager.default.attributesOfItem(atPath: logURL.path)[.size] as? Int, size > 200_000,
               let all = try? Data(contentsOf: logURL) { try? all.suffix(100_000).write(to: logURL) }
        } else {
            try? line.write(to: logURL)
        }
    }

    static func mime(_ ext: String) -> String {
        switch ext.lowercased() {
        case "html": return "text/html; charset=utf-8"
        case "js": return "text/javascript; charset=utf-8"
        case "json": return "application/json"
        case "css": return "text/css"
        case "png": return "image/png"
        case "svg": return "image/svg+xml"
        case "txt": return "text/plain; charset=utf-8"
        default: return "application/octet-stream"
        }
    }
}

// MARK: - las páginas de Apex Timing (sin los límites del navegador para leer otra web)

enum Net {
    static let agent = "Mozilla/5.0 (iPhone) SRK-Live"

    static func fetchAll(_ reqs: [[String: Any]]) async -> [[String: Any]] {
        await withTaskGroup(of: (Int, [String: Any]).self) { group in
            for (i, r) in reqs.enumerated() { group.addTask { (i, await fetch(r)) } }
            var out = [[String: Any]](repeating: [:], count: reqs.count)
            for await (i, r) in group { out[i] = r }
            return out
        }
    }

    static func fetch(_ r: [String: Any]) async -> [String: Any] {
        guard let s = r["url"] as? String, let url = URL(string: s), ["http", "https"].contains(url.scheme ?? "") else {
            return ["error": "dirección no válida"]
        }
        var req = URLRequest(url: url)
        req.httpMethod = r["method"] as? String ?? "GET"
        req.timeoutInterval = (r["timeout"] as? Double) ?? 20
        req.setValue(agent, forHTTPHeaderField: "User-Agent")
        req.setValue(s, forHTTPHeaderField: "Referer")
        for (k, v) in (r["headers"] as? [String: String]) ?? [:] where k.lowercased() != "accept-encoding" {
            req.setValue(v, forHTTPHeaderField: k)
        }
        do {
            let (data, resp) = try await AppScheme.session.data(for: req)
            let h = resp as? HTTPURLResponse
            return ["status": h?.statusCode ?? 0, "url": resp.url?.absoluteString ?? s, "body": data.base64EncodedString()]
        } catch {
            return ["error": error.localizedDescription]
        }
    }
}

// MARK: - avisos (kart lento, te cazan, bandera…)

enum Notify {
    /// Se pregunta una sola vez, al abrir la app (no en mitad de una carrera).
    static func ask() {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in }
    }

    static func send(title: String, text: String) {
        UNUserNotificationCenter.current().getNotificationSettings { st in
            guard st.authorizationStatus == .authorized || st.authorizationStatus == .provisional else { return }
            let c = UNMutableNotificationContent()
            c.title = title
            c.body = text
            c.sound = .default
            UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: UUID().uuidString, content: c, trigger: nil))
        }
    }
}
