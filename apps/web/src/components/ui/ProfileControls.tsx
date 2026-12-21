import React, {
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState,
} from "react";
import type { FC } from "react";
import { createPortal } from "react-dom";
import { Button, PixelFrameCorners } from "./Primitives";
import { isFocusWithin, trapFocusOnTab } from "./uiUtils";
import { useTopFrame } from "@/app/TopFramePanels";
import {
  useExclusiveNotch,
  useNotchContentHeight,
  useNotchDismiss,
  useNotchGhost,
} from "@/app/dynamicNotch";
import { useNotchSlot } from "@/app/notchContextValue";
import {
  usePinPanel,
  useProfileSelection,
} from "@/app/providers/ProfilePinProvider";
import { useAudio } from "@/hooks/ui/useAudio";
import {
  AlertCircleIcon,
  BackspaceIcon,
  CrossIcon,
  LockIcon,
  LogoutIcon,
  USER_PHOTOS,
  USER_PHOTO_EXPRESSIONS,
} from "@/branding";
import type { User } from "@/shared/types";
import { consoleError, getErrorMessage, USER_OPTIONS } from "@/utils";

// ─── UserAvatar ───────────────────────────────────────────────────────────────

const preloadedAvatarSrcs = new Set<string>();

const preloadAvatarExpressions = (user: User) => {
  if (typeof Image === "undefined") return;
  const expressions = USER_PHOTO_EXPRESSIONS[user];
  for (const src of [expressions.blink, expressions.happy]) {
    if (preloadedAvatarSrcs.has(src)) continue;
    preloadedAvatarSrcs.add(src);
    const img = new Image();
    img.decoding = "async";
    img.src = src;
  }
};

export const UserAvatar: FC<{
  user: User | null;
  happy?: boolean;
  animate?: boolean;
}> = ({ user, happy = false, animate = true }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [isBlinking, setIsBlinking] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [user]);

  useEffect(() => {
    if (!user) return;
    preloadAvatarExpressions(user);
  }, [user]);

  useEffect(() => {
    if (!user || !animate || happy) {
      setIsBlinking(false);
      return;
    }
    try {
      if (
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        return;
      }
    } catch {
      // Ignore matchMedia errors on restricted/embedded browsers
    }

    const initialDelay = user === "Aaron" ? 1800 : 3100;
    const cycleInterval = user === "Aaron" ? 4200 : 4700;
    const blinkDuration = 150;

    let cycleTimer: number | undefined;
    let closeTimer: number | undefined;

    const triggerBlink = () => {
      setIsBlinking(true);
      closeTimer = window.setTimeout(() => {
        setIsBlinking(false);
      }, blinkDuration);
    };

    const startTimer = window.setTimeout(() => {
      triggerBlink();
      cycleTimer = window.setInterval(triggerBlink, cycleInterval);
    }, initialDelay);

    return () => {
      window.clearTimeout(startTimer);
      if (cycleTimer !== undefined) window.clearInterval(cycleTimer);
      if (closeTimer !== undefined) window.clearTimeout(closeTimer);
    };
  }, [animate, happy, user]);

  if (!user) {
    return <span className="app-header__avatar-placeholder"></span>;
  }

  const expression = happy ? "happy" : isBlinking ? "blink" : "idle";
  const expressions = USER_PHOTO_EXPRESSIONS[user];
  const photoUrl = expressions?.[expression] ?? USER_PHOTOS[user];

  if (photoUrl && !imgFailed) {
    return (
      <img
        src={photoUrl}
        alt=""
        width={56}
        height={56}
        className="app-header__avatar-image"
        data-expression={expression}
        draggable="false"
        onError={() => setImgFailed(true)}
      />
    );
  }

  return <span className="app-header__avatar-initial">{user.charAt(0)}</span>;
};

// ─── ProfileMenu ──────────────────────────────────────────────────────────────

interface ProfileMenuProps {
  onOpenChange?: (isOpen: boolean) => void;
}

