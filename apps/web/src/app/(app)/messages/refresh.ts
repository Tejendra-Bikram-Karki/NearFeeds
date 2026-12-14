/** Asks the conversation list to reload (after sending, reading or blocking). */
export const refreshConversations = () => window.dispatchEvent(new Event('nf:conversations'));
