/**
 * Settings → Advanced: Rooms were removed (17 Dec 2026), and their threads
 * were kept on disk, not deleted. One line says where, with Open folder.
 * Shown only when that folder holds anything.
 *
 * @module components/dashboard/KeptRoomsRow
 */

import { useInvoke } from '../../hooks/useInvoke';
import { useOptionalToast } from '../../contexts/ToastContext';
import { asCommandError, formatCommandError } from '../../lib/errors';
import { openRoomsKept } from '../../lib/agentDesk';
import { Button } from '../primitives/Button';
import { Group, Row } from '../agents/AgentSettingsRows';

export function KeptRoomsRow() {
  const { data: folder } = useInvoke<string | null>('agents_rooms_kept', { immediate: true });
  const { showToast } = useOptionalToast();
  if (!folder) return null;
  return (
    <Group id="advanced-rooms" title="Rooms">
      <Row label="Rooms were removed" description={`Your room threads are kept in ${folder}`}>
        <Button
          size="compact"
          onClick={() => {
            openRoomsKept().catch((e) => showToast(formatCommandError(asCommandError(e)), 'error'));
          }}
        >
          Open folder
        </Button>
      </Row>
    </Group>
  );
}
