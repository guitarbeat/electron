/* eslint-disable react-refresh/only-export-components */
/**
 * App providers compatibility facade.
 *
 * Focused providers live under `./providers/`:
 * - `ThemeProvider.tsx`
 * - `ToastProvider.tsx`
 * - `UserProvider.tsx`
 * - `PwaInstallProvider.tsx`
 * - `ProfilePinProvider.tsx`
 * - `AppProviders.tsx`
 */

export { ThemeProvider } from "./providers/ThemeProvider";
export { ToastProvider } from "./providers/ToastProvider";
export { UserProvider } from "./providers/UserProvider";
export {
  PwaInstallProvider,
  usePwaInstall,
  type PwaInstallContextValue,
} from "./providers/PwaInstallProvider";
export {
  ProfilePinProvider,
  useProfileSelection,
  usePinPanel,
  type PinPanelContextValue,
  type ProfileSelectionContextValue,
} from "./providers/ProfilePinProvider";
export { AppProviders, type AppProvidersProps } from "./providers/AppProviders";
