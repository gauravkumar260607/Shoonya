/**
 * Safe client-side download helpers designed for iframe and standalone browser contexts.
 * Appends the anchor to the DOM before clicking and defers revoking the Object URL so
 * asynchronous browser download pipelines are never aborted mid-flight.
 */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1500);
}

export function downloadText(
  content: string,
  filename: string,
  mimeType = 'text/plain;charset=utf-8'
): void {
  const blob = new Blob([content], { type: mimeType });
  downloadBlob(blob, filename);
}

export function buildFileDownloadUrl(downloadUrl: string, originalName?: string): string {
  if (!downloadUrl) return '';
  if (downloadUrl.startsWith('blob:') || downloadUrl.startsWith('data:')) {
    return downloadUrl;
  }
  const sep = downloadUrl.includes('?') ? '&' : '?';
  const nameParam = originalName ? `&name=${encodeURIComponent(originalName)}` : '';
  return `${downloadUrl}${sep}download=1${nameParam}`;
}
