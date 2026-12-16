interface StatProps {
  value: string;
  label: string;
}

/** A large figure with a caption underneath, used in the bottom panel. */
export function Stat({ value, label }: StatProps) {
  return (
    <div className="stat">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}
