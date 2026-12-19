export { EmailSwitch, type EmailSwitchProps } from "./email-switch";
export { EmailSectionCard, type EmailSectionCardProps } from "./email-section-card";
export { EmailStatusBadge, type EmailStatusBadgeProps } from "./email-status-badge";
export {
  EMAIL_HEALTH_STATES,
  healthToneFor,
  healthLabel,
  type EmailHealthState,
  type EmailStatusTone,
} from "./health";
export {
  EmailSegmentedControl,
  type EmailSegmentedControlProps,
  type EmailSegmentOption,
} from "./email-segmented-control";
export { EmailChipInput, type EmailChipInputProps } from "./email-chip-input";
export {
  EmailReadinessTile,
  EmailReadinessGrid,
  type EmailReadinessTileProps,
  type EmailReadinessAction,
} from "./email-readiness-tile";
export {
  EmailProviderTile,
  type EmailProviderTileProps,
  type EmailProviderKey,
} from "./email-provider-tile";
export { EmailBadgeCount, type EmailBadgeCountProps } from "./email-badge-count";
export { nextSegmentIndex, type SegmentDirection } from "./segment-keyboard";
export { EMAIL_DIALOG_CLOSE_BUTTON } from "./email-dialog-close";
export { addTag, addTags, dedupeTags, hasTag, normalizeTag, removeLastTag, removeTagAt } from "./chip-input-logic";
