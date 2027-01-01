/**
 * PixelIcons.js — Crisp 16x16 inline SVG pixel-art icon library.
 * Every icon is composed strictly of integer <rect> pixels with
 * shape-rendering="crispEdges" and zero smooth curves or blur filters.
 */

const ICON_GRIDS = {
  play: {
    size: 16,
    rects: [
      [3, 1, 2, 14, '#000000'],
      [5, 2, 2, 12, '#000000'],
      [7, 3, 2, 10, '#000000'],
      [9, 5, 2, 6, '#000000'],
      [11, 6, 2, 4, '#000000'],
      [4, 2, 2, 12, 'CURRENT'],
      [6, 3, 2, 10, 'CURRENT'],
      [8, 4, 2, 8, 'CURRENT'],
      [10, 6, 2, 4, 'CURRENT'],
      [12, 7, 1, 2, 'CURRENT'],
      [4, 2, 2, 2, '#FFFFFF'],
    ],
  },
  customize: {
    size: 16,
    rects: [
      [3, 2, 10, 12, '#000000'],
      [2, 4, 12, 8, '#000000'],
      [4, 3, 8, 10, '#E8C39E'],
      [3, 5, 10, 6, '#E8C39E'],
      [5, 5, 2, 2, '#FF2D7A'],
      [9, 5, 2, 2, '#00B86B'],
      [5, 8, 2, 2, '#FFB800'],
      [9, 9, 2, 2, '#0B0E14'],
    ],
  },
  shop: {
    size: 16,
    rects: [
      [1, 2, 3, 2, 'CURRENT'],
      [3, 4, 11, 2, 'CURRENT'],
      [4, 6, 9, 4, 'CURRENT'],
      [5, 10, 7, 1, 'CURRENT'],
      [5, 5, 7, 2, '#FFFFFF'],
      [5, 12, 2, 2, 'CURRENT'],
      [10, 12, 2, 2, 'CURRENT'],
      [5, 14, 2, 1, '#000000'],
      [10, 14, 2, 1, '#000000'],
    ],
  },
  leaderboard: {
    size: 16,
    rects: [
      [4, 2, 8, 6, 'CURRENT'],
      [2, 3, 2, 3, 'CURRENT'],
      [12, 3, 2, 3, 'CURRENT'],
      [5, 3, 2, 3, '#FFFFFF'],
      [7, 8, 2, 3, 'CURRENT'],
      [5, 11, 6, 2, 'CURRENT'],
      [4, 13, 8, 2, '#000000'],
      [4, 12, 8, 1, 'CURRENT'],
    ],
  },
  trophy: {
    size: 16,
    rects: [
      [4, 2, 8, 6, 'CURRENT'],
      [2, 3, 2, 3, 'CURRENT'],
      [12, 3, 2, 3, 'CURRENT'],
      [5, 3, 2, 2, '#FFFFFF'],
      [7, 8, 2, 3, 'CURRENT'],
      [5, 11, 6, 2, 'CURRENT'],
      [4, 13, 8, 2, '#000000'],
      [4, 12, 8, 1, 'CURRENT'],
    ],
  },
  profile: {
    size: 16,
    rects: [
      [5, 2, 6, 5, '#000000'],
      [6, 3, 4, 4, 'CURRENT'],
      [3, 8, 10, 6, '#000000'],
      [4, 9, 8, 4, 'CURRENT'],
      [6, 3, 2, 1, '#FFFFFF'],
      [5, 9, 6, 1, '#FFFFFF'],
    ],
  },
  coin: {
    size: 16,
    rects: [
      [4, 1, 8, 14, '#000000'],
      [2, 3, 12, 10, '#000000'],
      [1, 5, 14, 6, '#000000'],
      [4, 2, 8, 12, '#FFB800'],
      [3, 4, 10, 8, '#FFB800'],
      [2, 5, 12, 6, '#FFB800'],
      [5, 3, 6, 2, '#FFE885'],
      [4, 5, 2, 6, '#FFE885'],
      [7, 5, 2, 6, '#A37500'],
      [6, 6, 4, 1, '#A37500'],
      [6, 9, 4, 1, '#A37500'],
      [10, 10, 2, 2, '#A37500'],
    ],
  },
  lock: {
    size: 16,
    rects: [
      [4, 1, 8, 2, '#8F9BBF'],
      [3, 3, 2, 4, '#8F9BBF'],
      [11, 3, 2, 4, '#8F9BBF'],
      [2, 6, 12, 9, '#000000'],
      [3, 7, 10, 7, 'CURRENT'],
      [3, 7, 10, 2, '#FFE885'],
      [7, 9, 2, 3, '#0B0E14'],
    ],
  },
  share: {
    size: 16,
    rects: [
      [10, 2, 4, 4, 'CURRENT'],
      [2, 6, 4, 4, 'CURRENT'],
      [10, 10, 4, 4, 'CURRENT'],
      [6, 5, 2, 2, 'CURRENT'],
      [8, 4, 2, 2, 'CURRENT'],
      [6, 9, 2, 2, 'CURRENT'],
      [8, 10, 2, 2, 'CURRENT'],
      [11, 3, 1, 1, '#FFFFFF'],
    ],
  },
  link: {
    size: 16,
    rects: [
      [2, 6, 6, 4, '#000000'],
      [8, 6, 6, 4, '#000000'],
      [2, 6, 6, 1, 'CURRENT'],
      [2, 9, 6, 1, 'CURRENT'],
      [2, 6, 1, 4, 'CURRENT'],
      [8, 6, 6, 1, 'CURRENT'],
      [8, 9, 6, 1, 'CURRENT'],
      [13, 6, 1, 4, 'CURRENT'],
      [5, 7, 6, 2, '#FFFFFF'],
    ],
  },
  check: {
    size: 16,
    rects: [
      [2, 8, 2, 2, 'CURRENT'],
      [4, 10, 2, 2, 'CURRENT'],
      [6, 11, 2, 2, 'CURRENT'],
      [8, 9, 2, 2, 'CURRENT'],
      [10, 7, 2, 2, 'CURRENT'],
      [12, 4, 2, 3, 'CURRENT'],
      [3, 7, 1, 1, '#FFFFFF'],
      [11, 5, 1, 1, '#FFFFFF'],
    ],
  },
  cross: {
    size: 16,
    rects: [
      [3, 3, 3, 3, 'CURRENT'],
      [5, 5, 2, 2, 'CURRENT'],
      [7, 7, 2, 2, 'CURRENT'],
      [9, 5, 2, 2, 'CURRENT'],
      [10, 3, 3, 3, 'CURRENT'],
      [5, 9, 2, 2, 'CURRENT'],
      [3, 10, 3, 3, 'CURRENT'],
      [9, 9, 2, 2, 'CURRENT'],
      [10, 10, 3, 3, 'CURRENT'],
    ],
  },
  ready: {
    size: 16,
    rects: [
      [2, 2, 12, 12, '#000000'],
      [3, 3, 10, 10, 'CURRENT'],
      [4, 8, 2, 2, '#0B0E14'],
      [6, 10, 2, 2, '#0B0E14'],
      [8, 8, 2, 2, '#0B0E14'],
      [10, 5, 2, 3, '#0B0E14'],
    ],
  },
  crown: {
    size: 16,
    rects: [
      [1, 11, 14, 3, '#000000'],
      [2, 4, 2, 8, 'CURRENT'],
      [7, 2, 2, 10, 'CURRENT'],
      [12, 4, 2, 8, 'CURRENT'],
      [2, 8, 12, 4, 'CURRENT'],
      [4, 6, 3, 2, 'CURRENT'],
      [9, 6, 3, 2, 'CURRENT'],
      [7, 9, 2, 2, '#FF2D7A'],
      [3, 9, 2, 2, '#00E5FF'],
      [11, 9, 2, 2, '#00E5FF'],
    ],
  },
  skull: {
    size: 16,
    rects: [
      [3, 2, 10, 8, '#000000'],
      [2, 4, 12, 5, '#000000'],
      [4, 3, 8, 6, 'CURRENT'],
      [3, 5, 10, 3, 'CURRENT'],
      [5, 9, 6, 4, 'CURRENT'],
      [4, 5, 3, 3, '#0B0E14'],
      [9, 5, 3, 3, '#0B0E14'],
      [7, 8, 2, 1, '#0B0E14'],
      [6, 11, 1, 2, '#0B0E14'],
      [9, 11, 1, 2, '#0B0E14'],
    ],
  },
  fire: {
    size: 16,
    rects: [
      [7, 1, 2, 3, '#FF2D7A'],
      [5, 4, 6, 4, '#FF2D7A'],
      [3, 7, 10, 6, '#FF2D7A'],
      [4, 12, 8, 2, '#FF2D7A'],
      [6, 5, 4, 4, '#FF8C42'],
      [5, 8, 6, 5, '#FF8C42'],
      [6, 9, 4, 4, '#FFB800'],
      [7, 10, 2, 2, '#FFFFFF'],
    ],
  },
  gift: {
    size: 16,
    rects: [
      [4, 2, 3, 2, '#FF2D7A'],
      [9, 2, 3, 2, '#FF2D7A'],
      [7, 3, 2, 2, '#FFB800'],
      [2, 5, 12, 3, 'CURRENT'],
      [3, 8, 10, 6, 'CURRENT'],
      [3, 8, 10, 1, '#000000'],
      [7, 5, 2, 9, '#FF2D7A'],
      [3, 6, 3, 1, '#FFFFFF'],
    ],
  },
  settings: {
    size: 16,
    rects: [
      [6, 1, 4, 2, 'CURRENT'],
      [6, 13, 4, 2, 'CURRENT'],
      [1, 6, 2, 4, 'CURRENT'],
      [13, 6, 2, 4, 'CURRENT'],
      [3, 3, 10, 10, 'CURRENT'],
      [5, 5, 6, 6, '#0B0E14'],
      [6, 6, 4, 4, '#8F9BBF'],
      [7, 7, 2, 2, '#0B0E14'],
    ],
  },
  back: {
    size: 16,
    rects: [
      [6, 3, 2, 2, 'CURRENT'],
      [4, 5, 2, 2, 'CURRENT'],
      [2, 7, 12, 2, 'CURRENT'],
      [4, 9, 2, 2, 'CURRENT'],
      [6, 11, 2, 2, 'CURRENT'],
    ],
  },
  plus: {
    size: 16,
    rects: [
      [6, 2, 4, 12, 'CURRENT'],
      [2, 6, 12, 4, 'CURRENT'],
      [7, 3, 2, 2, '#FFFFFF'],
    ],
  },
  minus: {
    size: 16,
    rects: [
      [2, 6, 12, 4, 'CURRENT'],
      [3, 7, 10, 1, '#FFFFFF'],
    ],
  },
  copy: {
    size: 16,
    rects: [
      [2, 2, 8, 10, '#8F9BBF'],
      [3, 3, 6, 8, '#12161E'],
      [6, 5, 8, 9, 'CURRENT'],
      [7, 6, 6, 7, '#0B0E14'],
      [8, 7, 4, 2, 'CURRENT'],
    ],
  },
  doll: {
    size: 16,
    rects: [
      [4, 2, 8, 6, '#000000'],
      [5, 3, 6, 4, '#E8C39E'],
      [4, 2, 2, 4, '#2A1D17'],
      [10, 2, 2, 4, '#2A1D17'],
      [6, 4, 1, 1, '#0B0E14'],
      [9, 4, 1, 1, '#0B0E14'],
      [4, 8, 8, 6, 'CURRENT'],
      [5, 8, 6, 2, '#FFB800'],
      [5, 13, 2, 2, '#E8C39E'],
      [9, 13, 2, 2, '#E8C39E'],
    ],
  },
  rhythm: {
    size: 16,
    rects: [
      [1, 4, 6, 8, '#000000'],
      [9, 4, 6, 8, '#000000'],
      [2, 5, 4, 6, '#00B86B'],
      [10, 5, 4, 6, 'CURRENT'],
      [3, 6, 2, 1, '#FFFFFF'],
      [11, 6, 2, 1, '#FFFFFF'],
      [3, 8, 2, 2, '#0B0E14'],
      [11, 8, 2, 2, '#0B0E14'],
    ],
  },
  bolt: {
    size: 16,
    rects: [
      [8, 1, 4, 3, 'CURRENT'],
      [6, 4, 4, 3, 'CURRENT'],
      [4, 7, 8, 2, 'CURRENT'],
      [6, 9, 4, 3, 'CURRENT'],
      [4, 12, 4, 3, 'CURRENT'],
      [8, 2, 2, 2, '#FFFFFF'],
    ],
  },
  eye: {
    size: 16,
    rects: [
      [2, 5, 12, 6, '#000000'],
      [3, 6, 10, 4, '#FFFFFF'],
      [6, 6, 4, 4, 'CURRENT'],
      [7, 7, 2, 2, '#0B0E14'],
      [6, 6, 1, 1, '#FFFFFF'],
    ],
  },
  pulse: {
    size: 16,
    rects: [
      [2, 9, 2, 5, 'CURRENT'],
      [5, 5, 2, 9, 'CURRENT'],
      [8, 2, 2, 12, '#FFFFFF'],
      [11, 6, 2, 8, 'CURRENT'],
    ],
  },
  dice: {
    size: 16,
    rects: [
      [2, 2, 12, 12, '#000000'],
      [3, 3, 10, 10, 'CURRENT'],
      [5, 5, 2, 2, '#0B0E14'],
      [9, 5, 2, 2, '#0B0E14'],
      [7, 7, 2, 2, '#0B0E14'],
      [5, 9, 2, 2, '#0B0E14'],
      [9, 9, 2, 2, '#0B0E14'],
    ],
  },
  save: {
    size: 16,
    rects: [
      [2, 2, 12, 12, '#000000'],
      [3, 3, 10, 10, 'CURRENT'],
      [5, 3, 6, 4, '#FFFFFF'],
      [5, 9, 6, 4, '#0B0E14'],
      [6, 10, 4, 2, '#8F9BBF'],
    ],
  },
  download: {
    size: 16,
    rects: [
      [7, 2, 2, 7, 'CURRENT'],
      [4, 6, 2, 2, 'CURRENT'],
      [10, 6, 2, 2, 'CURRENT'],
      [6, 8, 4, 2, 'CURRENT'],
      [2, 12, 12, 2, 'CURRENT'],
      [2, 10, 2, 2, 'CURRENT'],
      [12, 10, 2, 2, 'CURRENT'],
    ],
  },
  rocket: {
    size: 16,
    rects: [
      [7, 1, 2, 3, '#FFFFFF'],
      [6, 4, 4, 7, 'CURRENT'],
      [4, 8, 2, 3, '#FF2D7A'],
      [10, 8, 2, 3, '#FF2D7A'],
      [7, 5, 2, 2, '#00E5FF'],
      [6, 11, 4, 2, '#FFB800'],
      [7, 13, 2, 2, '#FF2D7A'],
    ],
  },
  camera: {
    size: 16,
    rects: [
      [5, 3, 6, 2, 'CURRENT'],
      [2, 5, 12, 9, '#000000'],
      [3, 6, 10, 7, 'CURRENT'],
      [6, 7, 4, 4, '#0B0E14'],
      [7, 8, 2, 2, '#00E5FF'],
      [11, 7, 1, 1, '#FFFFFF'],
    ],
  },
  diamond: {
    size: 16,
    rects: [
      [5, 2, 6, 2, 'CURRENT'],
      [3, 4, 10, 2, 'CURRENT'],
      [2, 6, 12, 2, 'CURRENT'],
      [4, 8, 8, 2, 'CURRENT'],
      [6, 10, 4, 2, 'CURRENT'],
      [7, 12, 2, 2, 'CURRENT'],
      [5, 4, 3, 2, '#FFFFFF'],
    ],
  },
  home: {
    size: 16,
    rects: [
      [7, 2, 2, 2, 'CURRENT'],
      [5, 4, 6, 2, 'CURRENT'],
      [3, 6, 10, 2, 'CURRENT'],
      [4, 8, 8, 6, 'CURRENT'],
      [7, 10, 2, 4, '#0B0E14'],
      [5, 9, 1, 1, '#FFFFFF'],
    ],
  },
  repeat: {
    size: 16,
    rects: [
      [3, 4, 10, 2, 'CURRENT'],
      [10, 2, 2, 2, 'CURRENT'],
      [10, 6, 2, 2, 'CURRENT'],
      [3, 10, 10, 2, 'CURRENT'],
      [4, 8, 2, 2, 'CURRENT'],
      [4, 12, 2, 2, 'CURRENT'],
      [2, 5, 2, 4, 'CURRENT'],
      [12, 7, 2, 4, 'CURRENT'],
    ],
  },
  warning: {
    size: 16,
    rects: [
      [7, 2, 2, 2, 'CURRENT'],
      [6, 4, 4, 2, 'CURRENT'],
      [5, 6, 6, 2, 'CURRENT'],
      [4, 8, 8, 2, 'CURRENT'],
      [3, 10, 10, 2, 'CURRENT'],
      [2, 12, 12, 2, 'CURRENT'],
      [7, 6, 2, 4, '#0B0E14'],
      [7, 11, 2, 2, '#0B0E14'],
    ],
  },
  star: {
    size: 16,
    rects: [
      [7, 1, 2, 4, 'CURRENT'],
      [2, 6, 12, 3, 'CURRENT'],
      [4, 9, 8, 2, 'CURRENT'],
      [3, 11, 3, 3, 'CURRENT'],
      [10, 11, 3, 3, 'CURRENT'],
      [6, 4, 4, 3, 'CURRENT'],
      [7, 5, 2, 2, '#FFFFFF'],
    ],
  },
  thumbsup: {
    size: 16,
    rects: [
      [2, 7, 3, 7, '#2D3A54'],
      [6, 7, 7, 7, 'CURRENT'],
      [7, 3, 3, 4, 'CURRENT'],
      [8, 2, 2, 2, 'CURRENT'],
      [7, 8, 2, 1, '#FFFFFF'],
    ],
  },
  shock: {
    size: 16,
    rects: [
      [3, 2, 10, 12, '#000000'],
      [4, 3, 8, 10, 'CURRENT'],
      [5, 5, 2, 2, '#0B0E14'],
      [9, 5, 2, 2, '#0B0E14'],
      [6, 9, 4, 3, '#0B0E14'],
    ],
  },
  plane: {
    size: 16,
    rects: [
      [2, 7, 12, 2, 'CURRENT'],
      [8, 3, 2, 10, 'CURRENT'],
      [10, 5, 2, 6, 'CURRENT'],
      [4, 5, 2, 2, 'CURRENT'],
      [4, 9, 2, 2, 'CURRENT'],
      [12, 7, 2, 2, '#FFFFFF'],
    ],
  },
  crt: {
    size: 16,
    rects: [
      [2, 3, 12, 9, '#000000'],
      [3, 4, 10, 7, 'CURRENT'],
      [4, 5, 8, 5, '#0B0E14'],
      [4, 6, 8, 1, 'CURRENT'],
      [4, 8, 8, 1, 'CURRENT'],
      [5, 12, 6, 2, 'CURRENT'],
    ],
  },
  sparkle: {
    size: 16,
    rects: [
      [7, 1, 2, 14, 'CURRENT'],
      [1, 7, 14, 2, 'CURRENT'],
      [5, 5, 6, 6, 'CURRENT'],
      [7, 7, 2, 2, '#FFFFFF'],
      [3, 3, 2, 2, '#FFFFFF'],
      [11, 11, 2, 2, '#FFFFFF'],
    ],
  },
  bag: {
    size: 16,
    rects: [
      [5, 2, 6, 2, '#FFB800'],
      [6, 4, 4, 2, '#000000'],
      [3, 6, 10, 8, '#000000'],
      [4, 7, 8, 6, 'CURRENT'],
      [5, 8, 2, 2, '#FFE885'],
      [7, 9, 2, 3, '#0B0E14'],
      [6, 10, 4, 1, '#0B0E14'],
    ],
  },
  arrowLeft: {
    size: 16,
    rects: [
      [6, 2, 2, 2, 'CURRENT'],
      [4, 4, 2, 2, 'CURRENT'],
      [2, 6, 12, 4, 'CURRENT'],
      [4, 10, 2, 2, 'CURRENT'],
      [6, 12, 2, 2, 'CURRENT'],
      [4, 6, 8, 1, '#FFFFFF'],
    ],
  },
  arrowRight: {
    size: 16,
    rects: [
      [8, 2, 2, 2, 'CURRENT'],
      [10, 4, 2, 2, 'CURRENT'],
      [2, 6, 12, 4, 'CURRENT'],
      [10, 10, 2, 2, 'CURRENT'],
      [8, 12, 2, 2, 'CURRENT'],
      [4, 6, 8, 1, '#FFFFFF'],
    ],
  },
  shield: {
    size: 16,
    rects: [
      [2, 2, 12, 7, '#000000'],
      [3, 9, 10, 3, '#000000'],
      [5, 12, 6, 2, '#000000'],
      [7, 14, 2, 1, '#000000'],
      [3, 3, 10, 6, 'CURRENT'],
      [4, 9, 8, 2, 'CURRENT'],
      [6, 11, 4, 2, 'CURRENT'],
      [4, 4, 3, 3, '#FFFFFF'],
    ],
  },
  heart: {
    size: 16,
    rects: [
      [3, 3, 4, 1, '#000000'],
      [9, 3, 4, 1, '#000000'],
      [2, 4, 12, 4, '#000000'],
      [3, 8, 10, 2, '#000000'],
      [5, 10, 6, 2, '#000000'],
      [7, 12, 2, 2, '#000000'],
      [3, 4, 4, 3, 'CURRENT'],
      [9, 4, 4, 3, 'CURRENT'],
      [3, 6, 10, 2, 'CURRENT'],
      [5, 8, 6, 2, 'CURRENT'],
      [7, 10, 2, 2, 'CURRENT'],
      [4, 4, 2, 2, '#FFFFFF'],
    ],
  },
  recycle: {
    size: 16,
    rects: [
      [5, 2, 6, 2, 'CURRENT'],
      [3, 4, 2, 4, 'CURRENT'],
      [11, 4, 2, 4, 'CURRENT'],
      [9, 6, 4, 2, 'CURRENT'],
      [3, 10, 10, 2, 'CURRENT'],
      [5, 12, 6, 2, 'CURRENT'],
      [2, 9, 4, 2, '#FFFFFF'],
      [10, 3, 3, 2, '#FFFFFF'],
    ],
  },
  backpack: {
    size: 16,
    rects: [
      [5, 1, 6, 2, '#000000'],
      [6, 2, 4, 1, 'CURRENT'],
      [3, 3, 10, 11, '#000000'],
      [2, 5, 12, 8, '#000000'],
      [4, 4, 8, 9, 'CURRENT'],
      [3, 6, 10, 6, 'CURRENT'],
      [5, 8, 6, 4, '#000000'],
      [6, 9, 4, 2, '#FFB800'],
      [4, 4, 3, 2, '#FFFFFF'],
    ],
  },
  clock: {
    size: 16,
    rects: [
      [4, 1, 8, 14, '#000000'],
      [2, 3, 12, 10, '#000000'],
      [4, 3, 8, 10, '#12161E'],
      [3, 4, 10, 8, '#12161E'],
      [7, 4, 2, 5, 'CURRENT'],
      [8, 7, 4, 2, 'CURRENT'],
      [4, 2, 8, 1, 'CURRENT'],
      [4, 13, 8, 1, 'CURRENT'],
    ],
  },
  tag: {
    size: 16,
    rects: [
      [2, 2, 7, 7, '#000000'],
      [4, 4, 9, 9, '#000000'],
      [6, 6, 8, 8, '#000000'],
      [3, 3, 6, 6, 'CURRENT'],
      [5, 5, 6, 6, 'CURRENT'],
      [7, 7, 5, 5, 'CURRENT'],
      [4, 4, 2, 2, '#0B0E14'],
    ],
  },
  banner: {
    size: 16,
    rects: [
      [1, 3, 14, 10, '#000000'],
      [2, 4, 12, 8, 'CURRENT'],
      [2, 4, 12, 2, '#FFFFFF'],
      [4, 7, 8, 2, '#0B0E14'],
      [4, 9, 5, 1, '#FFB800'],
    ],
  },
  eyeOff: {
    size: 16,
    rects: [
      [2, 6, 12, 4, 'CURRENT'],
      [4, 5, 8, 6, 'CURRENT'],
      [6, 6, 4, 4, '#0B0E14'],
      [2, 12, 2, 2, '#FF2D7A'],
      [4, 10, 2, 2, '#FF2D7A'],
      [6, 8, 2, 2, '#FF2D7A'],
      [8, 6, 2, 2, '#FF2D7A'],
      [10, 4, 2, 2, '#FF2D7A'],
      [12, 2, 2, 2, '#FF2D7A'],
    ],
  },
  shirt: {
    size: 16,
    rects: [
      [2, 3, 3, 4, '#000000'],
      [11, 3, 3, 4, '#000000'],
      [4, 2, 8, 12, '#000000'],
      [3, 4, 2, 3, 'CURRENT'],
      [11, 4, 2, 3, 'CURRENT'],
      [5, 3, 6, 10, 'CURRENT'],
      [6, 3, 4, 2, '#0B0E14'],
      [5, 5, 2, 6, '#FFFFFF'],
      [8, 6, 2, 2, '#0B0E14'],
    ],
  },
  mask: {
    size: 16,
    rects: [
      [3, 2, 10, 12, '#000000'],
      [2, 4, 12, 8, '#000000'],
      [4, 3, 8, 10, '#1A1F2C'],
      [3, 5, 10, 6, '#1A1F2C'],
      [6, 4, 4, 2, 'CURRENT'],
      [5, 6, 2, 2, 'CURRENT'],
      [9, 6, 2, 2, 'CURRENT'],
      [5, 8, 6, 2, 'CURRENT'],
      [7, 6, 2, 2, '#FFFFFF'],
    ],
  },
  trail: {
    size: 16,
    rects: [
      [2, 11, 3, 3, 'CURRENT'],
      [4, 9, 4, 3, 'CURRENT'],
      [7, 6, 4, 4, 'CURRENT'],
      [10, 3, 4, 4, 'CURRENT'],
      [11, 4, 2, 2, '#FFFFFF'],
      [2, 6, 2, 2, '#FFFFFF'],
      [6, 12, 2, 2, '#FFB800'],
    ],
  },
  palette: {
    size: 16,
    rects: [
      [3, 2, 10, 12, '#000000'],
      [2, 4, 12, 8, '#000000'],
      [4, 3, 8, 10, 'CURRENT'],
      [3, 5, 10, 6, 'CURRENT'],
      [5, 5, 2, 2, '#FF2D7A'],
      [9, 5, 2, 2, '#00E5FF'],
      [5, 9, 2, 2, '#00B86B'],
      [9, 9, 2, 2, '#0B0E14'],
    ],
  },
  bundle: {
    size: 16,
    rects: [
      [2, 5, 12, 9, '#000000'],
      [3, 3, 10, 3, '#000000'],
      [3, 6, 10, 7, 'CURRENT'],
      [4, 4, 8, 2, '#FFE885'],
      [7, 3, 2, 11, '#FF2D7A'],
      [2, 8, 12, 2, '#FF2D7A'],
      [3, 6, 3, 2, '#FFFFFF'],
    ],
  },
  coinStack: {
    size: 16,
    rects: [
      [2, 10, 12, 4, '#000000'],
      [3, 11, 10, 2, '#B37E00'],
      [4, 11, 6, 1, '#FFE885'],
      [2, 7, 12, 4, '#000000'],
      [3, 8, 10, 2, '#FFB800'],
      [4, 8, 6, 1, '#FFF3A1'],
      [2, 4, 12, 4, '#000000'],
      [3, 5, 10, 2, 'CURRENT'],
      [4, 5, 6, 1, '#FFFFFF'],
      [4, 2, 8, 3, '#000000'],
      [5, 3, 6, 1, '#FFE885'],
    ],
  },
  chevronDown: {
    size: 16,
    rects: [
      [2, 5, 2, 2, 'CURRENT'],
      [4, 7, 2, 2, 'CURRENT'],
      [6, 9, 4, 2, 'CURRENT'],
      [10, 7, 2, 2, 'CURRENT'],
      [12, 5, 2, 2, 'CURRENT'],
    ],
  },
  gavel: {
    size: 16,
    rects: [
      [3, 2, 8, 5, '#000000'],
      [4, 3, 6, 3, 'CURRENT'],
      [4, 3, 4, 1, '#FFFFFF'],
      [6, 7, 2, 5, 'CURRENT'],
      [3, 12, 10, 2, '#000000'],
      [4, 12, 8, 1, '#FFB800'],
    ],
  },
  target: {
    size: 16,
    rects: [
      [4, 1, 8, 14, '#000000'],
      [1, 4, 14, 8, '#000000'],
      [4, 2, 8, 12, 'CURRENT'],
      [2, 4, 12, 8, 'CURRENT'],
      [4, 4, 8, 8, '#FFFFFF'],
      [5, 5, 6, 6, 'CURRENT'],
      [6, 6, 4, 4, '#FFFFFF'],
      [7, 7, 2, 2, '#0B0E14'],
    ],
  },
};

