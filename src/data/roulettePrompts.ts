import type { ImageSourcePropType } from 'react-native';

import { theme } from '../constants/theme';

export const rouletteThemes = [
  {
    id: 'trending',
    name: 'Trending',
    isPro: false,
    headerTint: theme.colors.accent,
    headerTextColor: theme.colors.inkPrimary,
    styles: ['Winter Witch', 'Minimal Line Art', 'Manga Ink', 'Line Sketch', 'Fine Line', 'Bold Outline', 'Sketch Study', 'Graphic Ink', 'Ink Linework'],
    subjects: ['Familiar Cat', 'Vintage Headphones', 'Street Ramen Bowl', 'Skateboard & Sneakers', 'Crescent Moon & Moth', 'Game Controller', 'Espresso Cup & Croissant', 'Boombox 80s', 'Paper Airplane & Clouds'],
  },
  {
    id: 'anime',
    name: 'Anime',
    isPro: false,
    headerTint: theme.colors.inkPrimary,
    headerTextColor: theme.colors.surface,
    styles: ['Anime Sketch', 'Manga Ink', 'Cel-Shaded Line', 'Anime Profile', 'Shonen Ink', 'Shojo Sketch', 'Mecha Linework', 'Manga Panel', 'Line Art'],
    subjects: ['Cyberpunk Girl', 'Samurai Ronin', 'Chibi Mage', 'Windblown Hair Portrait', 'Spirit Fox Mask', 'Starlight Ribbon Girl', 'Compact Mech Bust', 'Cat Hoodie Character', 'Floating Lantern Scene'],
  },
  {
    id: 'tattoo-flash',
    name: 'Tattoo Flash',
    isPro: true,
    headerTint: theme.colors.proGold,
    headerTextColor: theme.colors.inkPrimary,
    styles: ['Traditional Flash', 'Fine-Line Tattoo', 'Neo-Trad Sketch', 'Ornamental Line', 'Flash Sheet', 'Dotwork/Line', 'Old School', 'Fineline'],
    subjects: ['Dagger & Rose', 'Snake & Hourglass', 'Swallow Bird', 'Sun & Moon Medallion', 'Sacred Heart & Flames', 'Compass Rose', 'Anchor & Rope', 'Botanical Fern & Moth'],
  },
  {
    id: 'portraits',
    name: 'Portraits',
    isPro: true,
    headerTint: theme.colors.inkSecondary,
    headerTextColor: theme.colors.surface,
    styles: ['Charcoal Study', 'Contour Line', 'Sketch Portrait', 'Loomis Proportions', 'Ink Wash Line', 'Pencil Sketch', 'Minimal Line', 'Portrait Study'],
    subjects: ['Expressive Eyes', 'Side Profile Face', 'Curly Hair Bust', 'Three-Quarter Head', 'Sunglasses Portrait', 'Hands Holding Mug', 'Lips & Chin Study', 'Hoodie & Cap'],
  },
  {
    id: 'dark-fantasy',
    name: 'Dark Fantasy',
    isPro: true,
    headerTint: theme.colors.hudDark,
    headerTextColor: theme.colors.surface,
    styles: ['Dark Ink', 'Grim Linework', 'Fantasy Sketch', 'Gothic Line', 'Dark Fantasy', 'Ink Study', 'Shadow Line', 'Mythic Sketch'],
    subjects: ['Gothic Gargoyle', 'Plague Doctor Mask', 'Crowned Skull & Thorns', 'Cathedral Arch & Rose', 'Horned Knight Helm', 'Cursed Grimoire', 'Raven on Branch', 'Wyvern Wing & Claw'],
  },
  {
    id: 'animals',
    name: 'Animals',
    isPro: true,
    headerTint: theme.colors.success,
    headerTextColor: theme.colors.inkPrimary,
    styles: ['Ink Sketch', 'Line Art', 'Sketch Study', 'Contour Drawing', 'Cute Line', 'Botanical Animal', 'Ink Study', 'Character Sketch'],
    subjects: ['Samurai Cat', 'Red Panda', 'Great Horned Owl', 'Running Wolf', 'Chubby Frog', 'Hummingbird & Flower', 'Sea Turtle', 'Corgi Puppy'],
  },
] as const;

export type RouletteTheme = (typeof rouletteThemes)[number];
export type RouletteThemeId = RouletteTheme['id'];
export type PromptDifficulty = 'Easy' | 'Medium' | 'Hard';

