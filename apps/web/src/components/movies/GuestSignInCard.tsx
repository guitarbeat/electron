import React, { useEffect, useState } from "react";
import { useProfileSelection } from "@/app/providers/ProfilePinProvider";
import type { User } from "@/shared/types";
import { UserAvatar } from "@/components/ui/ProfileControls";

const PROFILES: readonly User[] = ["Aaron", "Electra"];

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
      data-tv-focus-boundary="guest-signin"
    >
      <div className="guest-signin__inner">
        <h1 id="guest-signin-title" className="guest-signin__title">
          Who&rsquo;s watching?
        </h1>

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
                <span className="guest-signin__avatar" aria-hidden="true">
                  <UserAvatar user={user} happy={isHappy} />
                </span>
                <span className="guest-signin__name">{user}</span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export default GuestSignInCard;
