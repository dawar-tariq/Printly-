"use client";
import { refinePortraitAlpha } from "./photo-mask-refine";
type Segmenter = {
  setOptions: (options: { modelSelection: number }) => void;
  onResults: (fn: (r: { segmentationMask: CanvasImageSource }) => void) => void;
  send: (input: { image: HTMLCanvasElement }) => Promise<void>;
  close: () => Promise<void>;
};
declare global {
  interface Window {
    SelfieSegmentation?: new (options: {
      locateFile: (name: string) => string;
    }) => Segmenter;
  }
}
let loading: Promise<void> | undefined;
function loadModel() {
  if (window.SelfieSegmentation) return Promise.resolve();
  if (!loading)
    loading = new Promise<void>((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "/vendor/selfie-segmentation/selfie_segmentation.js";
      s.onload = () =>
        window.SelfieSegmentation
          ? resolve()
          : reject(Error("Background tool did not load"));
      s.onerror = () => {
        s.remove();
        loading = undefined;
        reject(
          Error("Background tool could not load. Try manual erase instead."),
        );
      };
      document.head.appendChild(s);
    });
  return loading;
}
/** Original pixels never leave this browser. Model assets are served by Printly. */
export async function portraitMask(
  image: HTMLCanvasElement,
): Promise<HTMLCanvasElement> {
  await loadModel();
  const model = new window.SelfieSegmentation!({
    locateFile: (name) => `/vendor/selfie-segmentation/${name}`,
  });
  try {
    model.setOptions({ modelSelection: 0 });
    return await new Promise<HTMLCanvasElement>((resolve, reject) => {
      const timer = window.setTimeout(
        () =>
          reject(
            Error(
              "Background removal timed out. Try manual erase or a smaller photo.",
            ),
          ),
        30000,
      );
      model.onResults((r) => {
        try {
          const c = document.createElement("canvas");
          c.width = image.width;
          c.height = image.height;
          c.getContext("2d")!.drawImage(
            r.segmentationMask,
            0,
            0,
            c.width,
            c.height,
          );
          const ctx = c.getContext("2d")!;
          const raw = ctx.getImageData(0, 0, c.width, c.height);
          const original = image
            .getContext("2d")!
            .getImageData(0, 0, image.width, image.height);
          raw.data.set(
            refinePortraitAlpha(original.data, raw.data, c.width, c.height),
          );
          ctx.putImageData(raw, 0, 0);
          window.clearTimeout(timer);
          resolve(c);
        } catch (e) {
          window.clearTimeout(timer);
          reject(e);
        }
      });
      void model.send({ image }).catch((e) => {
        window.clearTimeout(timer);
        reject(e);
      });
    });
  } finally {
    await model.close().catch(() => {});
  }
}
