import { CUSTOM_SCREEN_ICON } from './assets';
import type {
  CustomScreenButton,
  CustomScreenConfig,
  CustomScreenLayout,
  CustomScreenTemplate,
} from './types';

export interface CustomScreenTemplateDef {
  id: CustomScreenTemplate;
  label: string;
  hint: string;
  layout: CustomScreenLayout;
  title: string;
  subtitle: string;
  splashText: string;
  showSplash: boolean;
  footerLeft: string;
  footerRight: string;
  showFooter: boolean;
  titleScale: number;
  tintOpacity: number;
  buttons: { label: string; fullWidth?: boolean }[];
}

export const CUSTOM_SCREEN_TEMPLATES: CustomScreenTemplateDef[] = [
  {
    id: 'mainMenu',
    label: 'Main menu',
    hint: 'The title screen with splash text, menu buttons and footer.',
    layout: 'menu',
    title: 'Minecraft',
    subtitle: '',
    splashText: 'Also try Renderdragon!',
    showSplash: true,
    footerLeft: 'Minecraft 26.3',
    footerRight: 'Copyright Mojang AB',
    showFooter: true,
    titleScale: 3,
    tintOpacity: 55,
    buttons: [
      { label: 'Singleplayer' },
      { label: 'Multiplayer' },
      { label: 'Minecraft Realms' },
      { label: 'Options...' },
      { label: '&cQuit Game' },
    ],
  },
  {
    id: 'pauseMenu',
    label: 'Pause menu',
    hint: 'The in-game game menu with a single column of buttons.',
    layout: 'menu',
    title: 'Game Menu',
    subtitle: '',
    splashText: '',
    showSplash: false,
    footerLeft: '',
    footerRight: '',
    showFooter: false,
    titleScale: 1,
    tintOpacity: 50,
    buttons: [
      { label: 'Back to Game' },
      { label: 'Advancements' },
      { label: 'Statistics' },
      { label: 'Options...' },
      { label: 'Report Bugs' },
      { label: 'Save and Quit to Title' },
    ],
  },
  {
    id: 'options',
    label: 'Options',
    hint: 'A two-column options menu with sliders and a Done button.',
    layout: 'grid',
    title: 'Options',
    subtitle: '',
    splashText: '',
    showSplash: false,
    footerLeft: '',
    footerRight: '',
    showFooter: false,
    titleScale: 1,
    tintOpacity: 55,
    buttons: [
      { label: 'FOV: 90' },
      { label: 'Difficulty: Normal' },
      { label: 'Music: 100%' },
      { label: 'Sound: 100%' },
      { label: 'Graphics: Fancy' },
      { label: 'Render Distance: 12' },
      { label: 'VSync: On' },
      { label: 'Fullscreen: Off' },
      { label: 'Done', fullWidth: true },
    ],
  },
  {
    id: 'videoSettings',
    label: 'Video settings',
    hint: 'A two-column video settings menu.',
    layout: 'grid',
    title: 'Video Settings',
    subtitle: '',
    splashText: '',
    showSplash: false,
    footerLeft: '',
    footerRight: '',
    showFooter: false,
    titleScale: 1,
    tintOpacity: 55,
    buttons: [
      { label: 'Graphics: Fancy' },
      { label: 'Render Distance: 12' },
      { label: 'Smooth Lighting: Maximum' },
      { label: 'GUI Scale: Auto' },
      { label: 'Fullscreen: Off' },
      { label: 'VSync: On' },
      { label: 'Mipmap Levels: 4' },
      { label: 'Entity Shadows: On' },
      { label: 'Done', fullWidth: true },
    ],
  },
  {
    id: 'controls',
    label: 'Controls',
    hint: 'A two-column key bindings screen.',
    layout: 'grid',
    title: 'Key Binds',
    subtitle: '',
    splashText: '',
    showSplash: false,
    footerLeft: '',
    footerRight: '',
    showFooter: false,
    titleScale: 1,
    tintOpacity: 55,
    buttons: [
      { label: 'Attack: Left Button' },
      { label: 'Use Item: Right Button' },
      { label: 'Inventory: E' },
      { label: 'Jump: Space' },
      { label: 'Sneak: Left Shift' },
      { label: 'Sprint: Left Ctrl' },
      { label: 'Open Chat: T' },
      { label: 'Drop Item: Q' },
      { label: 'Done', fullWidth: true },
    ],
  },
  {
    id: 'selectWorld',
    label: 'Select world',
    hint: 'A world list screen with stacked rows.',
    layout: 'list',
    title: 'Select World',
    subtitle: '',
    splashText: '',
    showSplash: false,
    footerLeft: '',
    footerRight: '',
    showFooter: false,
    titleScale: 1,
    tintOpacity: 55,
    buttons: [
      { label: '&aMy World' },
      { label: '&bCreative Test World' },
      { label: '&6Hardcore Run' },
      { label: 'Create New World' },
      { label: 'Cancel' },
    ],
  },
  {
    id: 'multiplayer',
    label: 'Multiplayer',
    hint: 'A server list style screen with stacked server rows.',
    layout: 'list',
    title: 'Play Multiplayer',
    subtitle: '',
    splashText: '',
    showSplash: false,
    footerLeft: '',
    footerRight: '',
    showFooter: false,
    titleScale: 1,
    tintOpacity: 55,
    buttons: [
      { label: '&aRenderdragon &7SMP       &742/100' },
      { label: '&bCreative Build &7SMP       &7128/250' },
      { label: '&6PvP Arena       &70/0' },
      { label: 'Join Server' },
      { label: 'Add Server' },
      { label: 'Cancel' },
    ],
  },
  {
    id: 'advancements',
    label: 'Advancements',
    hint: 'An advancements screen with category rows.',
    layout: 'list',
    title: 'Advancements',
    subtitle: '',
    splashText: '',
    showSplash: false,
    footerLeft: '',
    footerRight: '',
    showFooter: false,
    titleScale: 1,
    tintOpacity: 55,
    buttons: [
      { label: 'Minecraft' },
      { label: 'Nether' },
      { label: 'The End' },
      { label: 'Adventure' },
      { label: 'Husbandry' },
      { label: 'Done' },
    ],
  },
  {
    id: 'loading',
    label: 'Loading world',
    hint: 'A centered loading message over the menu background.',
    layout: 'message',
    title: 'Loading world...',
    subtitle: 'Building terrain',
    splashText: '',
    showSplash: false,
    footerLeft: '',
    footerRight: '',
    showFooter: false,
    titleScale: 1,
    tintOpacity: 55,
    buttons: [],
  },
  {
    id: 'disconnected',
    label: 'Disconnected',
    hint: 'A connection lost message with recovery buttons.',
    layout: 'message',
    title: 'Connection Lost',
    subtitle: 'Connection timed out',
    splashText: '',
    showSplash: false,
    footerLeft: '',
    footerRight: '',
    showFooter: false,
    titleScale: 1,
    tintOpacity: 55,
    buttons: [
      { label: 'Back to Title Screen' },
      { label: 'Reconnect' },
    ],
  },
  {
    id: 'blank',
    label: 'Blank screen',
    hint: 'An empty menu screen for your own layout.',
    layout: 'menu',
    title: 'Custom Screen',
    subtitle: '',
    splashText: '',
    showSplash: false,
    footerLeft: '',
    footerRight: '',
    showFooter: false,
    titleScale: 2,
    tintOpacity: 55,
    buttons: [
      { label: 'Button 1' },
      { label: 'Button 2' },
    ],
  },
];

