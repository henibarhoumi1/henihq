// Line icons for equipment, drawn for HQ. 24×24, stroke only, inherit the text colour.
const P: Record<string, string[]> = {
  barbell: ["M2 12h20", "M5 7v10", "M8 8.5v7", "M19 7v10", "M16 8.5v7"],
  "ez bar": ["M2 12h4l2-2 2 4 2-4 2 4 2-2h4", "M4 8v8", "M20 8v8"],
  dumbbell: ["M7 12h10", "M4 8.5v7", "M7 7v10", "M17 7v10", "M20 8.5v7"],
  kettlebell: ["M9 7a3 3 0 0 1 6 0", "M8.5 7h7", "M6 15a6 6 0 0 0 12 0 6 6 0 0 0-12 0Z"],
  cable: ["M6 3v18", "M6 4h10l3 3", "M19 7v6", "M17 13h4v3h-4z", "M3 21h6"],
  machine: ["M4 21V4h3v17", "M4 8h11", "M15 6v4", "M10 21v-6h8v6", "M7 15h3", "M2 21h20"],
  bodyweight: ["M12 5.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z", "M12 7v7", "M7 9.5h10", "M12 14l-3 7", "M12 14l3 7"],
  bands: ["M5 6c4 3 10 3 14 0", "M5 18c4-3 10-3 14 0", "M5 6v12", "M19 6v12"],
  "medicine ball": ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z", "M3 12h18", "M12 3c3 3 3 15 0 18", "M12 3c-3 3-3 15 0 18"],
  "exercise ball": ["M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z", "M6 9c4 2 8 2 12 0", "M4 21h16"],
  "foam roll": ["M4 9h16v6H4z", "M8 9v6", "M12 9v6", "M16 9v6"],
  other: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z", "M8 12h8", "M12 8v8"],
};

export function EquipIcon({ name, size = 22 }: { name: string; size?: number }) {
  const paths = P[name] ?? P.other;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
