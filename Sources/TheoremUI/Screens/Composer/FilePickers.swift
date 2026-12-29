import PhotosUI
import SwiftUI
import Theorem

/// The system's pickers of files, each open while `opens` names it.
struct FilePickers: ViewModifier {
  @Binding var opens: FileSource?
  let kinds: FileKinds
  var most: Int?
  let onFiles: (PickedFiles) -> Void
  @State private var picked: [PhotosPickerItem] = []

  func body(content: Content) -> some View {
    content
      .photosPicker(
        isPresented: isOpen(.library), selection: $picked, maxSelectionCount: most,
        matching: photos, preferredItemEncoding: .compatible
      )
      .onChange(of: picked) { _, items in
        guard !items.isEmpty else { return }
        picked = []
        Task {
          var picked = PickedFiles()
          for item in items {
            picked.add(
              try? await item.loadTransferable(type: LibraryFile.self)?.file,
              name: item.supportedContentTypes.first.kindName)
          }
          give(picked)
        }
      }
      // An importer beside another picker on one view shows only the last, so it has its own.
      .background {
        Color.clear.fileImporter(
          isPresented: isOpen(.files), allowedContentTypes: kinds.types,
          allowsMultipleSelection: most != 1
        ) { result in
          guard let urls = try? result.get(), !urls.isEmpty else { return }
          Task { give(await ComposerFiles.read(urls)) }
        }
      }
      .modifier(CameraCover(isPresented: isOpen(.camera)) { give(PickedFiles(files: [$0])) })
  }

  private var photos: PHPickerFilter {
    switch (kinds.hasImages, kinds.hasVideos) {
    case (true, false): .images
    case (false, true): .videos
    default: .any(of: [.images, .videos])
    }
  }

  private func give(_ picked: PickedFiles) {
    let kinds = kinds
    Task { onFiles(await Task.detached { picked.readable(kinds) }.value) }
  }

  private func isOpen(_ source: FileSource) -> Binding<Bool> {
    Binding(
      get: { opens == source },
      set: { isOpen in
        if isOpen { opens = source } else if opens == source { opens = nil }
      })
  }
}

private struct CameraCover: ViewModifier {
  @Binding var isPresented: Bool
  let onPhoto: (ClientFile) -> Void

  init(isPresented: Binding<Bool>, onPhoto: @escaping (ClientFile) -> Void) {
    _isPresented = isPresented
    self.onPhoto = onPhoto
  }

  func body(content: Content) -> some View {
    #if os(iOS)
      content.fullScreenCover(isPresented: $isPresented) {
        CameraSheet { photo in
          isPresented = false
          if let photo { onPhoto(photo) }
        }
        .ignoresSafeArea()
      }
    #else
      content
    #endif
  }
}

#if os(iOS)
  /// The system's camera, for one photo.
  struct CameraSheet: UIViewControllerRepresentable {
    let onEnd: (ClientFile?) -> Void

    /// The system ends an app that opens the camera with no reason in its `Info.plist`.
    static var isAvailable: Bool {
      UIImagePickerController.isSourceTypeAvailable(.camera)
        && Bundle.main.object(forInfoDictionaryKey: "NSCameraUsageDescription") != nil
    }

    func makeCoordinator() -> Coordinator { Coordinator(onEnd: onEnd) }

    func makeUIViewController(context: Context) -> UIImagePickerController {
      let camera = UIImagePickerController()
      camera.sourceType = .camera
      camera.delegate = context.coordinator
      return camera
    }

    func updateUIViewController(_ camera: UIImagePickerController, context: Context) {
      context.coordinator.onEnd = onEnd
    }

    final class Coordinator: NSObject, UIImagePickerControllerDelegate,
      UINavigationControllerDelegate
    {
      var onEnd: (ClientFile?) -> Void
      init(onEnd: @escaping (ClientFile?) -> Void) { self.onEnd = onEnd }

      func imagePickerController(
        _ picker: UIImagePickerController,
        didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]
      ) {
        let data = (info[.originalImage] as? UIImage)?.jpegData(compressionQuality: 0.9)
        onEnd(data.map { ClientFile(data: $0, name: "photo.jpg", type: "image/jpeg") })
      }

      func imagePickerControllerDidCancel(_ picker: UIImagePickerController) { onEnd(nil) }
    }
  }
#else
  enum CameraSheet { static var isAvailable: Bool { false } }
#endif