const TEMPLATE_MAP = new Map(CUSTOM_SCREEN_TEMPLATES.map((def) => [def.id, def]));

export function getCustomScreenTemplate(id: CustomScreenTemplate): CustomScreenTemplateDef {
  return TEMPLATE_MAP.get(id) ?? CUSTOM_SCREEN_TEMPLATES[0];
}

export function getCustomScreenLayout(id: CustomScreenTemplate): CustomScreenLayout {
  return getCustomScreenTemplate(id).layout;
}

export function createCustomScreenConfig(template: CustomScreenTemplate): CustomScreenConfig {
  const def = getCustomScreenTemplate(template);
  const buttons: CustomScreenButton[] = def.buttons.map((button, index) => ({
    id: `screen-btn-${index + 1}`,
    label: button.label,
    fullWidth: Boolean(button.fullWidth),
  }));
  return {
    template: def.id,
    title: def.title,
    showTitle: true,
    titleScale: def.titleScale,
    titleColor: '#FFFFFF',
    subtitle: def.subtitle,
    textColor: '#FFFFFF',
    buttonTextColor: '#FFFFFF',
    splashText: def.splashText,
    showSplash: def.showSplash,
    footerLeft: def.footerLeft,
    footerRight: def.footerRight,
    showFooter: def.showFooter,
    buttons,
    iconSrc: CUSTOM_SCREEN_ICON,
    showIcon: false,
    showBackground: true,
    backgroundSrc: null,
    tintColor: '#000000',
    tintOpacity: def.tintOpacity,
    customWidth: null,
    customHeight: null,
  };
}

/** Switch template content while keeping the custom background, icon and canvas size. */
export function applyCustomScreenTemplate(
  current: CustomScreenConfig,
  template: CustomScreenTemplate,
): CustomScreenConfig {
  const preset = createCustomScreenConfig(template);
  return {
    ...preset,
    backgroundSrc: current.backgroundSrc,
    showBackground: current.showBackground,
    tintColor: current.tintColor,
    tintOpacity: current.tintOpacity,
    iconSrc: current.iconSrc,
    showIcon: current.showIcon,
    customWidth: current.customWidth,
    customHeight: current.customHeight,
  };
}