export const ProfileMenu: FC<ProfileMenuProps> = ({ onOpenChange }) => {
  const {
    currentUser,
    activeUsers,
    isDisabled,
    isSavingPin,
    selectionError,
    userHasPin,
    userNeedsPin,
    selectProfile,
    handleLogout,
    handleLogoutUser,
    openPinSettings,
    clearSelectionError,
  } = useProfileSelection();

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [activeSettingsProfile, setActiveSettingsProfile] =
    useState<User | null>(null);
  const [hoveredProfile, setHoveredProfile] = useState<User | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const toggleSettings = useCallback(
    (next: boolean) => {
      setIsSettingsOpen(next);
      if (!next) {
        clearSelectionError();
        setActiveSettingsProfile(null);
      }
      onOpenChange?.(next);
    },
    [clearSelectionError, onOpenChange],
  );

  useExclusiveNotch("profiles", isSettingsOpen, () => toggleSettings(false));
  useNotchSlot("profiles", {
    isOpen: isSettingsOpen,
    onClose: () => toggleSettings(false),
  });
  useNotchContentHeight(menuRef, "--dyn-profile-h", isSettingsOpen);
  useNotchGhost(isSettingsOpen, menuRef, containerRef);
  useNotchDismiss({
    isOpen: isSettingsOpen,
    insideRefs: [menuRef, containerRef],
    preventEscapeDefault: true,
    onDismiss: () => toggleSettings(false),
  });

  const handleProfileClick = (profile: User) => {
    const isProfileLoggedIn = (activeUsers || []).includes(profile);
    if (isProfileLoggedIn) {
      if (isSettingsOpen && activeSettingsProfile === profile) {
        toggleSettings(false);
      } else {
        setActiveSettingsProfile(profile);
        setIsSettingsOpen(true);
        onOpenChange?.(true);
      }
      return;
    }
    toggleSettings(false);
    selectProfile(profile);
  };

  const targetProfile =
    activeSettingsProfile ||
    currentUser ||
    (activeUsers && activeUsers.length > 0 ? activeUsers[0] : null);

  const handleSettingsClick = () => {
    if (targetProfile) {
      openPinSettings(targetProfile);
    }
    toggleSettings(false);
  };

  const handleLogoutClick = () => {
    if (targetProfile) {
      handleLogoutUser(targetProfile);
    } else {
      handleLogout();
    }
    toggleSettings(false);
  };

  return (
    <div ref={containerRef} className="inline-profiles-container">
      <div
        className="profiles-switcher-row"
        role="group"
        aria-label="Switch profile"
      >
        {([...USER_OPTIONS] as User[]).map((profile) => {
          const isProfileLoggedIn = (activeUsers || []).includes(profile);
          const hasPin = userHasPin(profile);
          const isMenuTarget = isSettingsOpen && targetProfile === profile;

          return (
            <button
              key={profile}
              type="button"
              className={`profile-switcher-btn profile-switcher-btn--${profile.toLowerCase()}${isProfileLoggedIn ? " is-active is-logged-in" : " is-logged-out"}${isMenuTarget ? " is-menu-open" : ""}`}
              onClick={() => handleProfileClick(profile)}
              onMouseEnter={() => setHoveredProfile(profile)}
              onMouseLeave={() =>
                setHoveredProfile((prev) => (prev === profile ? null : prev))
              }
              onFocus={() => setHoveredProfile(profile)}
              onBlur={() =>
                setHoveredProfile((prev) => (prev === profile ? null : prev))
              }
              disabled={isDisabled}
              data-current={currentUser === profile}
              aria-expanded={isProfileLoggedIn ? isMenuTarget : undefined}
              aria-controls={
                isProfileLoggedIn && isMenuTarget
                  ? "profile-settings-menu"
                  : undefined
              }
              data-notch-trigger={isProfileLoggedIn ? "bottom" : undefined}
              data-notch-tip={
                currentUser === profile
                  ? `${profile} · Active`
                  : isProfileLoggedIn
                    ? `${profile} · Options`
                    : `Sign in · ${profile}`
              }
              title={
                currentUser === profile
                  ? `${profile} (active)`
                  : isProfileLoggedIn
                    ? `${profile} options`
                    : `Sign in as ${profile}`
              }
              aria-haspopup={isProfileLoggedIn ? "menu" : undefined}
              aria-label={
                isProfileLoggedIn
                  ? `${profile} (active, click for profile settings & logout)`
                  : hasPin
                    ? `Log in as ${profile} (PIN protected)`
                    : `Log in as ${profile}`
              }
            >
              <div className="profile-switcher-face-wrap">
                <UserAvatar
                  user={profile}
                  happy={isMenuTarget || hoveredProfile === profile}
                />
              </div>
              <span className="profile-switcher-name sr-only">{profile}</span>
              <span className="profile-switcher-label" aria-hidden="true">
                {profile}
              </span>
            </button>
          );
        })}
      </div>

      {isSettingsOpen && targetProfile && (
        <>
          <div
            className="app-header__profile-backdrop"
            onClick={() => toggleSettings(false)}
            aria-hidden="true"
          />
          <div
            ref={menuRef}
            id="profile-settings-menu"
            className="profile-settings-menu"
            role="menu"
            data-notch-panel="profiles"
            aria-label={`${targetProfile} settings`}
          >
            <div className="profile-settings-header">
              <span className="profile-settings-title">{targetProfile}</span>
              <span className="profile-settings-subtitle">Profile Options</span>
            </div>

            <div className="profile-settings-section">
              <button
                type="button"
                role="menuitem"
                className="profile-settings-action-btn"
                onClick={handleSettingsClick}
                disabled={isDisabled || isSavingPin}
              >
                <LockIcon size={14} />
                <span>
                  {userNeedsPin(targetProfile)
                    ? "Finish PIN Setup"
                    : userHasPin(targetProfile)
                      ? "Change Security PIN"
                      : "Set Security PIN"}
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                className="profile-settings-action-btn is-logout"
                onClick={handleLogoutClick}
                disabled={isDisabled}
              >
                <LogoutIcon />
                <span>Log out (Switch to Guest)</span>
              </button>
            </div>
          </div>
        </>
      )}

      {selectionError && (
        <p className="inline-profiles-error" role="alert">
          {selectionError}
        </p>
      )}
    </div>
  );
};

