import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AgentChat } from './AgentChat';
import { ModalProvider } from '../../contexts/ModalContext';
import { ToastProvider } from '../../contexts/ToastContext';
import { __resetAgentsStore, openConversation } from '../../lib/agentsStore';
import { handRevisionTo } from '../../lib/agentRooms';
import type { Agent, AgentMessage, ResultRef } from '../../lib/agents';
import type { AgentActions } from './AgentActions';

const tauri = vi.hoisted(() => ({
  sent: [] as Record<string, unknown>[],
}));

const conversations = (current: string) => ({
  agentId: 'a1',
  current,
  items: ['one', 'two'].map((id, i) => ({
    id,
    title: `Chat ${id}`,
    createdAt: i,
    updatedAt: i,
    messages: 1,
  })),
});

vi.mock('@tauri-apps/api/core', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  invoke: (command: string, args?: Record<string, unknown>) => {
    if (/conversation/.test(command)) {
      return Promise.resolve(conversations((args?.conversationId as string | undefined) ?? 'one'));
    }
    if (command === 'agents_messages') {
      const of = args?.conversation as 'one' | 'two' | undefined;
      return Promise.resolve(of ? [said(of)] : [said('one'), said('two')]);
    }
    if (command.startsWith('plugin:event|')) return Promise.resolve(0);
    if (command === 'agents_send') {
      tauri.sent.push(args ?? {});
      return new Promise(() => {});
    }
    return Promise.resolve(null);
  },
}));

const agent = {
  id: 'a1',
  name: 'Finn',
  role: '',
  color: 'blue',
  isMain: false,
  engine: 'claude',
  createdAt: 0,
  status: { state: 'idle', activity: null, since: null },
  unread: 0,
  pendingApprovals: 0,
} as unknown as Agent;

const ANSWERS = { one: 'The first chat’s answer', two: 'The second chat’s answer' };

const said = (conversation: 'one' | 'two') =>
  ({
    id: `m-${conversation}`,
    agentId: 'a1',
    ts: 1_000,
    kind: 'agent',
    text: ANSWERS[conversation],
    conversation,
  }) as AgentMessage;

const nothing = () => {};

async function openChat() {
  await act(() => openConversation('a1', 'one'));
  await act(async () => {
    render(
      <ModalProvider>
        <ToastProvider>
          <AgentChat
            agent={agent}
            onOpenAgent={nothing}
            onSetUpEngine={nothing}
            onSignIn={nothing}
            onImport={nothing}
            {...({} as AgentActions)}
          />
        </ToastProvider>
      </ModalProvider>
    );
    await Promise.resolve();
  });
  await screen.findByText('The first chat’s answer');
}

const show = async (conversation: 'one' | 'two') => {
  await act(() => openConversation('a1', conversation));
  await screen.findAllByText(ANSWERS[conversation]);
};

const box = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Message Finn' });
const write = (text: string) => fireEvent.change(box(), { target: { value: text } });
const send = async () => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await Promise.resolve();
  });
};
/** R on a focused message answers it. */
const reply = () => {
  fireEvent.keyDown(screen.getByText(ANSWERS.one).closest('[tabindex]')!, { key: 'r' });
  expect(replyLine()).toBeTruthy();
};
const replyLine = () => screen.queryByRole('group', { name: /^Repl/ });

beforeEach(() => {
  __resetAgentsStore();
  tauri.sent = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = nothing;
      unobserve = nothing;
      disconnect = nothing;
    }
  );
});

describe('what you were doing stays in its conversation', () => {
  it('a message still on its way shows only where it was sent', async () => {
    await openChat();
    write('Hello from the first');
    await send();
    expect(screen.getByText('Hello from the first')).toBeTruthy();
    await show('two');
    expect(screen.queryByText('Hello from the first')).toBeNull();
    await show('one');
    expect(screen.getByText('Hello from the first')).toBeTruthy();
  });

  it('a reply goes with the message sent from its own conversation', async () => {
    await openChat();
    reply();
    write('Yes, that one');
    await send();
    expect(tauri.sent[0]).toMatchObject({ conversation: 'one', replyTo: 'm-one' });
    expect(replyLine()).toBeNull();
  });

  it('a reply started in one conversation is not attached in another', async () => {
    await openChat();
    reply();
    await show('two');
    expect(replyLine()).toBeNull();
    write('Something else');
    await send();
    expect(tauri.sent[0]).toMatchObject({ conversation: 'two' });
    expect(tauri.sent[0].replyTo).toBeUndefined();
  });

  it('a reply is still there when you come back to its conversation', async () => {
    await openChat();
    reply();
    await show('two');
    await show('one');
    expect(replyLine()).toBeTruthy();
  });

  it('"Ask for changes" is not sent from another conversation', async () => {
    handRevisionTo('a1', { id: 'res1', version: 1, title: 'Pricing page' } as ResultRef);
    await openChat();
    await show('two');
    write('Something else');
    await send();
    expect(tauri.sent[0]).toMatchObject({ conversation: 'two' });
    expect(tauri.sent[0].revises).toBeUndefined();
  });
});
