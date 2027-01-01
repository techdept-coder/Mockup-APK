import { resolveRange } from '../lib/dates';
import { useStore } from '../mock/store';
import { useCalendar } from '../shell/TabShell';
import { CompareControl } from './CompareControl';
import { RangeChips } from './RangeChips';

/** The dates and comparison shared by Team and every stylist report. Compact puts both on one line. */
export function TeamDates({ compact = false }: { compact?: boolean }) {
  const { teamRange, setTeamRange, teamCompareTo, setTeamCompareTo } = useStore();
  const { calendarOpen, setCalendarOpen } = useCalendar();
  const compare = <CompareControl data-dev="team.dates" range={resolveRange(teamRange)} value={teamCompareTo} onChange={setTeamCompareTo} />;
  const dates = { value: teamRange, onChange: setTeamRange, datesOpen: calendarOpen, onDatesOpenChange: setCalendarOpen };
  if (compact) return <RangeChips data-dev="team.dates" {...dates} beside={compare} />;
  return (
    <>
      <RangeChips data-dev="team.dates" {...dates} />
      <div className="compare-row">{compare}</div>
    </>
  );
}
