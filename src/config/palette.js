/**
 * palette.js — Color palette, character customization slots, and shop catalog
 * for PIXEL SQUID (includes green, pink, black, white, gold, blue, purple,
 * red, orange, yellow, cyan).
 */

export const COLORS = {
  GREEN: '#00B86B',
  PINK: '#FF2D7A',
  BLACK: '#0B0E14',
  WHITE: '#FFFFFF',
  GOLD: '#FFB800',
  BLUE: '#3F8EFF',
  PURPLE: '#9B4DFF',
  RED: '#E63946',
  ORANGE: '#FF8C42',
  YELLOW: '#FFD700',
  CYAN: '#00E5FF',
};

export const HAIR_STYLES = ['none', 'short', 'long', 'spiky', 'afro', 'bald'];
export const MASK_TYPES = [null, 'triangle', 'circle', 'square'];
export const ACCESSORY_TYPES = ['none', 'hat', 'glasses', 'backpack', 'crown'];
export const JACKET_TYPES = ['none', 'vest', 'hoodie', 'bomber', 'gold_trim'];
export const FACING_DIRECTIONS = ['down', 'up', 'left', 'right'];

export const PALETTE = {
  bodyColors: [
    { hex: '#00B86B', label: 'Emerald Suit' },
    { hex: '#FF2D7A', label: 'Pink Guard' },
    { hex: '#3F8EFF', label: 'Arena Blue' },
    { hex: '#9B4DFF', label: 'Front Violet', shopId: 'suit_purple' },
    { hex: '#FFB800', label: 'Gold Track', shopId: 'suit_gold' },
    { hex: '#E63946', label: 'Signal Red' },
    { hex: '#FF8C42', label: 'Solar Orange' },
    { hex: '#0B0E14', label: 'Shadow Black' },
  ],
  skinTones: [
    { hex: '#FDE2C8', label: 'Porcelain' },
    { hex: '#F5C6A0', label: 'Warm Peach' },
    { hex: '#C68642', label: 'Bronze' },
    { hex: '#6B3E26', label: 'Deep Umber' },
  ],
  hairColors: [
    { hex: '#2B1B0E', label: 'Espresso' },
    { hex: '#0B0E14', label: 'Jet Black' },
    { hex: '#FF8C42', label: 'Copper Orange' },
    { hex: '#FFD700', label: 'Solar Blonde' },
    { hex: '#FF2D7A', label: 'Neon Pink' },
    { hex: '#00E5FF', label: 'Cyber Cyan' },
  ],
  shoes: [
    { hex: '#FFFFFF', label: 'White' },
    { hex: '#0B0E14', label: 'Obsidian' },
    { hex: '#00B86B', label: 'Emerald' },
    { hex: '#FF2D7A', label: 'Pink' },
    { hex: '#FFB800', label: 'Gold', shopId: 'shoes_gold' },
  ],
  trails: [
    { hex: '#FFD700', label: 'Gold' },
    { hex: '#00B86B', label: 'Emerald' },
    { hex: '#FF2D7A', label: 'Hot Pink' },
    { hex: '#00E5FF', label: 'Ion Cyan', shopId: 'trail_cyan' },
    { hex: '#9B4DFF', label: 'Violet' },
    { hex: '#FFFFFF', label: 'White' },
  ],
};

export const DEFAULT_CHARACTER = {
  bodyColor: '#00B86B',
  skinTone: '#F5C6A0',
  hairStyle: 'short',
  hairColor: '#2B1B0E',
  number: 42,
  numberCode: null,
  plateStyle: 'plain',
  shoes: '#FFFFFF',
  mask: null,
  accessory: 'none',
  jacket: 'none',
  trail: '#FFD700',
};

// Shop catalog items priced strictly in Telegram Stars (XTR)
// Colors: 15–30 Stars · Trails: 20 Stars · Accessories: 40–60 Stars
export const SHOP_ITEMS = [
  {
    id: 'trail_cyan',
    title: 'Ion Cyan Trail',
    desc: 'Electric #00E5FF sprint wake',
    price: 20,
    priceStars: 20,
    slot: 'trail',
    value: '#00E5FF',
    category: 'trail',
  },
  {
    id: 'suit_purple',
    title: 'Front Violet Suit',
    desc: 'Royal #9B4DFF tracksuit',
    price: 15,
    priceStars: 15,
    slot: 'bodyColor',
    value: '#9B4DFF',
    category: 'color',
  },
  {
    id: 'shoes_gold',
    title: 'Gold Runner Kicks',
    desc: 'Championship #FFB800 shoes',
    price: 20,
    priceStars: 20,
    slot: 'shoes',
    value: '#FFB800',
    category: 'color',
  },
  {
    id: 'suit_gold',
    title: 'Champion Gold Suit',
    desc: 'Prestigious #FFB800 tracksuit',
    price: 30,
    priceStars: 30,
    slot: 'bodyColor',
    value: '#FFB800',
    category: 'color',
  },
  {
    id: 'acc_glasses',
    title: 'Cyber Visor Glasses',
    desc: 'Crisp cyan pixel shades',
    price: 40,
    priceStars: 40,
    slot: 'accessory',
    value: 'glasses',
    category: 'accessory',
  },
  {
    id: 'mask_square',
    title: 'Pink Guard Square Mask',
    desc: 'Commander square Pink Guard hood',
    price: 50,
    priceStars: 50,
    slot: 'mask',
    value: 'square',
    category: 'accessory',
  },
  {
    id: 'acc_crown',
    title: 'Season Winner Crown',
    desc: 'Solid gold champion crown',
    price: 60,
    priceStars: 60,
    slot: 'accessory',
    value: 'crown',
    category: 'accessory',
  },
];
