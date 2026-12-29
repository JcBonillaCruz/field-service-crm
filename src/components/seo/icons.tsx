// Íconos de línea de Marketing (24×24)
const D = {
  plus: "M12 5v14M5 12h14", check: "M5 12.5l4.5 4.5L19 7", copy: "M8 8h11v12H8zM5 16V4h11", lock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3", clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7.5V12l3 2",
  card: "M3 6h18v12H3zM3 10h18", people: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14a6 6 0 0 1 3.5 6", calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  board: "M4 5h4.5v14H4zM10 5h4.5v9H10zM16 5h4v6h-4z", box: "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8", trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6", left: "M14.5 5.5 8 12l6.5 6.5", right: "M9.5 5.5 16 12l-6.5 6.5",
  store: "M4 10h16v10H4zM3 10l2-6h14l2 6M9 20v-6h6v6", pencil: "M4 20l1-4L16 5l3 3L8 19z", tune: "M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1M15 5v4M9 10v4M17 15v4",
  chat: "M4 5h16v11H9l-5 4z", file: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6", key: "M8 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM12.5 12H21v3.5M17 12v2.5", image: "M4 5h16v14H4zM4 16l5-5 4 4 2.5-2.5L20 17M15.5 9.5h.01",
  clip: "M8 12.5l6-6a3 3 0 0 1 4.2 4.2l-8 8a5 5 0 0 1-7-7l7.5-7.5", send: "M4 12l16-8-6 16-3-6.5z", mic: "M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zM6 11.5a6 6 0 0 0 12 0M12 17.5V21", home: "M4 10.2 12 4l8 6.2V20h-5.5v-5.5h-5V20H4z",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1", eye: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 14.8a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6z",
  play: "M7 5l12 7-12 7z", pause: "M8.5 5v14M15.5 5v14", bell: "M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0", quiz: "M5 4h14v16H5zM9 9h6M9 13h6M9 17h3", stop: "M7 7h10v10H7z", x: "M6 6l12 12M18 6 6 18", refresh: "M4 12a8 8 0 0 1 13.7-5.6L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.6L4 15.5M4 20v-4.5h4.5",
  phone: "M7.5 3h9v18h-9zM11 18h2", laptop: "M5 5h14v10H5zM2.5 19h19", gauge: "M4.5 18a9 9 0 1 1 15 0M12 13.5l4-5M12 15a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z",
  down: "M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.500h14", up: "M12 15.500V4.500M7.5 9 12 4.500 16.500 9M5 19.500h14", globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3.500 12h17M12 3.200c2.400 2.500 3.600 5.400 3.600 8.800s-1.200 6.300-3.600 8.800c-2.400-2.500-3.600-5.400-3.600-8.800S9.600 5.700 12 3.200z", search: "M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13zM15.300 15.300 20 20", pin: "M12 21s-6.500-5.700-6.500-11a6.500 6.500 0 0 1 13 0c0 5.300-6.500 11-6.500 11zM12 12.300a2.300 2.300 0 1 0 0-4.600 2.300 2.300 0 0 0 0 4.600z", warn: "M12 4 21 20H3zM12 10v4.5M12 17.200v.1", ban: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM6 6l12 12", plug: "M9 3v5M15 3v5M6.500 8h11v3a5.500 5.500 0 0 1-11 0zM12 16.500V21", chart: "M5 20V11M12 20V5M19 20v-6",
} as const;
export type IconName = keyof typeof D;
export const Icon = ({ n, size = 16, color, width = 1.8 }: { n: IconName; size?: number; color?: string; width?: number }) => (
  <svg aria-hidden="true" viewBox="0 0 24 24" width={size} height={size} className="shrink-0" fill="none" stroke={color ?? "currentColor"} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round"><path d={D[n]} /></svg>
);