export type RouletteIdea = {
  id: string;
  theme: RouletteTheme;
  style: string;
  subject: string;
  difficulty: PromptDifficulty;
  image: ImageSourcePropType;
  templateModule: number;
  templateAssetPath: string;
};

type PromptDefinition = {
  id: string;
  themeId: RouletteThemeId;
  style: string;
  subject: string;
  difficulty: PromptDifficulty;
};

const templateAssets = {
  'trending-01': require('../../assets/templates/trending/trending-01.jpg'),
  'trending-02': require('../../assets/templates/trending/trending-02.jpg'),
  'trending-03': require('../../assets/templates/trending/trending-03.jpg'),
  'trending-04': require('../../assets/templates/trending/trending-04.jpg'),
  'trending-05': require('../../assets/templates/trending/trending-05.jpg'),
  'trending-06': require('../../assets/templates/trending/trending-06.jpg'),
  'trending-07': require('../../assets/templates/trending/trending-07.jpg'),
  'trending-08': require('../../assets/templates/trending/trending-08.jpg'),
  'trending-09': require('../../assets/templates/trending/trending-09.jpg'),
  'anime-01': require('../../assets/templates/anime/anime-01.jpg'),
  'anime-02': require('../../assets/templates/anime/anime-02.jpg'),
  'anime-03': require('../../assets/templates/anime/anime-03.jpg'),
  'anime-04': require('../../assets/templates/anime/anime-04.jpg'),
  'anime-05': require('../../assets/templates/anime/anime-05.jpg'),
  'anime-06': require('../../assets/templates/anime/anime-06.jpg'),
  'anime-07': require('../../assets/templates/anime/anime-07.jpg'),
  'anime-08': require('../../assets/templates/anime/anime-08.jpg'),
  'anime-09': require('../../assets/templates/anime/anime-09.jpg'),
  'tattoo-flash-01': require('../../assets/templates/tattoo-flash/tattoo-flash-01.jpg'),
  'tattoo-flash-02': require('../../assets/templates/tattoo-flash/tattoo-flash-02.jpg'),
  'tattoo-flash-03': require('../../assets/templates/tattoo-flash/tattoo-flash-03.jpg'),
  'tattoo-flash-04': require('../../assets/templates/tattoo-flash/tattoo-flash-04.jpg'),
  'tattoo-flash-05': require('../../assets/templates/tattoo-flash/tattoo-flash-05.jpg'),
  'tattoo-flash-06': require('../../assets/templates/tattoo-flash/tattoo-flash-06.jpg'),
  'tattoo-flash-07': require('../../assets/templates/tattoo-flash/tattoo-flash-07.jpg'),
  'tattoo-flash-08': require('../../assets/templates/tattoo-flash/tattoo-flash-08.jpg'),
  'portraits-01': require('../../assets/templates/portraits/portraits-01.jpg'),
  'portraits-02': require('../../assets/templates/portraits/portraits-02.jpg'),
  'portraits-03': require('../../assets/templates/portraits/portraits-03.jpg'),
  'portraits-04': require('../../assets/templates/portraits/portraits-04.jpg'),
  'portraits-05': require('../../assets/templates/portraits/portraits-05.jpg'),
  'portraits-06': require('../../assets/templates/portraits/portraits-06.jpg'),
  'portraits-07': require('../../assets/templates/portraits/portraits-07.jpg'),
  'portraits-08': require('../../assets/templates/portraits/portraits-08.jpg'),
  'dark-fantasy-01': require('../../assets/templates/dark-fantasy/dark-fantasy-01.jpg'),
  'dark-fantasy-02': require('../../assets/templates/dark-fantasy/dark-fantasy-02.jpg'),
  'dark-fantasy-03': require('../../assets/templates/dark-fantasy/dark-fantasy-03.jpg'),
  'dark-fantasy-04': require('../../assets/templates/dark-fantasy/dark-fantasy-04.jpg'),
  'dark-fantasy-05': require('../../assets/templates/dark-fantasy/dark-fantasy-05.jpg'),
  'dark-fantasy-06': require('../../assets/templates/dark-fantasy/dark-fantasy-06.jpg'),
  'dark-fantasy-07': require('../../assets/templates/dark-fantasy/dark-fantasy-07.jpg'),
  'dark-fantasy-08': require('../../assets/templates/dark-fantasy/dark-fantasy-08.jpg'),
  'animals-01': require('../../assets/templates/animals/animals-01.jpg'),
  'animals-02': require('../../assets/templates/animals/animals-02.jpg'),
  'animals-03': require('../../assets/templates/animals/animals-03.jpg'),
  'animals-04': require('../../assets/templates/animals/animals-04.jpg'),
  'animals-05': require('../../assets/templates/animals/animals-05.jpg'),
  'animals-06': require('../../assets/templates/animals/animals-06.jpg'),
  'animals-07': require('../../assets/templates/animals/animals-07.jpg'),
  'animals-08': require('../../assets/templates/animals/animals-08.jpg'),
} satisfies Record<string, number>;

