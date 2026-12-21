import { DEFAULT_SERVER_ICON, defaultItemSlot } from './assets';
import { createCustomScreenConfig } from './screenTemplates';
import type {
  BossBarConfig,
  ChatConfig,
  DeathScreenConfig,
  HotbarConfig,
  InventoryConfig,
  McItemSlot,
  McUiConfigs,
  ServerListConfig,
  SignConfig,
} from './types';

const ITEM = (name: string) => `/mc-ui/items/${name}.png`;

const slot = (item: string | null = null, count = 1): McItemSlot => ({ item, count });

function defaultHotbarSlots(): McItemSlot[] {
  return [
    slot(ITEM('diamond_sword')),
    slot(ITEM('diamond_pickaxe')),
    slot(ITEM('bow')),
    slot(ITEM('golden_apple'), 8),
    slot(ITEM('cooked_beef'), 32),
    slot(ITEM('ender_pearl'), 12),
    slot(ITEM('torch'), 64),
    slot(ITEM('oak_planks'), 64),
    slot(ITEM('water_bucket')),
  ];
}

const defaultBossBar: BossBarConfig = {
  title: 'Ender Dragon',
  titleColor: '#FFFFFF',
  color: 'red',
  style: 'solid',
  progress: 100,
  textScale: 1,
  shadow: true,
  customWidth: null,
  customHeight: null,
};

const defaultChat: ChatConfig = {
  messages: [
    { id: 'msg-1', text: '&eWelcome to Renderdragon!', color: '#FFFFFF' },
    { id: 'msg-2', text: '<Steve> &aThis chat was made with &b&lRenderdragon', color: '#FFFFFF' },
    { id: 'msg-3', text: '&7Join the community: &fdiscord.renderdragon.org', color: '#FFFFFF' },
  ],
  backgroundOpacity: 50,
  textScale: 1,
  shadow: true,
  customWidth: null,
  customHeight: null,
};

const defaultSign: SignConfig = {
  wood: 'oak',
  lines: ['Welcome to', 'Renderdragon', 'Free tools', 'for creators'],
  textColor: '#000000',
  shadow: false,
  customWidth: null,
  customHeight: null,
};

const defaultHotbar: HotbarConfig = {
  slots: defaultHotbarSlots(),
  selectedSlot: 1,
  showHearts: false,
  health: 20,
  showFood: false,
  food: 20,
  showArmor: true,
  armor: 20,
  armorIconSrc: null,
  showXp: true,
  xpLevel: 27,
  xpProgress: 64,
  hardcore: false,
  customWidth: null,
  customHeight: null,
};

const defaultServerList: ServerListConfig = {
  entries: [
    {
      id: 'server-1',
      name: '&aRenderdragon &7SMP',
      motd1: '&fFree assets for &bMinecraft &fcreators',
      motd2: '&7discord.renderdragon.org',
      iconSrc: DEFAULT_SERVER_ICON,
      players: '42',
      maxPlayers: '100',
      ping: 5,
      version: '26.3',
    },
    {
      id: 'server-2',
      name: '&bCreative Build &7SMP',
      motd1: '&fBuild anything with friends',
      motd2: '&7creative.example.com',
      iconSrc: ITEM('grass_block'),
      players: '128',
      maxPlayers: '250',
      ping: 4,
      version: '26.3',
    },
    {
      id: 'server-3',
      name: '&6PvP Arena',
      motd1: '&cRanked duels and weekend events',
      motd2: '&7pvp.example.com',
      iconSrc: ITEM('diamond_sword'),
      players: '0',
      maxPlayers: '0',
      ping: 0,
      version: '1.21.11',
    },
  ],
  panelOpacity: 50,
  showBackground: true,
  backgroundSrc: null,
  tintColor: '#000000',
  tintOpacity: 25,
  customWidth: null,
  customHeight: null,
};

const defaultDeathScreen: DeathScreenConfig = {
  title: 'You Died!',
  titleScale: 2,
  subtitle: '',
  score: 'Score: 0',
  titleColor: '#FFFFFF',
  button1: 'Respawn',
  button2: 'Title Screen',
  showButtons: true,
  buttonTextColor: '#FFFFFF',
  showBackground: false,
  backgroundSrc: null,
  tintColor: '#6B0000',
  tintOpacity: 35,
  customWidth: null,
  customHeight: null,
};

