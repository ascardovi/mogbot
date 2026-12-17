import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';
import { resetTurnStepsForTests } from '../../lib/turnSteps';
import { AgentBubble, WorkingIndicator } from './AgentChatItems';
import { TurnChatterContext } from './AgentWork';
import { __resetAgentsStore, refreshAgents } from '../../lib/agentsStore';
import { act } from '@testing-library/react';
import type { Agent, AgentMessage, TurnWork } from '../../lib/agents';

vi.mock('@tauri-apps/api/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tauri-apps/api/core')>()),
  convertFileSrc: (p: string) => `asset://${p}`,
}));

const agent = { id: 'acme', name: 'Acme', home: '/h/acme', status: { state: 'idle' } } as Agent;

const work: TurnWork = {
  startedAt: 1_000_000,
  endedAt: 1_000_000 + 6 * 60_000,
  stepCount: 3,
  fileCount: 1,
  files: ['Hero.tsx'],
  steps: [
    { at: 1_000_000 + 2_000, kind: 'read', label: 'Read Hero.tsx' },
    { at: 1_000_000 + 40_000, kind: 'edit', label: 'Edited Hero.tsx' },
    { at: 1_000_000 + 75_000, kind: 'command', label: 'Ran npm test' },
  ],
};

const reply = (w?: TurnWork): AgentMessage => ({
  id: 'r1',
  agentId: 'acme',
  ts: 1_000_000 + 6 * 60_000,
  kind: 'agent',
  text: 'Done: the hero is fixed.',
  work: w,
});

