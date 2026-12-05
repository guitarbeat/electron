import React from "react";

export type PixelNotchIconName =
  | "search"
  | "add"
  | "clapper"
  | "message"
  | "sliders";

const PIXEL_NOTCH_ICON_SRC: Record<PixelNotchIconName, string> = {
  search: "/icons/pixel-search.png",
  add: "/icons/pixel-add.png",
  clapper: "/icons/pixel-clapper.png",
  message: "/icons/pixel-message.png",
  sliders: "/icons/pixel-sliders.png",
};

export interface PixelNotchIconProps {
  name: PixelNotchIconName;
  className?: string;
}

export const PixelNotchIcon: React.FC<PixelNotchIconProps> = ({
  name,
  className,
}) => (
  <img
    className={className}
    src={PIXEL_NOTCH_ICON_SRC[name]}
    alt=""
    aria-hidden="true"
    width={512}
    height={512}
    draggable={false}
    decoding="async"
  />
);