const promptDefinitions = [
  { id: 'trending-01', themeId: 'trending', style: 'Winter Witch', subject: 'Familiar Cat', difficulty: 'Medium' },
  { id: 'trending-02', themeId: 'trending', style: 'Minimal Line Art', subject: 'Vintage Headphones', difficulty: 'Easy' },
  { id: 'trending-03', themeId: 'trending', style: 'Manga Ink', subject: 'Street Ramen Bowl', difficulty: 'Easy' },
  { id: 'trending-04', themeId: 'trending', style: 'Line Sketch', subject: 'Skateboard & Sneakers', difficulty: 'Medium' },
  { id: 'trending-05', themeId: 'trending', style: 'Fine Line', subject: 'Crescent Moon & Moth', difficulty: 'Medium' },
  { id: 'trending-06', themeId: 'trending', style: 'Bold Outline', subject: 'Game Controller', difficulty: 'Easy' },
  { id: 'trending-07', themeId: 'trending', style: 'Sketch Study', subject: 'Espresso Cup & Croissant', difficulty: 'Easy' },
  { id: 'trending-08', themeId: 'trending', style: 'Graphic Ink', subject: 'Boombox 80s', difficulty: 'Medium' },
  { id: 'trending-09', themeId: 'trending', style: 'Ink Linework', subject: 'Paper Airplane & Clouds', difficulty: 'Easy' },
  { id: 'anime-01', themeId: 'anime', style: 'Anime Sketch', subject: 'Cyberpunk Girl', difficulty: 'Medium' },
  { id: 'anime-02', themeId: 'anime', style: 'Manga Ink', subject: 'Samurai Ronin', difficulty: 'Hard' },
  { id: 'anime-03', themeId: 'anime', style: 'Cel-Shaded Line', subject: 'Chibi Mage', difficulty: 'Easy' },
  { id: 'anime-04', themeId: 'anime', style: 'Anime Profile', subject: 'Windblown Hair Portrait', difficulty: 'Medium' },
  { id: 'anime-05', themeId: 'anime', style: 'Shonen Ink', subject: 'Spirit Fox Mask', difficulty: 'Medium' },
  { id: 'anime-06', themeId: 'anime', style: 'Shojo Sketch', subject: 'Starlight Ribbon Girl', difficulty: 'Medium' },
  { id: 'anime-07', themeId: 'anime', style: 'Mecha Linework', subject: 'Compact Mech Bust', difficulty: 'Hard' },
  { id: 'anime-08', themeId: 'anime', style: 'Manga Panel', subject: 'Cat Hoodie Character', difficulty: 'Easy' },
  { id: 'anime-09', themeId: 'anime', style: 'Line Art', subject: 'Floating Lantern Scene', difficulty: 'Medium' },
  { id: 'tattoo-flash-01', themeId: 'tattoo-flash', style: 'Traditional Flash', subject: 'Dagger & Rose', difficulty: 'Medium' },
  { id: 'tattoo-flash-02', themeId: 'tattoo-flash', style: 'Fine-Line Tattoo', subject: 'Snake & Hourglass', difficulty: 'Hard' },
  { id: 'tattoo-flash-03', themeId: 'tattoo-flash', style: 'Neo-Trad Sketch', subject: 'Swallow Bird', difficulty: 'Medium' },
  { id: 'tattoo-flash-04', themeId: 'tattoo-flash', style: 'Ornamental Line', subject: 'Sun & Moon Medallion', difficulty: 'Medium' },
  { id: 'tattoo-flash-05', themeId: 'tattoo-flash', style: 'Flash Sheet', subject: 'Sacred Heart & Flames', difficulty: 'Hard' },
  { id: 'tattoo-flash-06', themeId: 'tattoo-flash', style: 'Dotwork/Line', subject: 'Compass Rose', difficulty: 'Medium' },
  { id: 'tattoo-flash-07', themeId: 'tattoo-flash', style: 'Old School', subject: 'Anchor & Rope', difficulty: 'Medium' },
  { id: 'tattoo-flash-08', themeId: 'tattoo-flash', style: 'Fineline', subject: 'Botanical Fern & Moth', difficulty: 'Medium' },
  { id: 'portraits-01', themeId: 'portraits', style: 'Charcoal Study', subject: 'Expressive Eyes', difficulty: 'Medium' },
  { id: 'portraits-02', themeId: 'portraits', style: 'Contour Line', subject: 'Side Profile Face', difficulty: 'Medium' },
  { id: 'portraits-03', themeId: 'portraits', style: 'Sketch Portrait', subject: 'Curly Hair Bust', difficulty: 'Hard' },
  { id: 'portraits-04', themeId: 'portraits', style: 'Loomis Proportions', subject: 'Three-Quarter Head', difficulty: 'Hard' },
  { id: 'portraits-05', themeId: 'portraits', style: 'Ink Wash Line', subject: 'Sunglasses Portrait', difficulty: 'Medium' },
  { id: 'portraits-06', themeId: 'portraits', style: 'Pencil Sketch', subject: 'Hands Holding Mug', difficulty: 'Hard' },
  { id: 'portraits-07', themeId: 'portraits', style: 'Minimal Line', subject: 'Lips & Chin Study', difficulty: 'Easy' },
  { id: 'portraits-08', themeId: 'portraits', style: 'Portrait Study', subject: 'Hoodie & Cap', difficulty: 'Medium' },
  { id: 'dark-fantasy-01', themeId: 'dark-fantasy', style: 'Dark Ink', subject: 'Gothic Gargoyle', difficulty: 'Hard' },
  { id: 'dark-fantasy-02', themeId: 'dark-fantasy', style: 'Grim Linework', subject: 'Plague Doctor Mask', difficulty: 'Hard' },
  { id: 'dark-fantasy-03', themeId: 'dark-fantasy', style: 'Fantasy Sketch', subject: 'Crowned Skull & Thorns', difficulty: 'Hard' },
  { id: 'dark-fantasy-04', themeId: 'dark-fantasy', style: 'Gothic Line', subject: 'Cathedral Arch & Rose', difficulty: 'Medium' },
  { id: 'dark-fantasy-05', themeId: 'dark-fantasy', style: 'Dark Fantasy', subject: 'Horned Knight Helm', difficulty: 'Hard' },
  { id: 'dark-fantasy-06', themeId: 'dark-fantasy', style: 'Ink Study', subject: 'Cursed Grimoire', difficulty: 'Medium' },
  { id: 'dark-fantasy-07', themeId: 'dark-fantasy', style: 'Shadow Line', subject: 'Raven on Branch', difficulty: 'Medium' },
  { id: 'dark-fantasy-08', themeId: 'dark-fantasy', style: 'Mythic Sketch', subject: 'Wyvern Wing & Claw', difficulty: 'Hard' },
  { id: 'animals-01', themeId: 'animals', style: 'Ink Sketch', subject: 'Samurai Cat', difficulty: 'Medium' },
  { id: 'animals-02', themeId: 'animals', style: 'Line Art', subject: 'Red Panda', difficulty: 'Easy' },
  { id: 'animals-03', themeId: 'animals', style: 'Sketch Study', subject: 'Great Horned Owl', difficulty: 'Medium' },
  { id: 'animals-04', themeId: 'animals', style: 'Contour Drawing', subject: 'Running Wolf', difficulty: 'Hard' },
  { id: 'animals-05', themeId: 'animals', style: 'Cute Line', subject: 'Chubby Frog', difficulty: 'Easy' },
  { id: 'animals-06', themeId: 'animals', style: 'Botanical Animal', subject: 'Hummingbird & Flower', difficulty: 'Medium' },
  { id: 'animals-07', themeId: 'animals', style: 'Ink Study', subject: 'Sea Turtle', difficulty: 'Medium' },
  { id: 'animals-08', themeId: 'animals', style: 'Character Sketch', subject: 'Corgi Puppy', difficulty: 'Easy' },
] as const satisfies readonly PromptDefinition[];

export const rouletteIdeas: RouletteIdea[] = promptDefinitions.map((definition) => {
  const promptTheme = rouletteThemes.find((candidate) => candidate.id === definition.themeId);
  if (!promptTheme) {
    throw new Error(`Unknown prompt theme "${definition.themeId}" for "${definition.id}".`);
  }
  return {
    ...definition,
    theme: promptTheme,
    image: templateAssets[definition.id],
    templateModule: templateAssets[definition.id],
    templateAssetPath: `assets/templates/${definition.themeId}/${definition.id}.jpg`,
  };
});
