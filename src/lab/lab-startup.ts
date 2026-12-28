/// <reference lib="dom" />
export type LabStartupPhase = "library" | "engine" | "scene";
export type LabStartupResult = { ok: true } | {
  ok: false;
  phase: LabStartupPhase;
};
export interface LabEngine {
  dispose(): void;
}
export interface LabEngineLibrary<E extends LabEngine> {
  Engine: new (
    canvas: HTMLCanvasElement | null,
    antialias: boolean,
    options: { preserveDrawingBuffer: boolean; stencil: boolean },
  ) => E;
}
export interface LabStartupOptions<E extends LabEngine> {
  BABYLON: LabEngineLibrary<E> | null | undefined;
  doc: Pick<Document, "getElementById" | "querySelectorAll">;
  initialize: (engine: E) => void | Promise<void>;
  logger?: { error(error: unknown): void };
}
// One error boundary for both labs, including the synchronous Babylon engine
// constructor. Do not initialize a second context or use a different backend.
export function describeLabStartupError(
  error: unknown,
  phase: LabStartupPhase,
) {
  const detail = String(
    (error as { message?: unknown } | null | undefined)?.message ?? error ??
      "Unbekannter Fehler",
  ).slice(0, 240);
  if (phase === "library") {
    return {
      status: "3D-Bibliothek fehlt",
      message:
        "Babylon.js konnte nicht geladen werden. Lade die Seite erneut; prüfe bei lokalem Start den Deno-Server.",
    };
  }
  if (/webgl/i.test(detail)) {
    return {
      status: "WebGL nicht verfügbar",
      message:
        "Die 3D-Darstellung benötigt WebGL. In diesem Browser konnte WebGL nicht gestartet werden. Aktiviere die Hardwarebeschleunigung oder öffne das Lab in einem WebGL-fähigen Browser.",
    };
  }
  if (phase === "engine") {
    return {
      status: "3D-Start fehlgeschlagen",
      message: "Die 3D-Grafik konnte nicht initialisiert werden: " + detail +
        ". Lade die Seite erneut.",
    };
  }
  return {
    status: "Ladefehler",
    message: "Szene konnte nicht geladen werden: " + detail +
      ". Lade die Seite erneut; prüfe bei lokalem Start den Deno-Server.",
  };
}

export function showLabStartupError(
  doc: LabStartupOptions<LabEngine>["doc"],
  error: unknown,
  phase: LabStartupPhase,
) {
  const failure = describeLabStartupError(error, phase);
  const status = doc.getElementById("status"),
    loading = doc.getElementById("loading"),
    canvas = doc.getElementById("canvas");
  if (status) status.textContent = failure.status;
  if (loading) {
    loading.hidden = false;
    loading.dataset.state = "error";
    loading.setAttribute("role", "alert");
    loading.textContent = failure.message;
  }
  // Disable even the Solo editor's initially enabled controls and any partial
  // initialization handlers. Navigation links and the build stamp remain usable.
  for (
    const control of doc.querySelectorAll<
      | HTMLButtonElement
      | HTMLSelectElement
      | HTMLInputElement
      | HTMLTextAreaElement
    >("main button, main select, main input, main textarea, header button")
  ) {
    control.disabled = true;
  }
  if (canvas) canvas.tabIndex = -1;
  return failure;
}

export async function startLab<E extends LabEngine>(
  { BABYLON, doc, initialize, logger = console }: LabStartupOptions<E>,
): Promise<LabStartupResult> {
  let engine: E | null = null;
  let phase: LabStartupPhase = "library";
  try {
    if (typeof BABYLON?.Engine !== "function") {
      throw Error("Babylon Engine unavailable");
    }
    phase = "engine";
    engine = new BABYLON.Engine(
      doc.getElementById("canvas") as HTMLCanvasElement | null,
      true,
      { preserveDrawingBuffer: true, stencil: true },
    );
    phase = "scene";
    await initialize(engine);
    return { ok: true };
  } catch (error) {
    logger.error(error);
    // If initialization failed after an engine was allocated, stop/dispose a
    // partial render loop rather than let controls access invalid state.
    if (engine) {
      try {
        engine.dispose();
      } catch (disposalError) {
        logger.error(disposalError);
      }
    }
    showLabStartupError(doc, error, phase);
    return { ok: false, phase };
  }
}
