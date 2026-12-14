export default function MessagesHome() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
      <p className="text-4xl" aria-hidden>
        💬
      </p>
      <p className="mt-3 font-semibold">Your messages</p>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">
        Choose a conversation, or message someone from their post in the feed. Your phone number and
        email stay private.
      </p>
    </div>
  );
}
