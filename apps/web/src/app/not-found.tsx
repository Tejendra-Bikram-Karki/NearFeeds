import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-start justify-center gap-4 px-6">
      <p className="text-sm font-medium text-primary">404</p>
      <h1 className="text-3xl font-semibold tracking-tight">This page does not exist</h1>
      <p className="text-muted-foreground">The link may be old, or the page may have moved.</p>
      <Link href="/" className="font-medium text-primary underline-offset-4 hover:underline">
        Go to the home page
      </Link>
    </main>
  );
}
