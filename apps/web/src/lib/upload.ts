import { api, isOffline, OFFLINE_MESSAGE } from './api-client';

export interface UploadedDocument {
  id: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
}

/** Uploads a file through the API's signed-URL flow. */
export async function uploadDocument(
  file: File,
  kind:
    | 'resume'
    | 'verification'
    | 'avatar'
    | 'cover'
    | 'post_image'
    | 'listing_image'
    | 'event_poster'
    | 'reel_video'
    | 'payment_proof',
  organizationId?: string,
): Promise<UploadedDocument> {
  const created = await api<{
    data: {
      document: UploadedDocument;
      upload: { url: string; method: 'PUT'; headers: Record<string, string> };
    };
  }>('/documents/upload-url', {
    body: {
      kind,
      fileName: file.name,
      contentType: file.type || 'application/octet-stream',
      sizeBytes: file.size,
      ...(organizationId ? { organizationId } : {}),
    },
  });
  const put = await fetch(created.data.upload.url, {
    method: 'PUT',
    headers: created.data.upload.headers,
    body: file,
  }).catch(() => {
    throw new Error(
      isOffline()
        ? OFFLINE_MESSAGE
        : 'The upload could not reach storage. Check your connection and try again.',
    );
  });
  if (!put.ok) throw new Error('The upload failed. Please try again.');
  const done = await api<{ data: UploadedDocument }>(
    `/documents/${created.data.document.id}/complete`,
    { method: 'POST' },
  );
  return done.data;
}

export async function openDocument(id: string): Promise<void> {
  const res = await api<{ data: { url: string } }>(`/documents/${id}/download-url`);
  window.open(res.data.url, '_blank', 'noopener');
}
