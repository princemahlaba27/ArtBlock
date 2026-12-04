import { theme } from '../constants/theme';

export const rouletteThemes = [
  {
    id: 'trending',
    name: 'Trending',
    isPro: false,
    headerTint: theme.colors.accent,
    headerTextColor: theme.colors.inkPrimary,
    styles: ['Fine-Line Ink', 'Charcoal Study', 'Soft Graphite Sketch', 'Minimal Line Art'],
    subjects: ['Samurai Cat', 'Dagger & Rose', 'Moth and Crescent Moon', 'Cherry Blossom Branch'],
  },
  {
    id: 'anime',
    name: 'Anime',
    isPro: false,
    headerTint: theme.colors.inkPrimary,
    headerTextColor: theme.colors.surface,
    styles: ['Anime Sketch', 'Manga Ink Drawing', 'Cel-Shaded Portrait', 'Chibi Character Art'],
    subjects: ['Cyberpunk Girl', 'Anime Wolf', 'Samurai Schoolgirl', 'Magical Girl Portrait'],
  },
  {
    id: 'tattoo-flash',
    name: 'Tattoo Flash',
    isPro: true,
    headerTint: theme.colors.proGold,
    headerTextColor: theme.colors.inkPrimary,
    styles: ['American Traditional Tattoo', 'Fine-Line Tattoo Flash', 'Blackwork Tattoo', 'Neo-Traditional Ink'],
    subjects: ['Dagger & Rose', 'Swallow Pair', 'Moth with Ornamental Wings', 'Snake and Peony'],
  },
  {
    id: 'portraits',
    name: 'Portraits',
    isPro: true,
    headerTint: theme.colors.inkSecondary,
    headerTextColor: theme.colors.surface,
    styles: ['Charcoal Portrait Study', 'Graphite Realism', 'Loose Pencil Portrait', 'Renaissance Sketch'],
    subjects: ['Woman in Profile', 'Man with Curly Hair', 'Classical Bust', 'Expressive Elder Portrait'],
  },
  {
    id: 'dark-fantasy',
    name: 'Dark Fantasy',
    isPro: true,
    headerTint: theme.colors.hudDark,
    headerTextColor: theme.colors.surface,
    styles: ['Gothic Ink Illustration', 'Dark Fantasy Concept Art', 'Gothic Engraving', 'Moody Graphite Sketch'],
    subjects: ['Hooded Sorceress', 'Dragon Skull', 'Haunted Castle', 'Armored Dark Knight'],
  },
  {
    id: 'animals',
    name: 'Animals',
    isPro: true,
    headerTint: theme.colors.success,
    headerTextColor: theme.colors.inkPrimary,
    styles: ['Wildlife Pencil Study', 'Botanical Animal Illustration', 'Realistic Animal Sketch', 'Woodcut Wildlife Art'],
    subjects: ['Red Fox in Snow', 'Great Horned Owl', 'Tiger Portrait', 'Hummingbird in Flight'],
  },
] as const;

export type RouletteTheme = (typeof rouletteThemes)[number];
export type RouletteThemeId = RouletteTheme['id'];

export type RouletteSelection = {
  style: string;
  subject: string;
};