const defaultInventorySlots: Record<string, McItemSlot> = {
  armor0: slot(ITEM('diamond_helmet')),
  armor1: slot(ITEM('diamond_chestplate')),
  armor2: slot(ITEM('diamond_leggings')),
  armor3: slot(ITEM('diamond_boots')),
  offhand: slot(ITEM('iron_sword')),
  inv0: slot(ITEM('diamond_sword')),
  inv1: slot(ITEM('diamond_pickaxe')),
  inv2: slot(ITEM('bow')),
  inv3: slot(ITEM('golden_apple'), 8),
  inv4: slot(ITEM('cooked_beef'), 32),
  inv5: slot(ITEM('ender_pearl'), 12),
  inv6: slot(ITEM('torch'), 64),
  inv7: slot(ITEM('oak_planks'), 64),
  inv8: slot(ITEM('water_bucket')),
  inv9: slot(ITEM('diamond'), 64),
  inv10: slot(ITEM('iron_ingot'), 32),
  inv11: slot(ITEM('gold_ingot'), 16),
  inv12: slot(ITEM('emerald'), 24),
  inv13: slot(ITEM('redstone'), 64),
  inv14: slot(ITEM('ender_eye'), 6),
  inv15: slot(ITEM('blaze_rod'), 10),
  inv16: slot(ITEM('netherite_ingot'), 4),
  inv17: slot(ITEM('totem_of_undying')),
  inv18: slot(ITEM('tnt'), 12),
  inv19: slot(ITEM('obsidian'), 32),
  inv20: slot(ITEM('stone'), 64),
  inv21: slot(ITEM('dirt'), 64),
  inv22: slot(ITEM('grass_block'), 32),
  inv23: slot(ITEM('oak_sapling'), 8),
  inv24: slot(ITEM('bread'), 16),
  inv25: slot(ITEM('potion')),
  inv26: slot(ITEM('crafting_table')),
  hotbar0: slot(ITEM('diamond_sword')),
  hotbar1: slot(ITEM('diamond_pickaxe')),
  hotbar2: slot(ITEM('bow')),
  hotbar3: slot(ITEM('golden_apple'), 8),
  hotbar4: slot(ITEM('cooked_beef'), 32),
  hotbar5: slot(ITEM('ender_pearl'), 12),
  hotbar6: slot(ITEM('torch'), 64),
  hotbar7: slot(ITEM('oak_planks'), 64),
  hotbar8: slot(ITEM('water_bucket')),
};

const defaultInventory: InventoryConfig = {
  slots: defaultInventorySlots,
  skinSrc: null,
  slim: false,
  anchorX: 50.5,
  anchorY: 43,
  enchantGlint: false,
  glintIntensity: 70,
  glintColor: '#C9A0FF',
  customWidth: null,
  customHeight: null,
};

export const DEFAULT_MC_UI_CONFIGS: McUiConfigs = {
  font: 'minecraft',
  bossBar: defaultBossBar,
  chat: defaultChat,
  sign: defaultSign,
  hotbar: defaultHotbar,
  serverList: defaultServerList,
  deathScreen: defaultDeathScreen,
  inventory: defaultInventory,
  customScreen: createCustomScreenConfig('mainMenu'),
};

export const EMPTY_ITEM_SLOT = defaultItemSlot;

/** Common items shown first in the picker before the user searches. */
export const POPULAR_ITEM_IDS = [
  'diamond_sword',
  'diamond_pickaxe',
  'diamond_axe',
  'diamond_shovel',
  'diamond_helmet',
  'diamond_chestplate',
  'diamond_leggings',
  'diamond_boots',
  'diamond',
  'iron_ingot',
  'gold_ingot',
  'emerald',
  'netherite_ingot',
  'netherite_sword',
  'golden_apple',
  'enchanted_golden_apple',
  'cooked_beef',
  'bread',
  'ender_pearl',
  'ender_eye',
  'blaze_rod',
  'nether_star',
  'totem_of_undying',
  'iron_sword',
  'bow',
  'arrow',
  'tnt',
  'torch',
  'water_bucket',
  'lava_bucket',
  'potion',
  'elytra',
  'trident',
  'mace',
  'oak_planks',
  'stone',
  'dirt',
  'grass_block',
  'obsidian',
  'crafting_table',
];

export const ALL_POPULAR_KEYS = new Set(POPULAR_ITEM_IDS);