describe('the timeline under a reply', () => {
  it('is one folded line of what was observed', () => {
    render(<AgentBubble message={reply(work)} agent={agent} />);
    const toggle = screen.getByRole('button', { name: 'Worked 6 min · 3 steps · edited 1 file' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Read Hero.tsx')).toBeNull();
  });

  it('opens into the steps in order, timed from the start, then folds again', () => {
    render(<AgentBubble message={reply(work)} agent={agent} />);
    const toggle = screen.getByRole('button', { name: /^Worked/ });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const steps = screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(steps).toEqual(['Read Hero.tsx0:02', 'Edited Hero.tsx0:40', 'Ran npm test1:15']);
    expect(screen.getByText('Hero.tsx', { exact: false, selector: 'p' })).toBeInTheDocument();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('says how many earlier steps were not kept', () => {
    render(<AgentBubble message={reply({ ...work, stepCount: 10 })} agent={agent} />);
    fireEvent.click(screen.getByRole('button', { name: /^Worked/ }));
    expect(screen.getByText('7 earlier steps')).toBeInTheDocument();
  });

  it('says what was declined and what failed, and marks them quieter', () => {
    const honest: TurnWork = {
      ...work,
      steps: [
        {
          at: 1_000_000 + 2_000,
          kind: 'command',
          label: 'Asked to run rm — you declined',
          outcome: 'declined',
        },
        { at: 1_000_000 + 3_000, kind: 'edit', label: 'Tried to edit Hero.tsx', outcome: 'failed' },
        { at: 1_000_000 + 4_000, kind: 'approval', label: 'You allowed: Run a command' },
      ],
    };
    render(<AgentBubble message={reply(honest)} agent={agent} />);
    fireEvent.click(screen.getByRole('button', { name: /^Worked/ }));
    const [declined, failed, allowed] = screen.getAllByRole('listitem');
    expect(declined).toHaveAttribute('data-outcome', 'declined');
    expect(failed).toHaveAttribute('data-outcome', 'failed');
    expect(allowed).not.toHaveAttribute('data-outcome');
  });

  it('is absent when the turn did nothing but reply', () => {
    render(<AgentBubble message={reply()} agent={agent} />);
    expect(screen.queryByRole('button', { name: /steps?/ })).toBeNull();
  });
});

describe('the working line, live', () => {
  const live: TurnWork = {
    ...work,
    endedAt: undefined,
    files: [],
    doing: 'Running npm test',
    // Moving just now: not quiet.
    lastSignAt: Date.now(),
  };

  it('is one line that says its steps so far and is itself the toggle', () => {
    render(<WorkingIndicator activity="Running npm test" work={live} agent={agent} />);
    expect(screen.getByText('Running npm test')).toBeInTheDocument();
    const toggle = screen.getByRole('button', { name: /^Running npm test · 3 steps · / });
    // The count is on the line itself, beside the time.
    expect(screen.getByText(/· 3 steps ·/)).toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    // One control: no separate "3 steps" toggle beside it.
    expect(screen.queryByRole('button', { name: /^3 steps/ })).toBeNull();
  });

  it('shimmers with a brighter copy drawn by CSS, so the words are in the page once', () => {
    const { container } = render(
      <WorkingIndicator activity="Running npm test" work={live} agent={agent} />
    );
    const line = container.querySelector('.agent-working__activity');
    expect(line).toHaveAttribute('data-live');
    // The copy is the band's ::after (content: attr(data-text)), hidden from
    // assistive tech, never a second text node.
    const band = line?.querySelector('.agent-working__glint-band');
    expect(band).toHaveAttribute('data-text', 'Running npm test');
    expect(line?.querySelector('.agent-working__glint')).toHaveAttribute('aria-hidden', 'true');
    expect(line?.textContent).toBe('Running npm test');
  });

  it('opens under the line, and the step it is saying is not listed twice', () => {
    render(<WorkingIndicator activity="Running npm test" work={live} agent={agent} />);
    fireEvent.click(screen.getByRole('button', { name: /steps/ }));
    const steps = screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(steps).toEqual(['Read Hero.tsx0:02', 'Edited Hero.tsx0:40']);
  });

  it('never hides the newest step when the line is not saying it', () => {
    // An approval was answered: the status comes back with no activity.
    // A turn of its own: the one above was left open, which this one would inherit.
    render(<WorkingIndicator activity={null} work={{ ...live, startedAt: 2 }} agent={agent} />);
    fireEvent.click(screen.getByRole('button', { name: /steps/ }));
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('lists a finished call even while the line still shows its words', () => {
    render(
      <WorkingIndicator
        activity="Running npm test"
        work={{ ...live, startedAt: 3, doing: undefined }}
        agent={agent}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /steps/ }));
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('without a timeline is the plain working line', () => {
    render(<WorkingIndicator activity="Thinking" />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('says Working on it the moment a turn starts, before the engine reports a step', () => {
    // The first second after Send: working, no activity, no steps yet.
    const { container } = render(<WorkingIndicator activity={null} agent={agent} />);
    expect(container.querySelector('.agent-working__activity')?.textContent).toBe('Working on it');
  });

  it('stays wordless when told to (the import bar says what is happening)', () => {
    const { container } = render(<WorkingIndicator activity={null} agent={agent} bare />);
    expect(container.querySelector('.agent-working__activity')).toBeNull();
  });
});

describe('what it said on the way (out of the chat)', () => {
  const said = (id: string, at: number, text: string): AgentMessage => ({
    id,
    agentId: 'acme',
    ts: 1_000_000 + at,
    kind: 'agent',
    text,
  });

  it('sits among a finished turn’s steps at its moment, in full', () => {
    const lines = [said('s1', 1_000, 'Looking at the hero.'), said('s2', 50_000, 'Tests next.')];
    render(
      <TurnChatterContext.Provider value={{ byAnchor: new Map([['r1', lines]]), live: [] }}>
        <AgentBubble message={reply(work)} agent={agent} />
      </TurnChatterContext.Provider>
    );
    fireEvent.click(screen.getByRole('button', { name: /^Worked/ }));
    const rows = screen.getAllByRole('listitem').map((li) => li.textContent?.replace(/\n/g, ''));
    expect(rows).toEqual([
      'Looking at the hero.0:01',
      'Read Hero.tsx0:02',
      'Edited Hero.tsx0:40',
      'Tests next.0:50',
      'Ran npm test1:15',
    ]);
  });

  it('shows its newest line under the working line while folded, and in the steps when open', () => {
    // A turn of its own: opening it is remembered by its start.
    const live: TurnWork = {
      ...work,
      startedAt: 1_000_001,
      endedAt: undefined,
      files: [],
      lastSignAt: Date.now(),
    };
    const { container } = render(
      <TurnChatterContext.Provider
        value={{
          byAnchor: new Map(),
          live: [said('a', 1_000, 'First.'), said('b', 50_000, 'Tests next.')],
        }}
      >
        <WorkingIndicator activity="Running npm test" work={live} agent={agent} />
      </TurnChatterContext.Provider>
    );
    expect(container.querySelector('.agent-working__said')?.textContent).toBe('Tests next.');
    fireEvent.click(screen.getByRole('button', { name: /steps/ }));
    expect(container.querySelector('.agent-working__said')).toBeNull();
    expect(screen.getByText('First.')).toBeInTheDocument();
  });
});

describe('a timeline its page sent without steps', () => {
  const folded: TurnWork = { ...work, steps: [], stepsOmitted: true };

  afterEach(() => {
    clearMocks();
    resetTurnStepsForTests();
  });

  it('reads nothing while folded, then its own steps once, when it opens', async () => {
    const asked: unknown[] = [];
    mockIPC((cmd, args) => {
      if (cmd !== 'agents_turn_work') return null;
      asked.push(args);
      return work;
    });
    render(<AgentBubble message={reply(folded)} agent={agent} />);
    const toggle = screen.getByRole('button', { name: 'Worked 6 min · 3 steps · edited 1 file' });
    expect(asked).toEqual([]);
    fireEvent.click(toggle);
    await waitFor(() => expect(screen.getByText('Read Hero.tsx')).toBeInTheDocument());
    expect(screen.queryByText('3 earlier steps')).toBeNull();
    expect(asked).toEqual([{ agentId: 'acme', messageId: 'r1' }]);
    // Folding and opening again reads nothing more.
    fireEvent.click(toggle);
    fireEvent.click(toggle);
    expect(asked).toHaveLength(1);
  });

  it('says so when the steps are no longer kept, and offers a retry when the read fails', async () => {
    let fail = true;
    mockIPC((cmd) => {
      if (cmd !== 'agents_turn_work') return null;
      if (fail) throw new Error('offline');
      return null;
    });
    render(<AgentBubble message={reply(folded)} agent={agent} />);
    fireEvent.click(screen.getByRole('button', { name: /^Worked/ }));
    const retry = await screen.findByRole('button', { name: 'Try again' });
    fail = false;
    fireEvent.click(retry);
    expect(await screen.findByText('Its steps are no longer kept.')).toBeInTheDocument();
  });
});

describe('waiting on a teammate it asked', () => {
  afterEach(() => {
    cleanup();
    __resetAgentsStore();
    clearMocks();
  });

  const t0 = Date.now() - 100_000;
  const helperTurn: TurnWork = {
    startedAt: t0 + 5_000,
    stepCount: 6,
    fileCount: 0,
    steps: [
      { at: t0 + 6_000, kind: 'read', label: 'Read app.json' },
      { at: t0 + 60_000, kind: 'command', label: 'Running the tests' },
    ],
    current: {
      kind: 'command',
      label: 'Running the tests',
      startedAt: t0 + 60_000,
      streams: true,
      canStop: false,
    },
    lastSignAt: Date.now(),
  };
  const asking: TurnWork = {
    startedAt: t0,
    stepCount: 1,
    fileCount: 0,
    steps: [{ at: t0 + 4_000, kind: 'message', label: 'Messaged Builder', agentId: 'builder' }],
    current: {
      kind: 'message',
      label: 'Messaging Builder',
      startedAt: t0 + 4_000,
      streams: false,
      canStop: false,
      agentId: 'builder',
    },
    lastSignAt: Date.now(),
  };
  const withTeam = async () => {
    mockIPC(
      (cmd) =>
        cmd === 'agents_overview'
          ? {
              agents: [
                {
                  id: 'builder',
                  name: 'Builder',
                  home: '/h/b',
                  status: { state: 'working', activity: 'Running the tests', work: helperTurn },
                },
              ],
              engineReady: true,
            }
          : null,
      { shouldMockEvents: true }
    );
    await act(async () => {
      await refreshAgents();
    });
  };

  it('says what the teammate is doing, with its steps and time', async () => {
    await withTeam();
    const { container } = render(
      <WorkingIndicator activity="Messaging Builder" work={asking} agent={agent} />
    );
    expect(container.querySelector('.agent-working__activity')?.textContent).toBe(
      'Builder: Running the tests'
    );
    expect(container.querySelector('.agent-working__meta')?.textContent).toMatch(/· 6 steps · /);
  });

  it('opens on its own steps nested under the call, and the call opens its chat', async () => {
    await withTeam();
    const openAgent = vi.fn();
    const { container } = render(
      <TurnChatterContext.Provider value={{ byAnchor: new Map(), live: [], openAgent }}>
        <WorkingIndicator activity="Messaging Builder" work={asking} agent={agent} />
      </TurnChatterContext.Provider>
    );
    fireEvent.click(screen.getByRole('button', { name: /^Builder: Running the tests/ }));
    const nested = container.querySelector('.agent-work__nested');
    expect(nested?.textContent).toContain('Read app.json');
    expect(nested?.textContent).toContain('Running the tests');
    fireEvent.click(screen.getByRole('button', { name: 'Messaging Builder' }));
    expect(openAgent).toHaveBeenCalledWith('builder');
  });
});
