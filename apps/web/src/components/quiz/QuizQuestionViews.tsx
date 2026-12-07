/* eslint-disable react-refresh/only-export-components */
import React, { useCallback, useRef, useState } from "react";
import type {
  AgreeDisagreeQuestion,
  ImageChoiceQuestion,
  MultipleChoiceQuestion,
  XYAxisQuestion,
} from "@/shared/quizData";

export const BLINK_COLORS = [
  "#ff0000",
  "#ff7700",
  "#ffff00",
  "#00cc00",
  "#0000ff",
  "#8b00ff",
];

interface BlinkTextProps {
  children: React.ReactNode;
  style?: React.CSSProperties;
}

export const BlinkText: React.FC<BlinkTextProps> = ({
  children,
  style = {},
}) => {
  return (
    <span className="quiz-retro-blink" style={style}>
      {children}
    </span>
  );
};

interface MultipleChoiceQuestionViewProps {
  question: MultipleChoiceQuestion;
  selectedIndex: number | null;
  onSelect: (index: number) => void;
}

export const MultipleChoiceQuestionView: React.FC<
  MultipleChoiceQuestionViewProps
> = ({ question, selectedIndex, onSelect }) => {
  return (
    <div>
      <div className="quiz-retro-question-text">{question.question}</div>
      <div>
        {question.options.map((option, index: number) => (
          <button
            key={index}
            className={`quiz-retro-option${selectedIndex === index ? " quiz-retro-option--selected" : ""}`}
            onClick={() => onSelect(index)}
            aria-pressed={selectedIndex === index}
          >
            <span className="quiz-retro-option__indicator" aria-hidden="true">
              {selectedIndex === index ? "✓" : String(index + 1)}
            </span>
            <span>{option.text}</span>
          </button>
        ))}
      </div>
    </div>
  );
};

interface AgreeDisagreeQuestionViewProps {
  question: AgreeDisagreeQuestion;
  selectedValue:
    | "stronglyDisagree"
    | "disagree"
    | "neutral"
    | "agree"
    | "stronglyAgree"
    | null;
  onSelect: (
    value:
      | "stronglyDisagree"
      | "disagree"
      | "neutral"
      | "agree"
      | "stronglyAgree",
  ) => void;
}

export const AgreeDisagreeQuestionView: React.FC<
  AgreeDisagreeQuestionViewProps
