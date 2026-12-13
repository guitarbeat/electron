import React from "react";
import { Minus, Plus, RotateCcw } from "lucide-react";
import { playXmbSelect } from "@/services/xmbAudio";
import {
  DEFAULT_WALL_LAYOUT,
  WALL_CAPTION_OPTIONS,
  WALL_CORNER_OPTIONS,
  WALL_DENSITY_OPTIONS,
  WALL_GAP_OPTIONS,
  clampWallColumns,
  getWallColumnBounds,
  isCustomWallLayout,
  type WallLayoutPreferences,
} from "./wallLayout";

export interface WallLayoutControlsProps {
  value: WallLayoutPreferences;
  onChange: (next: WallLayoutPreferences) => void;
  isMobile: boolean;
  isTv: boolean;
  /** Current measured grid column count so stepping from Auto starts from what the user sees. */
  currentColumns?: number | null;
}

export const WallLayoutControls: React.FC<WallLayoutControlsProps> = ({
  value,
  onChange,
  isMobile,
  isTv,
  currentColumns,
}) => {
  const bounds = getWallColumnBounds({ isMobile, isTv });
  const effectiveCols = clampWallColumns(value.columns, { isMobile, isTv });
  const baseStepCols = effectiveCols ?? currentColumns ?? bounds.defaultEstimate;
  const customized = isCustomWallLayout(value);

  const update = (patch: Partial<WallLayoutPreferences>) => {
    playXmbSelect();
    onChange({ ...value, ...patch });
  };

  const stepColumns = (delta: number) => {
    const target = Math.max(bounds.min, Math.min(bounds.max, Math.round(baseStepCols + delta)));
    update({ columns: target });
  };

  return (
    <div className="wall-editor" aria-label="Wall layout customization">
      {/* Poster Density presets + exact Columns per row stepper */}
      <div className="wall-editor__row">
        <div className="wall-editor__row-head">
          <span className="wall-editor__row-label" id="wall-editor-density-label">
            Poster density
          </span>
          <div className="wall-editor__stepper" role="group" aria-label="Columns per row">
            <button
              type="button"
              className="wall-editor__step-btn"
              onClick={() => stepColumns(-1)}
              disabled={effectiveCols !== null && effectiveCols <= bounds.min}
              aria-label="Fewer posters per row"
              title="Bigger posters (fewer columns)"
            >
              <Minus size={13} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`wall-editor__step-readout${effectiveCols !== null ? " is-custom" : ""}`}
              onClick={() => {
                if (effectiveCols !== null) {
                  update({ columns: null });
                }
              }}
              aria-label={
                effectiveCols !== null
                  ? `${effectiveCols} columns per row — click to return to Auto`
                  : `Auto columns (${Math.round(baseStepCols)} per row)`
              }
              title={effectiveCols !== null ? "Click to reset columns to Auto" : "Auto columns"}
            >
              {effectiveCols !== null ? `${effectiveCols}/row` : `Auto · ${Math.round(baseStepCols)}`}
            </button>
            <button
              type="button"
              className="wall-editor__step-btn"
              onClick={() => stepColumns(1)}
              disabled={effectiveCols !== null && effectiveCols >= bounds.max}
              aria-label="More posters per row"
              title="Smaller posters (more columns)"
            >
              <Plus size={13} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div
          className="wall-editor__seg"
          role="radiogroup"
          aria-labelledby="wall-editor-density-label"
        >
          {WALL_DENSITY_OPTIONS.map((option) => {
            const active = effectiveCols === null && value.density === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={active}
                className={`wall-editor__opt${active ? " is-active" : ""}`}
                onClick={() => update({ density: option.value, columns: null })}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Spacing, Corners, Titles in compact 2-up / responsive layout */}
      <div className="wall-editor__grid">
        <div className="wall-editor__row">
          <span className="wall-editor__row-label" id="wall-editor-gap-label">
            Spacing
          </span>
          <div
            className="wall-editor__seg"
            role="radiogroup"
            aria-labelledby="wall-editor-gap-label"
          >
            {WALL_GAP_OPTIONS.map((option) => {
              const active = value.gap === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={`wall-editor__opt${active ? " is-active" : ""}`}
                  onClick={() => update({ gap: option.value })}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="wall-editor__row">
          <span className="wall-editor__row-label" id="wall-editor-corners-label">
            Corners
          </span>
          <div
            className="wall-editor__seg"
            role="radiogroup"
            aria-labelledby="wall-editor-corners-label"
          >
            {WALL_CORNER_OPTIONS.map((option) => {
              const active = value.corners === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={`wall-editor__opt${active ? " is-active" : ""}`}
                  onClick={() => update({ corners: option.value })}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="wall-editor__row">
          <span className="wall-editor__row-label" id="wall-editor-captions-label">
            Titles
          </span>
          <div
            className="wall-editor__seg"
            role="radiogroup"
            aria-labelledby="wall-editor-captions-label"
          >
            {WALL_CAPTION_OPTIONS.map((option) => {
              const active = value.captions === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={`wall-editor__opt${active ? " is-active" : ""}`}
                  onClick={() => update({ captions: option.value })}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {customized ? (
        <div className="wall-editor__footer">
          <button
            type="button"
            className="wall-editor__reset"
            onClick={() => {
              playXmbSelect();
              onChange(DEFAULT_WALL_LAYOUT);
            }}
          >
            <RotateCcw size={13} aria-hidden="true" />
            <span>Reset wall style</span>
          </button>
        </div>
      ) : null}
    </div>
  );
};

export default WallLayoutControls;
