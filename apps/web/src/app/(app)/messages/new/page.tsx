import { NewConversation } from './new-conversation';

export default async function NewMessagePage({
  searchParams,
}: {
  searchParams: Promise<{ to?: string }>;
}) {
  const { to } = await searchParams;
  return <NewConversation to={to ?? ''} />;
}
