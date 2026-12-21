export type McUiKind =
  | 'bossBar'
  | 'chat'
  | 'sign'
  | 'hotbar'
  | 'serverList'
  | 'deathScreen'
  | 'inventory'
  | 'customScreen';

export type BossBarColor = 'red' | 'pink' | 'blue' | 'green' | 'yellow' | 'purple' | 'white';
export type BossBarStyle = 'solid' | 'notched_6' | 'notched_10' | 'notched_12' | 'notched_20';
export type McTextFont = 'minecraft' | 'minecraftia' | 'seven' | 'five' | 'geist';

/** Optional per-scene canvas overrides. Null keeps the scene's automatic size. */
export interface CanvasSizeOverrides {
  customWidth: number | null;
  customHeight: number | null;
}

export interface BossBarConfig extends CanvasSizeOverrides {
  title: string;
  titleColor: string;
  color: BossBarColor;
  style: BossBarStyle;
  progress: number;
  textScale: number;
  shadow: boolean;
}

export interface ChatMessage {
  id: string;
  text: string;
  color: string;
}

export interface ChatConfig extends CanvasSizeOverrides {
  messages: ChatMessage[];
  backgroundOpacity: number;
  textScale: number;
  shadow: boolean;
}

export interface SignConfig extends CanvasSizeOverrides {
  wood: string;
  lines: [string, string, string, string];
  textColor: string;
  shadow: boolean;
}

export interface McItemSlot {
  item: string | null;
  count: number;
}

export interface HotbarConfig extends CanvasSizeOverrides {
  slots: McItemSlot[];
  selectedSlot: number;
  showHearts: boolean;
  health: number;
  showFood: boolean;
  food: number;
  showArmor: boolean;
  armor: number;
  /** Custom uploaded armor pip. Null uses the active texture pack's armor sprites. */
  armorIconSrc: string | null;
  showXp: boolean;
  xpLevel: number;
  xpProgress: number;
  hardcore: boolean;
}

export interface ServerListEntry {
  id: string;
  name: string;
  motd1: string;
  motd2: string;
  iconSrc: string;
  players: string;
  maxPlayers: string;
  ping: number;
  version: string;
}

export interface ServerListConfig extends CanvasSizeOverrides {
  entries: ServerListEntry[];
  panelOpacity: number;
  showBackground: boolean;
  backgroundSrc: string | null;
  tintColor: string;
  tintOpacity: number;
}

export interface DeathScreenConfig extends CanvasSizeOverrides {
  title: string;
  titleScale: number;
  subtitle: string;
  score: string;
  titleColor: string;
  button1: string;
  button2: string;
  showButtons: boolean;
  buttonTextColor: string;
  showBackground: boolean;
  backgroundSrc: string | null;
  tintColor: string;
  tintOpacity: number;
}

export interface InventoryConfig extends CanvasSizeOverrides {
  slots: Record<string, McItemSlot>;
  /** Custom uploaded skin (data/blob URL). Null uses the default Steve/Alex skin. */
  skinSrc: string | null;
  slim: boolean;
  /** Look target on the 176x166 inventory canvas (vanilla center is 50.5, 43). */
  anchorX: number;
  anchorY: number;
  /** Adds the enchantment glint shimmer to worn armor. */
  enchantGlint: boolean;
  /** Glint strength, 0-100. */
  glintIntensity: number;
  /** Glint tint colour (hex). */
  glintColor: string;
}

export type CustomScreenTemplate =
  | 'mainMenu'
  | 'pauseMenu'
  | 'options'
  | 'videoSettings'
  | 'controls'
  | 'selectWorld'
  | 'multiplayer'
  | 'advancements'
  | 'loading'
  | 'disconnected'
  | 'blank';

export type CustomScreenLayout = 'menu' | 'grid' | 'list' | 'message';

export interface CustomScreenButton {
  id: string;
  label: string;
  fullWidth: boolean;
}

export interface CustomScreenConfig extends CanvasSizeOverrides {
  template: CustomScreenTemplate;
  title: string;
  showTitle: boolean;
  titleScale: number;
  titleColor: string;
  subtitle: string;
  textColor: string;
  buttonTextColor: string;
  splashText: string;
  showSplash: boolean;
  footerLeft: string;
  footerRight: string;
  showFooter: boolean;
  buttons: CustomScreenButton[];
  iconSrc: string | null;
  showIcon: boolean;
  showBackground: boolean;
  backgroundSrc: string | null;
  tintColor: string;
  tintOpacity: number;
}

export interface McUiConfigs {
  font: McTextFont;
  bossBar: BossBarConfig;
  chat: ChatConfig;
  sign: SignConfig;
  hotbar: HotbarConfig;
  serverList: ServerListConfig;
  deathScreen: DeathScreenConfig;
  inventory: InventoryConfig;
  customScreen: CustomScreenConfig;
}
