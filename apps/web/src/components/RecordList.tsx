export function RecordList({ records }: { records?: string[] }) {
  if (!records?.length) return null;
  return (
    <ul
      aria-label="Workout highlights"
      className="mt-2 space-y-1 text-sm font-semibold break-words"
    >
      {records.map((message) => (
        <li key={message}>{message}</li>
      ))}
    </ul>
  );
}