// ─── ProfileChooserModal ──────────────────────────────────────────────────────

interface ProfileChooserModalProps {
  isOpen: boolean;
  onSelect: (user: User) => void;
  onCancel: () => void;
}

const ProfileChooserModal: React.FC<ProfileChooserModalProps> = ({
  isOpen,
  onSelect,
  onCancel,
}) => {
  const { accountTarget: frameTarget, setModalOpen } = useTopFrame();
  const { playClick, playPop } = useAudio();
  const [hoveredProfile, setHoveredProfile] = useState<User | null>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const firstButtonRef = useRef<HTMLButtonElement>(null);

  useExclusiveNotch("profiles", isOpen, onCancel);
  useNotchSlot("profiles", {
    isOpen,
    onClose: onCancel,
  });

  useEffect(() => {
    if (!isOpen) return;
    const opener =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const workspace = document.getElementById("root");
    const wasInert = workspace?.inert ?? false;
    if (workspace && !frameTarget) workspace.inert = true;
    setModalOpen(true);
    const timer = setTimeout(() => firstButtonRef.current?.focus(), 60);
    return () => {
      if (workspace) workspace.inert = wasInert;
      setModalOpen(false);
      clearTimeout(timer);
      window.requestAnimationFrame(() => opener?.focus());
    };
  }, [frameTarget, isOpen, setModalOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        playPop();
        onCancel();
      } else if (e.key === "1") {
        e.preventDefault();
        playClick();
        onSelect("Aaron");
      } else if (e.key === "2") {
        e.preventDefault();
        playClick();
        onSelect("Electra");
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onCancel, onSelect, playClick, playPop]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className={
        frameTarget
          ? "account-corner-pin-sheet account-corner-chooser-sheet"
          : "fixed inset-0 z-[10100] flex items-center justify-center p-4 sm:p-6 bg-black/60 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto"
      }
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          playPop();
          onCancel();
        }
      }}
      role="presentation"
    >
      {frameTarget ? (
        <div
          className="account-pin-shield"
          aria-hidden="true"
          onClick={() => {
            playPop();
            onCancel();
          }}
        />
      ) : null}
      <section
        ref={modalRef}
        className="profile-chooser-dialog pixel-framed-surface w-full max-w-[22rem] my-auto p-5 sm:p-6 rounded-3xl border border-white/15 bg-slate-950/95 shadow-[0_25px_60px_-10px_rgba(0,0,0,0.85),0_0_0_1px_rgba(255,255,255,0.1)] backdrop-blur-2xl animate-in zoom-in-95 duration-200 outline-none max-h-[calc(100dvh-2rem)] overflow-y-auto flex flex-col gap-3.5"
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-chooser-title"
        aria-describedby="profile-chooser-desc"
      >
        <PixelFrameCorners className="pixel-frame-corners--chooser" />
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex flex-col gap-0.5">
            <h2
              id="profile-chooser-title"
              className="m-0 text-[1.05rem] font-extrabold text-slate-50 tracking-[-0.01em]"
            >
              Who&apos;s signing in?
            </h2>
            <p
              id="profile-chooser-desc"
              className="m-0 text-[0.76rem] text-slate-400 leading-snug"
            >
              Pick your profile to unlock member controls
            </p>
          </div>
          <button
            type="button"
            className="profile-chooser-close shrink-0 w-8 h-8 rounded-full border border-transparent bg-slate-800/60 text-slate-400 flex items-center justify-center cursor-pointer transition-all hover:bg-slate-700/80 hover:text-slate-50 hover:scale-105 active:scale-95 focus-visible:ring-2 focus-visible:ring-indigo-500"
            data-tv-close=""
            onClick={() => {
              playPop();
              onCancel();
            }}
            aria-label="Close profile selection"
          >
            <CrossIcon size={16} strokeWidth={2.2} />
          </button>
        </div>

        <div
          className="grid grid-cols-2 gap-2.5 pt-0.5"
          role="group"
          aria-label="Select profile"
        >
          {(["Aaron", "Electra"] as User[]).map((user, idx) => (
            <button
              key={user}
              ref={idx === 0 ? firstButtonRef : undefined}
              type="button"
              {...(idx === 0 ? { "data-tv-autofocus": "" } : {})}
              className={`profile-chooser-card profile-chooser-card--${user.toLowerCase()} flex flex-col items-center justify-center p-3.5 rounded-2xl border border-white/10 bg-slate-900/80 hover:bg-indigo-600/20 hover:border-indigo-500/50 transition-all duration-150 cursor-pointer group hover:-translate-y-0.5 active:scale-95 focus-visible:ring-2 focus-visible:ring-indigo-500 relative`}
              onClick={() => {
                playClick();
                onSelect(user);
              }}
              onMouseEnter={() => setHoveredProfile(user)}
              onMouseLeave={() =>
                setHoveredProfile((prev) => (prev === user ? null : prev))
              }
              onFocus={() => setHoveredProfile(user)}
              onBlur={() =>
                setHoveredProfile((prev) => (prev === user ? null : prev))
              }
              aria-label={`Sign in as ${user}`}
            >
              <kbd className="profile-chooser-card__kbd" aria-hidden="true">
                {idx + 1}
              </kbd>
              <div className="profile-chooser-card__avatar w-12 h-12 rounded-full overflow-hidden mb-1.5 border-2 border-white/10 group-hover:border-indigo-400/60 transition-colors flex items-center justify-center bg-slate-800">
                <UserAvatar user={user} happy={hoveredProfile === user} />
              </div>
              <span className="profile-chooser-card__name text-[0.92rem] font-extrabold text-slate-100 group-hover:text-white">
                {user}
              </span>
              <span className="profile-chooser-card__meta text-[0.68rem] text-slate-400 mt-0.5">
                4-digit PIN
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>,
    frameTarget ?? document.body,
  );
};

// ─── PinDialog State & Component ──────────────────────────────────────────────

const PIN_LENGTH = 4;

type PinFlowMode = "enter" | "set" | "change";

type PinPhase =
  | "enter"
  | "set-new"
  | "set-confirm"
  | "change-current"
  | "change-new"
  | "change-confirm";

interface PinFlowState {
  mode: PinFlowMode;
  phase: PinPhase;
  currentPin: string;
  newPin: string;
  digits: string;
  error: string;
  isShaking: boolean;
}

const phaseForMode = (mode: PinFlowMode): PinPhase => {
  if (mode === "enter") return "enter";
  if (mode === "set") return "set-new";
  return "change-current";
};

const createPinFlowState = (mode: PinFlowMode): PinFlowState => ({
  mode,
  phase: phaseForMode(mode),
  currentPin: "",
  newPin: "",
  digits: "",
  error: "",
  isShaking: false,
});

type PinFlowAction =
  | { type: "reset"; mode: PinFlowMode }
  | { type: "digit"; value: number }
  | { type: "backspace" }
  | { type: "clear-error" }
  | { type: "clear-shake" }
  | { type: "set-error"; message: string }
  | { type: "clear-digits" }
  | { type: "advance-set-new" }
  | { type: "advance-change-current" }
  | { type: "advance-change-new" };

const pinFlowReducer = (
  state: PinFlowState,
  action: PinFlowAction,
): PinFlowState => {
  switch (action.type) {
    case "reset":
      return createPinFlowState(action.mode);
    case "digit":
      if (state.digits.length >= PIN_LENGTH) return state;
      return { ...state, digits: `${state.digits}${action.value}`, error: "" };
    case "backspace":
      return { ...state, digits: state.digits.slice(0, -1), error: "" };
    case "clear-error":
      return { ...state, error: "" };
    case "clear-shake":
      return { ...state, isShaking: false };
    case "set-error":
      return { ...state, error: action.message, isShaking: true };
    case "clear-digits":
      return { ...state, digits: "" };
    case "advance-set-new":
      return {
        ...state,
        phase: "set-confirm",
        newPin: state.digits,
        digits: "",
        error: "",
      };
    case "advance-change-current":
      return {
        ...state,
        phase: "change-new",
        currentPin: state.digits,
        digits: "",
        error: "",
      };
    case "advance-change-new":
      return {
        ...state,
        phase: "change-confirm",
        newPin: state.digits,
        digits: "",
        error: "",
      };
    default:
      return state;
  }
};

const getPinFlowTitle = (
  state: PinFlowState,
  user: string,
  isRequiredSetup: boolean,
): string => {
  switch (state.phase) {
    case "enter":
      return user;
    case "set-new":
      return isRequiredSetup ? `Set ${user}’s PIN` : "Create PIN";
    case "set-confirm":
      return "Confirm PIN";
    case "change-confirm":
      return "Confirm new PIN";
    case "change-current":
      return "Current PIN";
    case "change-new":
      return "New PIN";
    default:
      return "Enter PIN";
  }
};

const getPinFlowSubtitle = (
  state: PinFlowState,
  _user: string,
  isRequiredSetup: boolean,
): string => {
  switch (state.phase) {
    case "enter":
      return "Enter 4-digit PIN";
    case "set-new":
      return isRequiredSetup
        ? "Choose a 4-digit PIN to secure sign-in"
        : "Choose a 4-digit PIN";
    case "set-confirm":
      return "Re-enter your 4-digit PIN";
    case "change-current":
      return "Verify your current 4-digit PIN";
    case "change-new":
      return "Choose a new 4-digit PIN";
    case "change-confirm":
      return "Re-enter your new 4-digit PIN";
    default:
      return "Enter 4-digit PIN";
  }
};

const getPinSubmitLabel = (
  state: PinFlowState,
  isRequiredSetup: boolean,
): string => {
  if (state.phase === "set-confirm" || state.phase === "change-confirm") {
    return isRequiredSetup ? "Save & Sign in" : "Save PIN";
  }
  return "Continue";
};

const KEYPAD_LETTERS: Record<number, string> = {
  1: "",
  2: "ABC",
  3: "DEF",
  4: "GHI",
  5: "JKL",
  6: "MNO",
  7: "PQRS",
  8: "TUV",
  9: "WXYZ",
  0: "",
};

interface PinDialogProps {
  isOpen: boolean;
  user: User;
  mode: PinFlowMode;
  onSubmit: (pin: string, newPin?: string) => Promise<boolean>;
  onCancel: () => void;
  onSwitchUser?: (nextUser: User) => void;
  isLoading?: boolean;
  isRequiredSetup?: boolean;
}

const PinDialog: React.FC<PinDialogProps> = ({
  isOpen,
  user,
  mode,
  onSubmit,
  onCancel,
  onSwitchUser,
  isLoading = false,
  isRequiredSetup = false,
}) => {
  const { accountTarget: frameTarget, setModalOpen } = useTopFrame();
  const formRef = useRef<HTMLFormElement>(null);
  const [flow, dispatch] = useReducer(pinFlowReducer, mode, createPinFlowState);
  const { playKeypad, playError, playClick } = useAudio();

  useExclusiveNotch("profiles", isOpen, () => {
    if (!isLoading) onCancel();
  });
  useNotchSlot("profiles", {
    isOpen,
    onClose: () => {
      if (!isLoading) onCancel();
    },
  });

  useEffect(() => {
    if (!isOpen || !frameTarget) return;
    const opener =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const workspace = document.getElementById("root");
    const wasInert = workspace?.inert ?? false;
    setModalOpen(true);
    return () => {
      if (workspace) workspace.inert = wasInert;
      setModalOpen(false);
      window.requestAnimationFrame(() => opener?.focus());
    };
  }, [isOpen, frameTarget, setModalOpen]);

  useEffect(() => {
    dispatch({ type: "reset", mode });
  }, [isOpen, mode, user]);

  useEffect(() => {
    if (!isOpen) return;
    const id = window.setTimeout(() => {
      const television =
        document.documentElement.classList.contains("is-tv-runtime");
      if (television) {
        formRef.current
          ?.querySelector<HTMLElement>("[data-tv-autofocus]")
          ?.focus();
        return;
      }
      // Focus the (non-input) form container so physical-keyboard and screen
      // reader users land inside the dialog without summoning the soft
      // keyboard or a password manager sheet.
      formRef.current?.focus({ preventScroll: true });
    }, 80);
    return () => window.clearTimeout(id);
  }, [isOpen, flow.phase]);

  useEffect(() => {
    if (!flow.isShaking) return;
    const id = window.setTimeout(() => dispatch({ type: "clear-shake" }), 450);
    return () => window.clearTimeout(id);
  }, [flow.isShaking]);

  const reportError = useCallback(
    (message: string, clearDigits = false) => {
      dispatch({ type: "set-error", message });
      playError();
      if (clearDigits) {
        dispatch({ type: "clear-digits" });
      }
    },
    [playError],
  );

  const appendDigit = useCallback(
    (value: number) => {
      if (flow.digits.length >= PIN_LENGTH || isLoading) return;
      dispatch({ type: "digit", value });
      playKeypad(value);
    },
    [flow.digits.length, isLoading, playKeypad],
  );

  const backspace = useCallback(() => {
    if (flow.digits.length === 0 || isLoading) return;
    dispatch({ type: "backspace" });
    playKeypad("del");
  }, [flow.digits.length, isLoading, playKeypad]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (!isLoading) onCancel();
        return;
      }
      if (
        event.key === "Tab" &&
        formRef.current &&
        isFocusWithin(formRef.current)
      ) {
        if (document.activeElement === formRef.current) {
          const controls = formRef.current.querySelectorAll<HTMLElement>(
            "button:not([disabled])",
          );
          const target = event.shiftKey
            ? controls[controls.length - 1]
            : controls[0];
          if (target) {
            event.preventDefault();
            target.focus();
          }
          return;
        }
        trapFocusOnTab(event, formRef.current);
        return;
      }
      if (
        event.key === "Enter" &&
        !isLoading &&
        flow.mode !== "enter" &&
        !(event.target instanceof HTMLButtonElement)
      ) {
        event.preventDefault();
        formRef.current?.requestSubmit();
        return;
      }
      if (!isLoading) {
        if (event.key >= "0" && event.key <= "9") {
          event.preventDefault();
          appendDigit(Number(event.key));
        } else if (event.key === "Backspace" || event.key === "Delete") {
          event.preventDefault();
          backspace();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isLoading, flow.mode, onCancel, appendDigit, backspace]);

  useEffect(() => {
    if (
      flow.mode !== "enter" ||
      flow.digits.length !== PIN_LENGTH ||
      isLoading
    ) {
      return;
    }
    const id = window.setTimeout(async () => {
      dispatch({ type: "clear-error" });
      try {
        const success = await onSubmit(flow.digits);
        if (!success) {
          reportError("Incorrect PIN. Please try again.", true);
        }
      } catch (submitError) {
        consoleError("PIN submit failed:", submitError);
        reportError(
          getErrorMessage(
            submitError,
            "Unable to verify PIN. Please try again.",
          ),
          true,
        );
      }
    }, 100);
    return () => window.clearTimeout(id);
  }, [flow.digits, flow.mode, isLoading, onSubmit, reportError]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (flow.mode === "enter" || isLoading) return;

    dispatch({ type: "clear-error" });

    try {
      if (flow.phase === "set-new" || flow.phase === "change-new") {
        if (flow.digits.length !== PIN_LENGTH) {
          reportError(`Please enter all ${PIN_LENGTH} digits`);
          return;
        }
        dispatch({
          type:
            flow.phase === "set-new" ? "advance-set-new" : "advance-change-new",
        });
        return;
      }

      if (flow.phase === "set-confirm") {
        if (flow.digits !== flow.newPin) {
          reportError("PINs do not match. Try again.", true);
          return;
        }
        const success = await onSubmit(flow.newPin);
        if (!success) reportError("Unable to save PIN. Please try again.");
        return;
      }

      if (flow.phase === "change-current") {
        if (flow.digits.length !== PIN_LENGTH) {
          reportError(`Please enter ${PIN_LENGTH} digits`);
          return;
        }
        const success = await onSubmit(flow.digits);
        if (!success) {
          reportError("Current PIN is incorrect", true);
          return;
        }
        dispatch({ type: "advance-change-current" });
        return;
      }

      if (flow.phase === "change-confirm") {
        if (flow.digits !== flow.newPin) {
          reportError("PINs do not match. Try again.", true);
          return;
        }
        const success = await onSubmit(flow.currentPin, flow.newPin);
        if (!success) reportError("Unable to update PIN. Please try again.");
      }
    } catch (submitError) {
      consoleError("PIN submit failed:", submitError);
      reportError(
        getErrorMessage(submitError, "Unable to save PIN. Please try again."),
      );
    }
  };

  const handleOverlayClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && !isLoading) {
      onCancel();
    }
  };

  if (!isOpen) return null;

  const title = getPinFlowTitle(flow, user, isRequiredSetup);
  const subtitle = getPinFlowSubtitle(flow, user, isRequiredSetup);
  const submitLabel = getPinSubmitLabel(flow, isRequiredSetup);
  const otherUser: User = user === "Aaron" ? "Electra" : "Aaron";

  const pinState =
    flow.isShaking || flow.error
      ? "error"
      : flow.digits.length === PIN_LENGTH
        ? "complete"
        : flow.digits.length > 0
          ? "typing"
          : "idle";

  return createPortal(
    <div
      className={
        frameTarget
          ? "account-corner-pin-sheet"
          : "fixed inset-0 z-[10100] flex items-center justify-center p-4 sm:p-6 bg-black/60 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto"
      }
      onClick={handleOverlayClick}
      role="presentation"
    >
      {frameTarget ? (
        <div
          className="account-pin-shield"
          aria-hidden="true"
          onClick={() => {
            if (!isLoading) onCancel();
          }}
        />
      ) : null}
      <section
        className="pin-dialog-panel pixel-framed-surface w-full max-w-[22rem] my-auto p-5 sm:p-6 rounded-3xl border border-white/15 bg-slate-950/95 shadow-[0_25px_60px_-10px_rgba(0,0,0,0.85),0_0_0_1px_rgba(255,255,255,0.1)] backdrop-blur-2xl animate-in zoom-in-95 duration-200 outline-none max-h-[calc(100dvh-2rem)] overflow-y-auto"
        data-pin-state={pinState}
        data-pin-user={user.toLowerCase()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pin-dialog-title"
        aria-describedby="pin-dialog-desc"
      >
        <PixelFrameCorners className="pixel-frame-corners--pin" />
        <form
          ref={formRef}
          className="pin-dialog-form w-full flex flex-col gap-3.5 outline-none"
          onSubmit={handleSubmit}
          tabIndex={-1}
          autoComplete="off"
          data-pin-entry="true"
          data-1p-ignore=""
          data-lpignore="true"
        >
          <div className="pin-dialog-header flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="pin-dialog-avatar-wrap shrink-0 w-10 h-10 sm:w-11 sm:h-11 overflow-visible flex items-center justify-center bg-transparent relative"
                data-user={user.toLowerCase()}
                data-pin-state={pinState}
                data-pin-step={flow.digits.length > 0 ? String(flow.digits.length % 2) : "idle"}
              >
                <UserAvatar
                  user={user}
                  happy={!flow.error && flow.digits.length === PIN_LENGTH}
                />
                <span className="pin-dialog-avatar-fx" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              </div>
              <div className="min-w-0 flex flex-col gap-0.5">
                <h2
                  id="pin-dialog-title"
                  className="m-0 text-[1.1rem] font-bold text-slate-50 tracking-[-0.02em] leading-tight whitespace-nowrap overflow-hidden text-ellipsis"
                >
                  {title}
                </h2>
                <p
                  id="pin-dialog-desc"
                  className="m-0 text-[0.78rem] text-slate-400 leading-snug whitespace-nowrap overflow-hidden text-ellipsis"
                >
                  {subtitle}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {flow.mode === "enter" && onSwitchUser ? (
                <button
                  type="button"
                  className="pin-dialog-switch-user px-2.5 h-8 rounded-lg border border-white/15 bg-slate-800/60 text-[0.74rem] font-semibold text-slate-300 flex items-center gap-1 cursor-pointer transition-all hover:bg-slate-700/80 hover:text-slate-50 active:scale-95 whitespace-nowrap"
                  onClick={() => {
                    if (!isLoading) {
                      playClick();
                      onSwitchUser(otherUser);
                    }
                  }}
                  disabled={isLoading}
                  aria-label={`Switch to ${otherUser}`}
                  title={`Switch to ${otherUser}`}
                >
                  <span>{otherUser}</span>
                </button>
              ) : null}
              <button
                type="button"
                className="pin-dialog-close shrink-0 w-8 h-8 rounded-lg border border-transparent bg-slate-800/60 text-slate-400 flex items-center justify-center cursor-pointer transition-all hover:bg-slate-700/80 hover:text-slate-50 hover:border-white/10 hover:scale-105 active:scale-95 focus-visible:ring-2 focus-visible:ring-indigo-500"
                data-tv-close=""
                onClick={onCancel}
                disabled={isLoading}
                aria-label={
                  isRequiredSetup ? "Exit to guest mode" : "Close dialog"
                }
              >
                <CrossIcon size={16} strokeWidth={2.2} />
              </button>
            </div>
          </div>

          <div className="pin-dialog-entry flex flex-col items-center gap-1.5">
            <div
              className={`flex justify-center gap-3 ${flow.isShaking ? "animate-[pinShake_0.45s_cubic-bezier(0.36,0.07,0.19,0.97)_both]" : ""}`}
              role="group"
              aria-label="PIN entry"
              data-pin-slots=""
            >
              <span className="sr-only" role="status" aria-live="polite">
                {flow.digits.length} of {PIN_LENGTH} digits entered
              </span>
              {Array.from({ length: PIN_LENGTH }).map((_, index) => {
                const filled = index < flow.digits.length;
                const active = flow.digits.length === index;
                return (
                  <div
                    key={index}
                    aria-hidden="true"
                    data-filled={filled}
                    data-active={active}
                    data-error={Boolean(flow.error)}
                    className={[
                      "pin-digit-slot",
                      "w-11 h-12 rounded-xl border-[1.5px] border-slate-700 bg-slate-800/60 flex items-center justify-center transition-all duration-200 shadow-inner",
                      filled ? "border-indigo-500/65 bg-indigo-500/20" : "",
                      active
                        ? "border-indigo-500 bg-indigo-500/10 shadow-[0_0_0_3px_rgba(99,102,241,0.25)] -translate-y-[2px]"
                        : "",
                      flow.error
                        ? "border-red-500 bg-red-500/15 shadow-[0_0_0_2px_rgba(239,68,68,0.2)]"
                        : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {filled ? (
                      <span className="w-[0.75rem] h-[0.75rem] rounded-full bg-indigo-500 shadow-[0_0_10px_rgba(99,102,241,1)] animate-in zoom-in duration-150" />
                    ) : null}
                  </div>
                );
              })}
            </div>

            {flow.error ? (
              <div className="flex items-center justify-center gap-1.5 min-h-[1.1rem]">
                <AlertCircleIcon className="text-red-500 shrink-0" size={13} />
                <p
                  className="m-0 text-[0.76rem] font-medium text-red-500 text-center leading-tight"
                  role="alert"
                >
                  {flow.error}
                </p>
              </div>
            ) : (
              <div className="h-[0.2rem]" aria-hidden="true" />
            )}
          </div>

          <div
            className="grid grid-cols-3 gap-2 touch-manipulation"
            role="group"
            aria-label="Keypad"
          >
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, "cancel", 0, "del"].map((num) => {
              if (num === "cancel") {
                return (
                  <button
                    key="cancel"
                    type="button"
                    className="pin-keypad-secondary h-[3.25rem] rounded-xl border border-slate-700 bg-slate-800/75 text-[0.82rem] font-medium text-slate-400 flex flex-col items-center justify-center cursor-pointer select-none transition-all duration-150 shadow-[0_2px_6px_rgba(0,0,0,0.2)] hover:text-slate-50 hover:bg-slate-600/50 hover:border-indigo-500/40 hover:-translate-y-[1px] active:scale-95 focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed"
                    onClick={onCancel}
                    disabled={isLoading}
                    aria-label="Cancel"
                  >
                    Cancel
                  </button>
                );
              }
              if (num === "del") {
                return (
                  <button
                    key="del"
                    type="button"
                    className="pin-keypad-secondary h-[3.25rem] rounded-xl border border-slate-700 bg-slate-800/75 text-slate-400 flex flex-col items-center justify-center cursor-pointer select-none transition-all duration-150 shadow-[0_2px_6px_rgba(0,0,0,0.2)] hover:bg-indigo-500/15 hover:border-indigo-500/40 hover:text-slate-50 hover:-translate-y-[1px] active:scale-95 active:bg-indigo-500/25 focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed"
                    onClick={backspace}
                    aria-label="Delete last digit"
                    disabled={isLoading || flow.digits.length === 0}
                  >
                    <BackspaceIcon size={20} />
                  </button>
                );
              }
              const digit = num as number;
              const letters = KEYPAD_LETTERS[digit];
              return (
                <button
                  key={digit}
                  type="button"
                  className="h-[3.25rem] rounded-xl border border-slate-700 bg-slate-800/75 text-slate-50 flex flex-col items-center justify-center cursor-pointer select-none transition-all duration-150 shadow-[0_2px_6px_rgba(0,0,0,0.2)] hover:bg-indigo-500/15 hover:border-indigo-500/40 hover:-translate-y-[1px] active:scale-95 active:bg-indigo-500/25 focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed"
                  {...(digit === 1 ? { "data-tv-autofocus": "" } : {})}
                  onClick={() => appendDigit(digit)}
                  disabled={isLoading || flow.digits.length >= PIN_LENGTH}
                  aria-label={`${digit} ${letters}`}
                >
                  <span className="text-[1.25rem] font-semibold tabular-nums leading-none">
                    {digit}
                  </span>
                  {letters ? (
                    <span className="text-[0.55rem] font-semibold tracking-[0.1em] text-slate-500 mt-[0.18rem] leading-none">
                      {letters}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {flow.mode !== "enter" ? (
            <div className="mt-1">
              <Button
                type="submit"
                variant="primary"
                size="md"
                fullWidth
                disabled={flow.digits.length !== PIN_LENGTH || isLoading}
                isLoading={isLoading}
                loadingText="Saving…"
              >
                {submitLabel}
              </Button>
            </div>
          ) : null}
        </form>
      </section>
    </div>,
    frameTarget ?? document.body,
  );
};

// ─── ProfilePinPanel ──────────────────────────────────────────────────────────

export const ProfilePinPanel: React.FC = () => {
  const { userNeedsPin } = useProfileSelection();
  const {
    pendingUser,
    pinSettingsUser,
    isChoosingProfile,
    pinMode,
    isVerifying,
    isSavingPin,
    handleChooseProfile,
    cancelChooser,
    handlePinSubmit,
    handlePinSettingsCancel,
    handlePinSettingsSubmit,
    clearPendingUser,
  } = usePinPanel();

  if (isChoosingProfile) {
    return (
      <ProfileChooserModal
        isOpen
        onSelect={handleChooseProfile}
        onCancel={cancelChooser}
      />
    );
  }

  if (pendingUser) {
    return (
      <PinDialog
        key={`enter-${pendingUser}`}
        isOpen
        user={pendingUser}
        mode="enter"
        isLoading={isVerifying}
        onCancel={clearPendingUser}
        onSubmit={handlePinSubmit}
        onSwitchUser={handleChooseProfile}
      />
    );
  }

  if (pinSettingsUser) {
    return (
      <PinDialog
        key={`${pinMode}-${pinSettingsUser}`}
        isOpen
        user={pinSettingsUser}
        mode={pinMode}
        isLoading={isSavingPin}
        onCancel={handlePinSettingsCancel}
        onSubmit={handlePinSettingsSubmit}
        isRequiredSetup={pinMode === "set" && userNeedsPin(pinSettingsUser)}
      />
    );
  }

  return null;
};
