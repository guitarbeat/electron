export type WatchArtworkStatus = "queue" | "watching" | "seen";

/** Frame the supplied transparent artwork without modifying its source pixels. */
export function WatchStatusArtwork({
  status,
  className,
  user,
}: {
  status: WatchArtworkStatus;
  className?: string;
  user?: "Aaron" | "Electra";
}) {
  const artwork = {
    queue: {
      width: 1200,
      height: 569,
      viewBox: "0 0 1200 569",
      aaronViewBox: "1 0 555 569",
      electraViewBox: "665 0 533 569",
    },
    watching: {
      width: 1200,
      height: 573,
      viewBox: "0 0 1200 573",
      aaronViewBox: "1 0 553 573",
      electraViewBox: "690 0 508 573",
    },
    seen: {
      width: 1200,
      height: 594,
      viewBox: "0 0 1200 594",
      aaronViewBox: "1 0 567 594",
      electraViewBox: "649 0 549 594",
    },
  }[status];

  const resolvedViewBox =
    user === "Aaron"
      ? artwork.aaronViewBox
      : user === "Electra"
        ? artwork.electraViewBox
        : artwork.viewBox;

  return (
    <svg
      className={className}
      viewBox={resolvedViewBox}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      focusable="false"
    >
      <image
        href={`/avatars/${status}-artwork-transparent.png?v=nb3`}
        width={artwork.width}
        height={artwork.height}
      />
    </svg>
  );
}