export function renderPixelIcon(name = 'trophy', color = '#FFB800', size = 16, extraClass = '') {
  const def = ICON_GRIDS[name] || ICON_GRIDS.trophy;
  const rects = def.rects
    .map(([x, y, w, h, fill]) => {
      const resolved = fill === 'CURRENT' ? color : fill;
      return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${resolved}"/>`;
    })
    .join('');
  return `<svg class="px-svg ${extraClass}" width="${size}" height="${size}" viewBox="0 0 ${def.size} ${def.size}" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
}

export function renderReactionIcon(code, size = 18) {
  switch (code) {
    case 'thumbsup':
    case '👍':
      return renderPixelIcon('thumbsup', '#00B86B', size);
    case 'fire':
    case '🔥':
      return renderPixelIcon('fire', '#FF2D7A', size);
    case 'shock':
    case '😱':
      return renderPixelIcon('shock', '#FFB800', size);
    case 'skull':
    case '💀':
    default:
      return renderPixelIcon('skull', '#FFFFFF', size);
  }
}

export function renderAdminBadge(extraClass = '') {
  return `<span class="admin-badge ${extraClass}">${renderPixelIcon('shield', '#0B0E14', 10)}<span>ADMIN</span></span>`;
}

export function renderCurrencyHeader(isAdminOrLegacy = false, clickOrAdmin = false, clickBalanceArg = 0, testIdArg = '') {
  // Supports both new signature (isAdmin, clickBalance, testId) and legacy 4-arg calls (ignoredStars, isAdmin, clickBalance, testId)
  const isLegacy = typeof isAdminOrLegacy === 'number' || typeof clickOrAdmin === 'boolean';
  const isAdmin = isLegacy ? Boolean(clickOrAdmin) : Boolean(isAdminOrLegacy);
  const clickBalance = isLegacy ? Number(clickBalanceArg) || 0 : Number(clickOrAdmin) || 0;
  const testId = isLegacy ? testIdArg : (typeof clickBalanceArg === 'string' ? clickBalanceArg : '');
  const attr = testId ? ` data-testid="${testId}"` : '';
  return `
    <div class="currency-header-wrap">
      <div class="pixel-coin-box pixel-click-box"${attr} title="Earned in-game $CLICK token — cannot be purchased">
        ${renderPixelIcon('coin', '#FFB800', 14)}
        <span class="pixel-click-meta">
          <span class="pixel-click-value">${clickBalance} $CLICK</span>
          <span class="pixel-click-sub">EARNED</span>
        </span>
      </div>
      ${
        isAdmin
          ? `<div class="pixel-coin-box pixel-admin-bucket-box" data-testid="admin-click-balance" title="Admin mode active">
               ${renderPixelIcon('shield', '#00E5FF', 10)}
               <span class="mono">ADMIN</span>
             </div>`
          : ''
      }
    </div>
  `;
}
