import { Suspense } from 'react';
import { PlacesImport } from './places-import';

export default function AdminImportPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading...</p>}>
      <PlacesImport />
    </Suspense>
  );
}
