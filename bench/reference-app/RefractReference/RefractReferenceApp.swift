// Renders one bench scene with Apple's real liquid glass (`.glassEffect`) so the
// iOS Simulator can screenshot it as the reference for the web bench.
// The scene id comes from the launch arguments: --scene <id>.
// scenes.json and the backgrounds are copied into the app's Documents/bench by capture.sh.

import SwiftUI
import UIKit

@main
struct RefractReferenceApp: App {
    var body: some SwiftUI.Scene {
        WindowGroup { CaptureView() }
    }
}

// MARK: - Scene file (mirrors bench/src/scene.ts)

struct SceneFile: Decodable {
    let device: DeviceSpec
    let scenes: [BenchScene]
}

struct DeviceSpec: Decodable {
    let width: Double
    let height: Double
    let scale: Double
}

struct BenchScene: Decodable {
    let id: String
    let background: String
    let appearance: String
    let glass: GlassSpec
}

struct GlassSpec: Decodable {
    let x: Double
    let y: Double
    let width: Double
    let height: Double
    let radius: RadiusSpec
    let variant: String
    let tint: String?
}

enum RadiusSpec: Decodable {
    case value(Double)
    case capsule

    init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if let v = try? c.decode(Double.self) { self = .value(v) } else { self = .capsule }
    }
}

struct Loaded {
    let device: DeviceSpec
    let scene: BenchScene
    let image: UIImage
}

enum LoadError: LocalizedError {
    case message(String)
    var errorDescription: String? { if case .message(let m) = self { return m }; return nil }
}

func loadScene() -> Result<Loaded, Error> {
    Result {
        let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        let bench = docs.appendingPathComponent("bench")
        let data = try Data(contentsOf: bench.appendingPathComponent("scenes.json"))
        let file = try JSONDecoder().decode(SceneFile.self, from: data)
        let args = ProcessInfo.processInfo.arguments
        guard let i = args.firstIndex(of: "--scene"), i + 1 < args.count else {
            throw LoadError.message("Missing --scene <id> launch argument")
        }
        guard let scene = file.scenes.first(where: { $0.id == args[i + 1] }) else {
            throw LoadError.message("Unknown scene \(args[i + 1])")
        }
        let path = bench.appendingPathComponent("backgrounds").appendingPathComponent(scene.background).path
        guard let image = UIImage(contentsOfFile: path) else {
            throw LoadError.message("Cannot load \(path)")
        }
        return Loaded(device: file.device, scene: scene, image: image)
    }
}

// MARK: - View

struct CaptureView: View {
    private let loaded = loadScene()

    var body: some View {
        Group {
            switch loaded {
            case .success(let l):
                ZStack(alignment: .topLeading) {
                    Image(uiImage: l.image)
                        .resizable()
                        .interpolation(.none)
                        .frame(width: l.device.width, height: l.device.height)
                    GlassShape(spec: l.scene.glass)
                        .offset(x: l.scene.glass.x, y: l.scene.glass.y)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                .ignoresSafeArea()
                .preferredColorScheme(l.scene.appearance == "dark" ? .dark : .light)
            case .failure(let error):
                Text(error.localizedDescription).padding()
            }
        }
        .statusBarHidden(true)
        .persistentSystemOverlays(.hidden)
    }
}

struct GlassShape: View {
    let spec: GlassSpec

    private var material: Glass {
        var g: Glass = spec.variant == "clear" ? .clear : .regular
        if let hex = spec.tint, let c = Color(hex: hex) { g = g.tint(c) }
        return g
    }

    var body: some View {
        let base = Color.clear.frame(width: spec.width, height: spec.height)
        switch spec.radius {
        case .capsule:
            base.glassEffect(material, in: Capsule())
        case .value(let r):
            base.glassEffect(material, in: RoundedRectangle(cornerRadius: r, style: .continuous))
        }
    }
}

extension Color {
    init?(hex: String) {
        var s = hex.trimmingCharacters(in: .whitespaces)
        if s.hasPrefix("#") { s.removeFirst() }
        guard s.count == 6, let v = UInt32(s, radix: 16) else { return nil }
        self.init(
            .sRGB,
            red: Double((v >> 16) & 0xFF) / 255,
            green: Double((v >> 8) & 0xFF) / 255,
            blue: Double(v & 0xFF) / 255
        )
    }
}
