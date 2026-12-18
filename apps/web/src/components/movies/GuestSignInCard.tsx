import React, { useEffect, useState } from "react";
import { Lock } from "lucide-react";
import { useProfileSelection } from "@/app/providers/ProfilePinProvider";
import type { User } from "@/shared/types";
import { UserAvatar } from "@/components/ui/ProfileControls";

const PROFILES: readonly User[] = ["Aaron", "Electra"];

const PROFILE_ACCENT_META: Readonly<Record<User, { roleLabel: string }>> = {
  Aaron: { roleLabel: "Member 1" },
  Electra: { roleLabel: "Member 2" },
};

export interface GuestSignInCardProps {
  isMobile?: boolean;
  isTv?: boolean;
}

export const GuestSignInCard: React.FC<GuestSignInCardProps> = ({
  isMobile = false,
  isTv = false,
}) => {
  const { selectProfile, userHasPin, isDisabled } = useProfileSelection();
  const [activeProfile, setActiveProfile] = useState<User | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || isDisabled) return undefined;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const target = event.target instanceof Element ? event.target : null;
      if (
        target?.closest(
          'input, textarea, select, [contenteditable="true"], [role="dialog"], [role="alertdialog"]',
        )
      ) {
        return;
      }
      if (event.key === "1") {
        event.preventDefault();
        selectProfile("Aaron");
      } else if (event.key === "2") {
        event.preventDefault();
        selectProfile("Electra");
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isDisabled, selectProfile]);

  return (
    <section
      className={`guest-signin${isMobile ? " guest-signin--mobile" : ""}${isTv ? " guest-signin--tv" : ""}`}
      aria-labelledby="guest-signin-title"
      aria-describedby="guest-signin-desc"
      data-tv-focus-boundary="guest-signin"
    >
      <div className="guest-signin__backdrop" aria-hidden="true" />
      <div className="guest-signin__inner">
        <div className="guest-signin__headline">
          <h1 id="guest-signin-title" className="guest-signin__title">
            Who&rsquo;s watching tonight?
          </h1>
          <p id="guest-signin-desc" className="guest-signin__desc">
            Pick your profile to open the shared watchlist, ratings, and movie night picker.
          </p>
        </div>

        <div
          className="guest-signin__profiles"
          role="group"
          aria-label="Choose profile to sign in"
        >
          {PROFILES.map((user, idx) => {
            const hasPin = userHasPin(user);
            const isHappy = activeProfile === user;
            const userKey = user.toLowerCase();
            return (
              <button
                key={user}
                type="button"
                className={`guest-signin__card guest-signin__card--${userKey}`}
                disabled={isDisabled}
                data-tv-autofocus={idx === 0 ? "" : undefined}
                onClick={() => selectProfile(user)}
                onMouseEnter={() => setActiveProfile(user)}
                onMouseLeave={() =>
                  setActiveProfile((prev) => (prev === user ? null : prev))
                }
                onFocus={() => setActiveProfile(user)}
                onBlur={() =>
                  setActiveProfile((prev) => (prev === user ? null : prev))
                }
                aria-label={`Sign in as ${user}${hasPin ? " (PIN required)" : ""}`}
              >
                {!isTv && !isMobile ? (
                  <kbd className="guest-signin__kbd" aria-hidden="true">
                    {idx + 1}
                  </kbd>
                ) : null}
                <span className="guest-signin__avatar" aria-hidden="true">
                  <UserAvatar user={user} happy={isHappy} />
                </span>
                <span className="guest-signin__name">{user}</span>
                <span className="guest-signin__meta">
                  {hasPin ? (
                    <>
                      <Lock size={12} strokeWidth={2.25} aria-hidden="true" />
                      <span>4-digit PIN</span>
                    </>
                  ) : (
                    <span>{PROFILE_ACCENT_META[user].roleLabel}</span>
                  )}
                </span>
              </button>
            );
          })}
        </div>

        <p className="guest-signin__hint">
          {isTv
            ? "Use the arrow keys and press Enter to sign in."
            : isMobile
              ? "Tap your profile to sign in."
              : "Press 1 or 2 to jump straight in."}
        </p>
      </div>
    </section>
  );
};

export default GuestSignInCard;
