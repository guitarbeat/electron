/* eslint-disable react-refresh/only-export-components */
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  formatQuizOutcomeSummary,
  type QuizCharacter,
  type QuizResult,
} from "@/shared/quizData";
import { copyTextToClipboard } from "@/utils/browser";

export const characterEmojis: Record<string, string> = {
  Electra: "💖",
  Aaron: "🦉",
  Madeleine: "👑",
  "Nosferatu/Smeemo": "🦇",
  Neither: "🎞️",
};

export const characterColors: Record<string, string> = {
  Electra: "#ff7ab8",
  Aaron: "#59c3ff",
  Madeleine: "#f7c95c",
  "Nosferatu/Smeemo": "#b58cff",
  Neither: "#8ed6c5",
};

export const characterArchetypes: Record<string, string> = {
  Electra: "The Social Spark",
  Aaron: "The Thoughtful Curator",
  Madeleine: "The Main Event",
  "Nosferatu/Smeemo": "The Fearless Wildcard",
  Neither: "The Perfect Blend",
};

export const getResultDescription = (
  result: QuizResult,
  characterDescriptions: Record<QuizCharacter, string>,
  neitherDescription: string,
) =>
  result.character === "Neither"
    ? neitherDescription
    : (characterDescriptions[result.character as QuizCharacter] ??
      `You got ${result.character}!`);

interface ResultsScreenProps {
  result: QuizResult;
  onContinue: () => void;
  onRetake: () => void;
  characterDescriptions: Record<QuizCharacter, string>;
  neitherDescription: string;
}

