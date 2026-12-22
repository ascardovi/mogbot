# A reply or "Ask for changes" goes out from another conversation

- **Seen:** starting a reply or "Ask for changes" in one conversation of an agent, switching to another, then sending.
- **Cause:** `AgentChat.tsx` kept the reply, quotes, revision and edit state per agent, not per conversation.
- **Fix:** `src/components/agents/useConversationState.ts`, fork branch `lab/chat-state`. PR not opened yet.
- **Test:** `src/components/agents/AgentChat.conversations.test.tsx`, `useConversationState.test.tsx`.
- **Released in:** not yet.
