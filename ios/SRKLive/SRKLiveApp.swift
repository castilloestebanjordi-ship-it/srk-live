// SRK Live para iPhone — © 2026 Jordi Castillo Esteban (Soul Racing Kart).
//
// El muro de boxes en el bolsillo: karts rápidos y lentos, a quién cazas y dónde acabas.
// Las pantallas y todo el cálculo son los ficheros web de ../phone (index.html, core.js, app.js), los mismos
// que usa el programa de Mac y Windows. Este fichero es el marco: la ventana, la pantalla encendida,
// los avisos y la vibración.

import SwiftUI
import UserNotifications
import WebKit

@main
struct SRKLiveApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            WebScreen().ignoresSafeArea()
        }
        .onChange(of: phase) { _, newPhase in
            if newPhase == .active { WebController.current?.resumed() }
        }
    }
}

final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }
    // En carrera los avisos se ven aunque la app esté abierta.
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .sound, .list])
    }
}

// MARK: - la ventana

struct WebScreen: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> WebController { WebController() }
    func updateUIViewController(_ vc: WebController, context: Context) {}
}

final class WebController: UIViewController, WKUIDelegate, WKNavigationDelegate {
    static weak var current: WebController?
    static let night = UIColor(red: 0.051, green: 0.059, blue: 0.071, alpha: 1)   // #0d0f12
    private(set) var web: WKWebView!
    private let handler = AppScheme()

    override func viewDidLoad() {
        super.viewDidLoad()
        WebController.current = self
        view.backgroundColor = WebController.night
        overrideUserInterfaceStyle = .dark
        load()
    }

    func run(_ js: String) { web?.evaluateJavaScript(js, completionHandler: nil) }

    /// Volver a la app: datos frescos y, si hacía falta, conexión nueva.
    func resumed() { run("window.SRK_resumed && SRK_resumed()") }

    /// (Re)crea la vista web sobre la versión más nueva que funcione de los ficheros de la app.
    func load() {
        web?.removeFromSuperview()
        let cfg = WKWebViewConfiguration()
        cfg.setURLSchemeHandler(handler, forURLScheme: AppScheme.scheme)
        cfg.websiteDataStore = .default()
        cfg.allowsInlineMediaPlayback = true
        cfg.userContentController.add(HapticHandler(), name: "haptic")
        cfg.userContentController.addUserScript(WKUserScript(source: "window.SRK_IOS=1", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        #if DEBUG   // para probar: Documents/test.js se ejecuta en la página y los errores van a Documents/app.log
        let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        if let t = try? String(contentsOf: docs.appendingPathComponent("test.js"), encoding: .utf8) {
            cfg.userContentController.addUserScript(WKUserScript(source: t, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        }
        cfg.userContentController.addUserScript(WKUserScript(source: "addEventListener('error',e=>fetch('/__log',{method:'POST',body:'JS '+e.message+' '+e.lineno}))", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        #endif
        let w = WKWebView(frame: view.bounds, configuration: cfg)
        w.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        w.scrollView.contentInsetAdjustmentBehavior = .never
        w.scrollView.bounces = false
        w.uiDelegate = self
        w.navigationDelegate = self
        w.allowsBackForwardNavigationGestures = false
        w.isOpaque = false
        w.backgroundColor = view.backgroundColor
        w.scrollView.backgroundColor = view.backgroundColor
        #if DEBUG
        if #available(iOS 16.4, *) { w.isInspectable = true }
        #endif
        view.addSubview(w)
        web = w
        w.load(URLRequest(url: URL(string: "\(AppScheme.scheme)://app/index.html")!))
    }

    // los enlaces a webs se abren en Safari
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        if url.scheme == AppScheme.scheme { return decisionHandler(.allow) }
        if ["http", "https", "mailto", "tel"].contains(url.scheme ?? "") { UIApplication.shared.open(url) }
        decisionHandler(.cancel)
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url, url.scheme != AppScheme.scheme { UIApplication.shared.open(url) }
        return nil
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { load() }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        present(a, animated: true)
    }
}

// MARK: - qué versión de los ficheros de la app se ejecuta

enum AppFiles {
    static let bundled = Bundle.main.resourceURL!.appendingPathComponent("Web/app")
    static let data: URL = {
        let d = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("data")
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        return d
    }()

    static func version(_ dir: URL) -> String {
        ((try? String(contentsOf: dir.appendingPathComponent("VERSION"), encoding: .utf8)) ?? "0")
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }
    static var bundledVersion: String { version(bundled) }

    static func vt(_ v: String) -> [Int] { v.split(whereSeparator: { !$0.isNumber }).prefix(4).compactMap { Int($0) } }
    static func newer(_ a: String, than b: String) -> Bool {
        let x = vt(a), y = vt(b)
        for i in 0..<max(x.count, y.count) {
            let p = i < x.count ? x[i] : 0, q = i < y.count ? y[i] : 0
            if p != q { return p > q }
        }
        return false
    }

    /// Las versiones que no arrancaron en este iPhone se saltan (se usa la que trae la app).
    static var bad: [String] {
        get { UserDefaults.standard.stringArray(forKey: "badVersions") ?? [] }
        set { UserDefaults.standard.set(newValue, forKey: "badVersions") }
    }

    /// Los ficheros bajados por la actualización (data/updates/<versión>/app) si son más nuevos y funcionan.
    static var appDir: URL {
        let root = data.appendingPathComponent("updates")
        if let v = try? String(contentsOf: root.appendingPathComponent("current.txt"), encoding: .utf8)
            .trimmingCharacters(in: .whitespacesAndNewlines),
           !v.isEmpty, newer(v, than: bundledVersion), !bad.contains(v) {
            let d = root.appendingPathComponent(v).appendingPathComponent("app")
            if FileManager.default.fileExists(atPath: d.appendingPathComponent("index.html").path),
               FileManager.default.fileExists(atPath: d.appendingPathComponent("core.js").path) {
                return d
            }
        }
        return bundled
    }
}

final class HapticHandler: NSObject, WKScriptMessageHandler {
    private let select = UISelectionFeedbackGenerator()
    private let note = UINotificationFeedbackGenerator()
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        switch m.body as? String ?? "light" {
        case "selection": select.selectionChanged()
        case "medium": UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        case "success": note.notificationOccurred(.success)
        case "warning": note.notificationOccurred(.warning)
        default: UIImpactFeedbackGenerator(style: .light).impactOccurred()
        }
    }
}