> = ({ question, selectedValue, onSelect }) => {
  const scaleOptions = [
    { value: "stronglyDisagree", label: "Not me" },
    { value: "disagree", label: "Mostly not" },
    { value: "neutral", label: "In between" },
    { value: "agree", label: "Mostly me" },
    { value: "stronglyAgree", label: "Exactly me" },
  ] as const;

  return (
    <div>
      <div className="quiz-retro-question-text">{question.question}</div>
      <div className="quiz-retro-slider-wrap">
        <div
          className="quiz-retro-scale-options"
          role="group"
          aria-label="How much does this sound like you?"
        >
          {scaleOptions.map((option, index) => {
            const isSelected = selectedValue === option.value;
            return (
              <button
                key={option.value}
                type="button"
                className={`quiz-retro-scale-option${isSelected ? " is-selected" : ""}`}
                onClick={() => onSelect(option.value)}
                aria-pressed={isSelected}
              >
                <span aria-hidden="true">{index + 1}</span>
                {option.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

interface ImageChoiceQuestionViewProps {
  question: ImageChoiceQuestion;
  selectedIndex: number | null;
  onSelect: (index: number) => void;
}

export const ImageChoiceQuestionView: React.FC<
  ImageChoiceQuestionViewProps
> = ({ question, selectedIndex, onSelect }) => {
  return (
    <div>
      <div className="quiz-retro-question-text">{question.question}</div>
      <div
        className="quiz-retro-img-grid"
        style={{
          gridTemplateColumns:
            question.options.length === 2
              ? "repeat(2, 1fr)"
              : "repeat(auto-fit, minmax(160px, 1fr))",
        }}
      >
        {question.options.map((option, index: number) => (
          <button
            key={index}
            className={`quiz-retro-img-option${selectedIndex === index ? " quiz-retro-img-option--selected" : ""}`}
            onClick={() => onSelect(index)}
            aria-pressed={selectedIndex === index}
            aria-label={option.alt}
          >
            <img
              src={option.imageUrl}
              alt={option.alt}
              loading="lazy"
              decoding="async"
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                display: "block",
              }}
            />
            {selectedIndex === index && (
              <div className="quiz-retro-img-checkmark">✓</div>
            )}
          </button>
        ))}
      </div>
    </div>
  );
};

interface XYAxisQuestionViewProps {
  question: XYAxisQuestion;
  selectedPosition: { x: number; y: number } | null;
  onSelect: (position: { x: number; y: number }) => void;
}

export const XYAxisQuestionView: React.FC<XYAxisQuestionViewProps> = ({
  question,
  selectedPosition,
  onSelect,
}) => {
  const gridRef = useRef<HTMLDivElement>(null);
  const gridRectRef = useRef<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const calculatePosition = useCallback((clientX: number, clientY: number) => {
    let rect = gridRectRef.current;
    if (!rect && gridRef.current) {
      const domRect = gridRef.current.getBoundingClientRect();
      rect = {
        left: domRect.left,
        top: domRect.top,
        width: domRect.width || 1,
        height: domRect.height || 1,
      };
      gridRectRef.current = rect;
    }
    if (!rect) return null;
    const normalizedX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const normalizedY = 1 - ((clientY - rect.top) / rect.height) * 2;
    return {
      x: Math.max(-1, Math.min(1, normalizedX)),
      y: Math.max(-1, Math.min(1, normalizedY)),
    };
  }, []);

  const handleMouseDown = (e: React.MouseEvent) => {
    setIsDragging(true);
    if (gridRef.current) {
      const domRect = gridRef.current.getBoundingClientRect();
      gridRectRef.current = {
        left: domRect.left,
        top: domRect.top,
        width: domRect.width || 1,
        height: domRect.height || 1,
      };
    }
    const pos = calculatePosition(e.clientX, e.clientY);
    if (pos) onSelect(pos);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging) return;
    const pos = calculatePosition(e.clientX, e.clientY);
    if (pos) onSelect(pos);
  };

  const handleMouseUp = () => {
    setIsDragging(false);
    gridRectRef.current = null;
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    setIsDragging(true);
    if (gridRef.current) {
      const domRect = gridRef.current.getBoundingClientRect();
      gridRectRef.current = {
        left: domRect.left,
        top: domRect.top,
        width: domRect.width || 1,
        height: domRect.height || 1,
      };
    }
    const [touch] = Array.from(e.touches);
    if (!touch) return;
    const pos = calculatePosition(touch.clientX, touch.clientY);
    if (pos) onSelect(pos);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isDragging) return;
    const [touch] = Array.from(e.touches);
    if (!touch) return;
    const pos = calculatePosition(touch.clientX, touch.clientY);
    if (pos) onSelect(pos);
  };

  const handleTouchEnd = () => {
    setIsDragging(false);
    gridRectRef.current = null;
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    const step = 0.1;
    const current = selectedPosition || { x: 0, y: 0 };
    const newPos = { ...current };

    switch (e.key) {
      case "ArrowLeft":
        newPos.x = Math.max(-1, current.x - step);
        break;
      case "ArrowRight":
        newPos.x = Math.min(1, current.x + step);
        break;
      case "ArrowUp":
        newPos.y = Math.min(1, current.y + step);
        break;
      case "ArrowDown":
        newPos.y = Math.max(-1, current.y - step);
        break;
      default:
        return;
    }

    e.preventDefault();
    onSelect(newPos);
  };

  const markerLeft = selectedPosition
    ? ((selectedPosition.x + 1) / 2) * 100
    : 50;
  const markerTop = selectedPosition
    ? ((1 - selectedPosition.y) / 2) * 100
    : 50;

  return (
    <div>
      <div className="quiz-retro-question-text">{question.question}</div>
      <div
        style={{ position: "relative", maxWidth: "380px", margin: "0 auto" }}
      >
        <div className="quiz-retro-xy-label" style={{ marginBottom: 4 }}>
          {question.yAxis.topLabel}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <div
            className="quiz-retro-xy-label"
            style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}
          >
            {question.xAxis.leftLabel}
          </div>
          <div
            ref={gridRef}
            role="button"
            aria-label="XY position selector"
            data-arrow-keys="native"
            tabIndex={0}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onKeyDown={handleKeyDown}
            className="quiz-retro-xy-grid"
            style={{ flex: 1, aspectRatio: "1" }}
          >
            <div className="quiz-retro-xy-axis-h" />
            <div className="quiz-retro-xy-axis-v" />
            {selectedPosition && (
              <div
                className="quiz-retro-xy-marker"
                style={{
                  left: `${markerLeft}%`,
                  top: `${markerTop}%`,
                  transition: isDragging
                    ? "none"
                    : "left 150ms var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1)), top 150ms var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1))",
                }}
              />
            )}
          </div>
          <div
            className="quiz-retro-xy-label"
            style={{ writingMode: "vertical-rl" }}
          >
            {question.xAxis.rightLabel}
          </div>
        </div>
        <div className="quiz-retro-xy-label" style={{ marginTop: 4 }}>
          {question.yAxis.bottomLabel}
        </div>
      </div>
      {selectedPosition && (
        <div
          style={{
            textAlign: "center",
            marginTop: 6,
            fontSize: "9px",
            color: "#888888",
            fontFamily: "var(--font-body)",
          }}
          role="status"
          aria-live="polite"
        >
          Position: ({selectedPosition.x.toFixed(2)},{" "}
          {selectedPosition.y.toFixed(2)})
        </div>
      )}
    </div>
  );
};
