interface BuildTimeElement {
  getAttribute(name: string): string | null;
  textContent: string | null;
}
export interface BuildStampDocument {
  getElementById(id: string): BuildTimeElement | null;
}
export interface BuildTimeOptions {
  locale?: string;
  timeZone?: string;
}
declare const document: BuildStampDocument | undefined;

// Display-only localization, separate from Babylon/Havok initialization.
export function localBuildTime(
  iso: string | null | undefined,
  { locale = "de-DE", timeZone }: BuildTimeOptions = {},
) {
  if (typeof iso !== "string") return null;
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== iso) {
    return null;
  }
  return new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    timeZoneName: "short",
    ...(timeZone ? { timeZone } : {}),
  }).format(date);
}
export function localizeBuildStamp(doc: BuildStampDocument | null | undefined) {
  const time = doc?.getElementById("buildTime");
  if (!time) return false;
  const label = localBuildTime(time.getAttribute("datetime"));
  if (!label) return false;
  time.textContent = label;
  return true;
}
if (typeof document !== "undefined") localizeBuildStamp(document);
