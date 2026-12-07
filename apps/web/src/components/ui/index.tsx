/* eslint-disable react-refresh/only-export-components */
/**
 * UI design system barrel.
 *
 * Focused UI modules live alongside this entry point:
 * - `./Primitives.tsx` — Card, Input, Textarea, Button, posters, loaders, framing
 * - `./OverlayDialogs.tsx` — Modal, useModalBase, ConfirmDialog, MinigameModal
 * - `./ProfileControls.tsx` — ProfileMenu, ProfilePinPanel, PIN flow & chooser
 * - `./MediaActions.tsx` — SuggestionCardBase, CardActionButton, Stremio/YouTube links
 * - `./Toast.tsx` — Toast notification
 * - `./ResilientImage.tsx` — ResilientImage, Y2kImage, Y2kPlaceholderGraphic
 * - `./WatchStatusArtwork.tsx` — WatchStatusArtwork
 * - `./WorkspaceSearch.tsx` — Search shell & autocomplete primitives
 * - `./DriftWall.tsx` — Ambient poster drift wall
 * - `./PageFlip.tsx` — Interactive page flip container
 */

export {
  Card,
  Input,
  Textarea,
  Button,
  MediaPoster,
  MediaCardPosterWrap,
  MediaCardWatcherStack,
  CardTiltSheen,
  CardTiltShell,
  CollectionEmptyState,
  MoviesEmptyIllustration,
  SyncBanner,
  WorkspaceFeatureSection,
  WorkspaceFeatureSectionLoading,
  WorkspaceTabFallback,
  OrbitLoader,
  Vignette,
  FrameEffect,
  ViewportFrame,
  Vignette as default,
  type SortOrder,
  type BentoSortChipConfig,
  type BentoStatTileConfig,
  type MagicToggleOption,
  type WorkspaceFeatureSectionProps,
  type WorkspaceTabFallbackProps,
  type VignetteProps,
  type FrameEffectProps,
} from "./Primitives";

export {
  ConfirmDialog,
  MinigameModal,
  Modal,
  useModalBase,
  type ModalProps,
  type UseModalBaseResult,
} from "./OverlayDialogs";

export { ProfileMenu, ProfilePinPanel } from "./ProfileControls";

export {
  SuggestionCardBase,
  CardActionButton,
  StremioButton,
  YoutubeButton,
  type SuggestionCardBaseProps,
  type CardActionButtonProps,
} from "./MediaActions";

export { Toast, type ToastProps } from "./Toast";

export {
  WatchStatusArtwork,
  type WatchArtworkStatus,
} from "./WatchStatusArtwork";

export {
  Y2kPlaceholderGraphic,
  ResilientImage,
  Y2kImage,
  type Y2kPlaceholderGraphicProps,
  type ResilientImageProps,
} from "./ResilientImage";

export {
  interleaveCollectionItems,
  computePosterMatrix,
} from "./uiUtils";

export { DriftWall } from "./DriftWall";
export type { DriftWallProps, DriftWallItem } from "./DriftWall";

export { PageFlip } from "./PageFlip";
export type { PageFlipProps, PageFlipLeaf, PageFlipEase } from "./PageFlip";

export {
  WorkspaceSearchShell,
  WorkspaceSearchActions,
  WorkspaceSearchField,
  WorkspaceAutocompletePanel,
  WorkspaceAutocompleteLoading,
  WorkspaceAutocompleteStatus,
  WorkspaceAutocompleteOption,
  WorkspaceAutocompleteCopy,
  WorkspaceAutocompletePosterImage,
  WorkspaceAutocompletePoster,
  WorkspaceAutocompleteGroup,
  WorkspaceAutocompleteNoMatchPanel,
  SearchFieldLensIcon,
  ClearInputIcon,
  SparkleFilterIcon,
} from "./WorkspaceSearch";
export type {
  WorkspaceSearchShellProps,
  WorkspaceSearchFieldProps,
  WorkspaceAutocompletePanelProps,
  WorkspaceAutocompleteStatusProps,
  WorkspaceAutocompleteOptionProps,
  WorkspaceAutocompleteCopyProps,
  WorkspaceAutocompletePosterProps,
  WorkspaceAutocompleteGroupProps,
  WorkspaceAutocompleteNoMatchPanelProps,
  WorkspaceComboboxConfig,
} from "./WorkspaceSearch";
