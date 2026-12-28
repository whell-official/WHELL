const paths: Record<string, string> = {
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm5 12 5 5",
  user: "M12 3a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9ZM4 21c0-4.5 3.5-7 8-7s8 2.5 8 7",
  heart: "M12 20S3 14.5 3 8.5A4.5 4.5 0 0 1 12 6a4.5 4.5 0 0 1 9 2.500C21 14.500 12 20 12 20Z",
  cart: "M3 4h2.500l2 11h10l2.500-8H6.500M9 19.500h.010M17 19.500h.010",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  left: "m15 5-7 7 7 7",
  right: "m9 5 7 7-7 7",
  menu: "M3 6h18M3 12h18M3 18h18",
  close: "M5 5l14 14M19 5 5 19",
  expand: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  reset: "M4 12a8 8 0 1 0 2.500-5.800M4 4v4h4",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  truck: "M2 6h12v10H2zM14 10h4l3 3v3h-7M6 18.500h.010M17 18.500h.010",
  materials: "M4 4h16v16H4zM4 12h16M12 4v16",
  comfort: "M7 18a4.500 4.500 0 0 1-.500-9A6 6 0 0 1 18 10a4 4 0 0 1-1 8Z",
  star: "m12 3 2.700 5.800 6.300.800-4.600 4.300 1.200 6.200L12 17l-5.600 3.100 1.200-6.200L3 9.600l6.300-.800Z",
  layers: "m12 3 9 5-9 5-9-5ZM3 12.500l9 5 9-5M3 17l9 5 9-5",
  chat: "M4 5h16v11H11l-5 4v-4H4z",
  sole: "M3 14h18v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM6 14V8l6 3 6 3",
  pattern: "M4 4h16v16H4ZM12 4l8 8-8 8-8-8ZM12 9l3 3-3 3-3-3Z",
  lace: "m6 5 12 6M18 5 6 11m0 2 12 6m0-6L6 19",
  panel: "M3 17 9 5h12l-5 12ZM9 17 15 5",
  mark: "M3 7l4 10 5-8 5 8 4-10",
  wave: "M2 13c3-6 5-6 8-1s5 5 7 0 4-3 5-1",
  shoe: "M2 16c0-3 1-8 3-9l4 3c2 0 3-1 4-2 2 4 5 4 8 5 1 .500 1 2 1 3v2H2Z",
};

export function Icon({ name, size = 20, fill = false }: { name: string; size?: number; fill?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke="currentColor"
      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}
