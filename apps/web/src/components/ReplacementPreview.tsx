import { useState } from 'react';
import {
  availableAlternative,
  exerciseName,
  replacementChoice,
  bodyweight,
  totalLoad,
  loadLabel,
  gymLoadLabel,
  type GymProfile,
  type ISession,
  type IPlanItem,
  type EquipmentProfile,
  type ISetLog,
} from '@fitness-app/shared';
import { Button } from './ui/Button.tsx';

export type Replace = (index: number, original: string, target: string) => Promise<void>;

function prescription(item: IPlanItem, gym: boolean) {
  const unit = gym
    ? gymLoadLabel(item.exercise)
    : bodyweight(item.exercise)
      ? 'Bodyweight'
      : loadLabel(item.exercise, totalLoad(item.exercise) ? 'total' : 'perHand');
  return `${exerciseName(item.exercise)} · ${item.sets} × ${item.repMin}–${item.repMax}${item.perSide ? ' per side' : ''} · ${unit} · ${item.restSec}s rest${item.rir ? ' · RIR ' + item.rir : ''}`;
}

export function ReplacementPreview({
  session,
  index,
  profile,
  gymProfile,
  sets,
  onReplace,
}: {
  session: ISession;
  index: number;
  profile?: EquipmentProfile;
  gymProfile?: GymProfile;
  sets: ISetLog[];
  onReplace: Replace;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [chosen, setChosen] = useState('');
  const access = session.replacementAccess;
  if (!access?.enabled) return null;
  const choice = replacementChoice(session, index, [
    ...access.locked,
    ...sets.map((s) => s.exercise),
  ]);
  if (
    !choice ||
    (!choice.undo && profile && !availableAlternative(choice.target.exercise, profile))
  )
    return null;
  const { original, current, targets, undo } = choice;
  const target = targets.find((t) => t.exercise === chosen) ?? choice.target;
  const gym = session.prescription?.program === 'gym';
  const reason = undo
    ? 'Restore the original plan for this slot.'
    : gym
      ? target.exercise === 'lying-ez-bar-extension'
        ? 'Use only if comfortable.'
        : 'Keep the prescribed sets, effort and rest.'
      : ['pike-push-up', 'seated-db-shoulder-press'].includes(original.exercise)
        ? 'Both movements train the shoulders with an overhead press.'
        : 'Both movements train the lats with different equipment.';
  return (
    <details className="text-sm rounded-md border border-border px-3">
      <summary className="cursor-pointer py-3 font-semibold">
        {undo ? 'Undo replacement' : 'Replace for today'}
      </summary>
      <div className="grid gap-2 pb-3">
        <p className="text-muted">Current: {prescription(current, gym)}</p>
        {targets.length > 1 && (
          <label className="grid gap-1">
            Alternative
            <select
              className="w-full min-w-0 bg-surface-raised min-h-12 rounded-md text-base px-2"
              value={target.exercise}
              onChange={(e) => setChosen(e.target.value)}
            >
              {targets.map((t) => (
                <option value={t.exercise} key={t.exercise}>
                  {exerciseName(t.exercise)}
                </option>
              ))}
            </select>
          </label>
        )}
        <p className="font-medium">{prescription(target, gym)}</p>
        <p>
          {reason}{' '}
          {(
            gym
              ? gymProfile?.[target.exercise]
              : profile && availableAlternative(target.exercise, profile)
          )
            ? 'Your equipment fits this choice.'
            : 'Check equipment before starting.'}
        </p>
        <p className="text-muted">
          Only this workout changes. Logging a set or skipping locks the choice.
        </p>
        {failed && (
          <p role="alert">
            Couldn’t save this choice. Reopen the workout and check device storage.
          </p>
        )}
        <Button
          variant="primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onReplace(index, original.exercise, target.exercise);
            } catch {
              setFailed(true);
            } finally {
              setBusy(false);
            }
          }}
        >
          {undo ? 'Restore original' : 'Confirm replacement'}
        </Button>
      </div>
    </details>
  );
}
