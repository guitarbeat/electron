/* eslint-disable react-refresh/only-export-components */
/**
 * Context & hook compatibility facade.
 *
 * Focused provider/context modules live under `./providers/`:
 * - `ThemeProvider.tsx`
 * - `ToastProvider.tsx`
 * - `UserProvider.tsx`
 * - `ViewportProvider.tsx`
 * - `BentoSlotContext.tsx`
 */

export {
  ThemeContext,
  useTheme,
  useThemeColors,
  type ThemeContextValue,
} from "./providers/ThemeProvider";
export {
  ToastContext,
  ToastViewportContext,
  NavbarToastViewport,
  useToast,
  type ToastContextType,
  type ToastInput,
  type ToastType,
} from "./providers/ToastProvider";
export {
  UserContext,
  useUser,
  useAppSession,
  type UserContextType,
} from "./providers/UserProvider";
export {
  ViewportContext,
  ViewportProvider,
  useViewport,
  type ViewportContextValue,
} from "./providers/ViewportProvider";
export {
  BentoSlotContext,
  useBentoSlot,
  type BentoSlotConfig,
  type BentoSlotContextValue,
  type RegisteredBentoSlotConfig,
} from "./providers/BentoSlotContext";
