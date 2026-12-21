import React from 'react';
import { exerciseName, skills, timed } from '@fitness-app/shared';
import { useActivity } from '../db/activity.ts';
import { skillMilestones } from '../skillMilestones.ts';

export function SkillMilestones({
  today,
  select,
}: {
  today: string;
  select: (slug: string) => void;
}) {
  const { data, isLoading, isError, refetch } = useActivity({ scope: 'skills', to: today });
  return (
    <>
      <p className="text-sm text-muted">
        Completed practice through {today}. Trends show up to three session bests for the same
        variation. Milestones are optional.
      </p>
      {isError && (
        <button className="menu-row" onClick={() => void refetch()}>
          Skill history unavailable · Retry
        </button>
      )}
      {data && !data.complete && (
        <p role="status">
          Partial history · Only cached practice is shown. First results, records and milestones
          need complete history.
        </p>
      )}
      <div className="skill-list">
        {[...skills, 'straight-bar-dip'].map((slug) => {
          const result = data && !isError && skillMilestones(data.sessions, slug);
          return (
            <button
              key={slug}
              className="text-left text-sm break-words"
              onClick={() => select(slug)}
            >
              <strong className="text-base">{exerciseName(slug)}</strong>
              {!result || !result.sessions ? (
                <span className="block text-muted">
                  {isLoading
                    ? 'Loading…'
                    : !result || !data?.complete
                      ? 'Unknown'
                      : 'Not recorded yet'}
                </span>
              ) : (
                <>
                  <span className="block text-muted">
                    {slug !== 'assisted-pistol-squat' &&
                      `${result.total} ${timed(slug) ? 's total practice' : 'total reps'} · `}
                    {result.sessions} practice {result.sessions === 1 ? 'session' : 'sessions'}
                  </span>
                  {result.groups.map((group, i) => (
                    <span key={i} className="grid gap-1 mt-2">
                      {group.label && <span className="font-semibold">{group.label}</span>}
                      {data?.complete && (
                        <span>
                          First recorded: {group.first.value} {group.unit} · {group.first.date}
                        </span>
                      )}
                      {data?.complete && group.best != null && (
                        <span className="font-semibold">
                          Best: {group.best} {group.unit}
                        </span>
                      )}
                      {!group.comparable || group.recent.length < 2 || !data?.complete ? (
                        <span>
                          Latest {data?.complete ? '' : 'cached '}attempt: {group.latest.value}{' '}
                          {group.unit} · {group.latest.date}
                        </span>
                      ) : (
                        <span>
                          Recent: {group.recent.join(' → ')} {group.unit}
                        </span>
                      )}
                      {!group.comparable && (
                        <span className="text-muted">
                          Comparison needs matching assistance and units.
                        </span>
                      )}
                      {data?.complete && group.goal && (
                        <span>
                          {group.best! >= group.goal ? 'Milestone reached' : 'Next milestone'}:{' '}
                          {group.goal} {group.unit}
                          {timed(slug) ? ' hold' : ''}
                        </span>
                      )}
                    </span>
                  ))}
                  {data?.complete && result.practiceGoal && (
                    <span className="block mt-1">
                      {result.sessions >= result.practiceGoal
                        ? 'Milestone reached'
                        : 'Next milestone'}
                      : {result.practiceGoal} transition practice sessions
                    </span>
                  )}
                </>
              )}
            </button>
          );
        })}
      </div>
    </>
  );
}
