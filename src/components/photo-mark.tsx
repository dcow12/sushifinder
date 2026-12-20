/** Where one line lies on a menu photo. The box goes around it, and `drop` says how far its right end sinks. */
export interface Mark {
  box: readonly number[];
  drop: number;
}

const percent = (share: number) => `${share * 100}%`;

/** A line under the words on a photo. It follows their slope, because few menus are photographed straight. */
export function PhotoMark({
  mark: { box, drop },
  keep = true,
  active = false,
  onPick,
}: {
  mark: Mark;
  keep?: boolean;
  active?: boolean;
  onPick?: () => void;
}) {
  const [left, top, width, height] = box;
  // How far each end stands off the top or the bottom of the box, in hundredths of its height.
  const lean = Math.max(-90, Math.min(90, (drop / height) * 100));
  const [start, end] = [Math.max(0, -lean), Math.max(0, lean)];
  const under = { x1: 0, y1: 100 - end, x2: 100, y2: 100 - start };
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className="photo-mark"
      data-keep={keep}
      data-active={active}
      style={{ left: percent(left), top: percent(top), width: percent(width), height: percent(height) }}
    >
      <polygon points={`0,${start} 100,${end} 100,${under.y2} 0,${under.y1}`} onClick={onPick} />
      <line {...under} className="halo" />
      <line {...under} />
    </svg>
  );
}