export const ResultsScreen: React.FC<ResultsScreenProps> = ({
  result,
  onContinue,
  onRetake,
  characterDescriptions,
  neitherDescription,
}) => {
  const [isFlipped, setIsFlipped] = useState(false);
  const [copied, setCopied] = useState(false);
  const resultRootRef = useRef<HTMLDivElement>(null);
  const characterColor = characterColors[result.character] || "#888888";
  const characterEmoji = characterEmojis[result.character] || "🎞️";
  const resultName =
    result.character === "Neither"
      ? "A little bit of everyone"
      : result.character;
  const archetype =
    characterArchetypes[result.character] ?? "Your movie-night match";
  const description = getResultDescription(
    result,
    characterDescriptions,
    neitherDescription,
  );

  const sortedChars = (Object.keys(result.percentages) as QuizCharacter[]).sort(
    (a, b) => result.percentages[b] - result.percentages[a],
  );

  const handleShare = useCallback(async () => {
    const summary = formatQuizOutcomeSummary({
      result,
      resultName,
      archetype,
      description,
      characterEmojis,
    });

    try {
      await copyTextToClipboard(summary);
      setCopied(true);
      setTimeout(() => {
        setCopied(false);
      }, 2500);
    } catch (err) {
      console.warn("Failed to copy quiz outcome summary to clipboard:", err);
    }
  }, [result, resultName, archetype, description]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      resultRootRef.current?.scrollIntoView({ block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return (
    <div
      ref={resultRootRef}
      className="quiz-retro-wrapper quiz-retro-wrapper--results"
      style={{ "--quiz-result-color": characterColor } as React.CSSProperties}
    >
      <div className="quiz-flip-stage">
        <div
          className={`quiz-flip-card ${isFlipped ? "is-flipped" : ""}`}
          aria-live="polite"
        >
          {/* Front Face: Poster View */}
          <div className="quiz-flip-face quiz-flip-face--front quiz-poster-face">
            <div className="quiz-poster-glow" aria-hidden="true" />

            <div className="relative z-10 flex flex-col items-center w-full">
              <span className="quiz-poster-badge">
                <span aria-hidden="true">🎬</span> Movie-Night Match
              </span>

              <div className="quiz-poster-avatar-ring" aria-hidden="true">
                {characterEmoji}
              </div>

              <h2 className="quiz-poster-title">{resultName}</h2>
              <p className="quiz-poster-archetype">{archetype}</p>

              <div className="quiz-poster-quote">
                &ldquo;{description}&rdquo;
              </div>
            </div>

            <div className="relative z-10 w-full pt-4 flex flex-col items-center gap-3">
              <button
                type="button"
                className="quiz-poster-flip-trigger w-full sm:w-auto"
                onClick={() => setIsFlipped(true)}
                aria-label="Flip to view detailed breakdown"
              >
                <span>Flip to View Full Mix</span>
                <span className="quiz-poster-flip-icon" aria-hidden="true">
                  ⟳
                </span>
              </button>

              <div className="flex gap-2 w-full justify-center">
                <button
                  type="button"
                  className="quiz-retro-btn text-xs py-2 px-4"
                  onClick={onContinue}
                  aria-label="Return to the movie library"
                >
                  Back to movie night
                </button>
                <button
                  type="button"
                  className="quiz-retro-btn quiz-retro-btn--secondary text-xs py-2 px-4"
                  onClick={onRetake}
                  aria-label="Retake the quiz"
                >
                  Retake quiz
                </button>
              </div>
            </div>
          </div>

          {/* Back Face: Results Breakdown View */}
          <div className="quiz-flip-face quiz-flip-face--back p-6 flex flex-col justify-between">
            <div className="flex-1 overflow-y-auto custom-scrollbar">
              <div className="flex items-center justify-between pb-3 mb-4 border-b border-white/10">
                <div className="flex items-center gap-3">
                  <span className="text-3xl" aria-hidden="true">
                    {characterEmoji}
                  </span>
                  <div>
                    <h3
                      className="text-lg font-bold leading-tight"
                      style={{ color: characterColor }}
                    >
                      {resultName}
                    </h3>
                    <span className="text-[11px] text-slate-400 uppercase tracking-wider">
                      {archetype}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    className={`quiz-retro-btn text-xs px-2.5 py-1.5 flex items-center gap-1 transition-all ${
                      copied
                        ? "quiz-share-btn--copied bg-emerald-600/90 text-white"
                        : "quiz-retro-btn--secondary"
                    }`}
                    onClick={handleShare}
                    aria-label="Copy summary of your personality outcome to clipboard"
                    title="Copy personality outcome summary to clipboard"
                  >
                    <span aria-hidden="true">{copied ? "✓" : "📋"}</span>
                    <span>{copied ? "Copied!" : "Share"}</span>
                  </button>
                  <button
                    type="button"
                    className="quiz-retro-btn quiz-retro-btn--secondary text-xs px-2.5 py-1.5 flex items-center gap-1"
                    onClick={() => setIsFlipped(false)}
                    aria-label="Flip back to poster view"
                  >
                    <span aria-hidden="true">↺</span> Poster
                  </button>
                </div>
              </div>

              <div className="mb-4">
                <div className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                  <span>Personality Profile</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed bg-white/5 p-3 rounded-lg border border-white/10">
                  {description}
                </p>
              </div>

              <div className="mb-4">
                <div className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
                  Your Mix
                </div>
                <div className="space-y-2">
                  {sortedChars.map((char) => {
                    const isWinner = char === result.character;
                    const pct = result.percentages[char] || 0;
                    const color = characterColors[char] || "#888888";
                    return (
                      <div key={char} className="quiz-retro-results-bar-row">
                        <div
                          className="quiz-retro-results-bar-label"
                          style={{
                            fontWeight: isWinner ? 700 : 500,
                            color: isWinner ? color : undefined,
                          }}
                        >
                          {characterEmojis[char]} {char}
                        </div>
                        <div className="quiz-retro-results-bar-track">
                          <div
                            className="quiz-retro-results-bar-fill"
                            style={{
                              transform: `scaleX(${pct / 100})`,
                              background: color,
                            }}
                          />
                        </div>
                        <div
                          className="quiz-retro-results-bar-pct"
                          style={{
                            fontWeight: isWinner ? 700 : 500,
                            color: isWinner ? color : undefined,
                          }}
                        >
                          {pct}%
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-white/10 flex flex-col gap-2 mt-auto">
              <button
                type="button"
                className={`quiz-retro-btn quiz-share-btn w-full py-2.5 text-xs font-bold justify-center flex items-center gap-2 cursor-pointer ${
                  copied ? "quiz-share-btn--copied" : ""
                }`}
                onClick={handleShare}
                aria-label="Copy summary of your personality outcome to clipboard"
              >
                <span aria-hidden="true">{copied ? "✓" : "📋"}</span>
                <span>
                  {copied
                    ? "Summary Copied to Clipboard!"
                    : "Share Outcome Summary"}
                </span>
              </button>
              <div className="flex flex-col sm:flex-row gap-2 w-full">
                <button
                  type="button"
                  className="quiz-retro-btn flex-1 py-2.5 text-xs font-bold justify-center"
                  onClick={onContinue}
                  aria-label="Return to the movie library"
                >
                  Back to movie night
                </button>
                <button
                  type="button"
                  className="quiz-retro-btn quiz-retro-btn--secondary flex-1 py-2.5 text-xs font-semibold justify-center"
                  onClick={onRetake}
                  aria-label="Retake the quiz"
                >
                  Retake quiz
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
