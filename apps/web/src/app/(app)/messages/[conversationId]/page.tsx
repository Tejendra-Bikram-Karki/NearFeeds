import { Thread } from '../thread';

export default async function ConversationPage({
  params,
}: {
  params: Promise<{ conversationId: string }>;
}) {
  const { conversationId } = await params;
  return <Thread key={conversationId} conversationId={conversationId} />;
}
