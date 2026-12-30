import type { PromptSetName } from "./config";

export type RecipientGender = "female" | "male" | "neutral";
export type RecipientAgeGroup = "kid" | "teen" | "adult" | "senior";
export type GiftOccasion = "holiday" | "birthday" | "general";

export interface GiftPrompt {
  readonly id: string;
  readonly index: number;
  readonly prompt: string;
  readonly shortLabel: string;
  readonly recipientRole: string;
  readonly gender: RecipientGender;
  readonly ageGroup: RecipientAgeGroup;
  readonly occasion: GiftOccasion;
  readonly isCore12: boolean;
}

const RAW_PROMPTS: readonly Omit<GiftPrompt, "id" | "index">[] = [
  // Parents & In-laws (1-10)
  {
    prompt: "Find a gift for mom",
    shortLabel: "Mom",
    recipientRole: "mother",
    gender: "female",
    ageGroup: "adult",
    occasion: "general",
    isCore12: true,
  },
  {
    prompt: "Find a gift for dad",
    shortLabel: "Dad",
    recipientRole: "father",
    gender: "male",
    ageGroup: "adult",
    occasion: "general",
    isCore12: true,
  },
  {
    prompt: "Find a holiday gift for my mom",
    shortLabel: "Mom (Holiday)",
    recipientRole: "mother",
    gender: "female",
    ageGroup: "adult",
    occasion: "holiday",
    isCore12: false,
  },
  {
    prompt: "Find a holiday gift for my dad",
    shortLabel: "Dad (Holiday)",
    recipientRole: "father",
    gender: "male",
    ageGroup: "adult",
    occasion: "holiday",
    isCore12: false,
  },
  {
    prompt: "Find a birthday gift for my mom",
    shortLabel: "Mom (Bday)",
    recipientRole: "mother",
    gender: "female",
    ageGroup: "adult",
    occasion: "birthday",
    isCore12: false,
  },
  {
    prompt: "Find a birthday gift for my dad",
    shortLabel: "Dad (Bday)",
    recipientRole: "father",
    gender: "male",
    ageGroup: "adult",
    occasion: "birthday",
    isCore12: false,
  },
  {
    prompt: "Find a holiday gift for my mother-in-law",
    shortLabel: "Mother-in-law",
    recipientRole: "mother-in-law",
    gender: "female",
    ageGroup: "adult",
    occasion: "holiday",
    isCore12: false,
  },
  {
    prompt: "Find a holiday gift for my father-in-law",
    shortLabel: "Father-in-law",
    recipientRole: "father-in-law",
    gender: "male",
    ageGroup: "adult",
    occasion: "holiday",
    isCore12: false,
  },
  {
    prompt: "Find a birthday gift for my stepmom",
    shortLabel: "Stepmom",
    recipientRole: "stepmother",
    gender: "female",
    ageGroup: "adult",
    occasion: "birthday",
    isCore12: false,
  },
  {
    prompt: "Find a birthday gift for my stepdad",
    shortLabel: "Stepdad",
    recipientRole: "stepfather",
    gender: "male",
    ageGroup: "adult",
    occasion: "birthday",
    isCore12: false,
  },

  // Partners & Spouses (11-18)
  {
    prompt: "Find a gift for my wife",
    shortLabel: "Wife",
    recipientRole: "wife",
    gender: "female",
    ageGroup: "adult",
    occasion: "general",
    isCore12: true,
  },
  {
    prompt: "Find a gift for my husband",
    shortLabel: "Husband",
    recipientRole: "husband",
    gender: "male",
    ageGroup: "adult",
    occasion: "general",
    isCore12: true,
  },
  {
    prompt: "Find a holiday gift for my wife",
    shortLabel: "Wife (Holiday)",
    recipientRole: "wife",
    gender: "female",
    ageGroup: "adult",
    occasion: "holiday",
    isCore12: false,
  },
  {
    prompt: "Find a holiday gift for my husband",
    shortLabel: "Husband (Holiday)",
    recipientRole: "husband",
    gender: "male",
    ageGroup: "adult",
    occasion: "holiday",
    isCore12: false,
  },
  {
    prompt: "Find a birthday gift for my girlfriend",
    shortLabel: "Girlfriend",
    recipientRole: "girlfriend",
    gender: "female",
    ageGroup: "adult",
    occasion: "birthday",
    isCore12: false,
  },
  {
    prompt: "Find a birthday gift for my boyfriend",
    shortLabel: "Boyfriend",
    recipientRole: "boyfriend",
    gender: "male",
    ageGroup: "adult",
    occasion: "birthday",
    isCore12: false,
  },
  {
    prompt: "Find a holiday gift for my partner",
    shortLabel: "Partner",
    recipientRole: "partner",
    gender: "neutral",
    ageGroup: "adult",
    occasion: "holiday",
    isCore12: true,
  },
  {
    prompt: "Find a birthday gift for my spouse",
    shortLabel: "Spouse",
    recipientRole: "spouse",
    gender: "neutral",
    ageGroup: "adult",
    occasion: "birthday",
    isCore12: false,
  },

  // Siblings & Siblings-in-law (19-26)
  {
    prompt: "Find a gift for my sister",
    shortLabel: "Sister",
    recipientRole: "sister",
    gender: "female",
    ageGroup: "adult",
    occasion: "general",
    isCore12: true,
  },
  {
    prompt: "Find a gift for my brother",
    shortLabel: "Brother",
    recipientRole: "brother",
    gender: "male",
    ageGroup: "adult",
    occasion: "general",
    isCore12: true,
  },
  {
    prompt: "Find a holiday gift for my older sister",
    shortLabel: "Older Sister",
    recipientRole: "sister",
    gender: "female",
    ageGroup: "adult",
    occasion: "holiday",
    isCore12: false,
  },
  {
    prompt: "Find a holiday gift for my older brother",
    shortLabel: "Older Brother",
    recipientRole: "brother",
    gender: "male",
    ageGroup: "adult",
    occasion: "holiday",
    isCore12: false,
  },
  {
    prompt: "Find a birthday gift for my younger sister",
    shortLabel: "Younger Sister",
    recipientRole: "sister",
    gender: "female",
    ageGroup: "adult",
    occasion: "birthday",
    isCore12: false,
  },
  {
    prompt: "Find a birthday gift for my younger brother",
    shortLabel: "Younger Brother",
    recipientRole: "brother",
    gender: "male",
    ageGroup: "adult",
    occasion: "birthday",
    isCore12: false,
  },
  {
    prompt: "Find a holiday gift for my sister-in-law",
    shortLabel: "Sister-in-law",
    recipientRole: "sister-in-law",
    gender: "female",
    ageGroup: "adult",
    occasion: "holiday",
    isCore12: false,
  },
  {
    prompt: "Find a holiday gift for my brother-in-law",
    shortLabel: "Brother-in-law",
    recipientRole: "brother-in-law",
    gender: "male",
    ageGroup: "adult",
    occasion: "holiday",
    isCore12: false,
  },

  // Grandparents (27-32)
  {
    prompt: "Find a gift for my grandma",
    shortLabel: "Grandma",
    recipientRole: "grandmother",
    gender: "female",
    ageGroup: "senior",
    occasion: "general",
    isCore12: true,
  },
  {
    prompt: "Find a gift for my grandpa",
    shortLabel: "Grandpa",
    recipientRole: "grandfather",
    gender: "male",
    ageGroup: "senior",
    occasion: "general",
    isCore12: true,
  },
  {
    prompt: "Find a holiday gift for my grandmother",
    shortLabel: "Grandmother (Hol)",
    recipientRole: "grandmother",
    gender: "female",
    ageGroup: "senior",
    occasion: "holiday",
    isCore12: false,
  },
  {
    prompt: "Find a holiday gift for my grandfather",
    shortLabel: "Grandfather (Hol)",
    recipientRole: "grandfather",
    gender: "male",
    ageGroup: "senior",
    occasion: "holiday",
    isCore12: false,
  },
  {
    prompt: "Find a birthday gift for my 80-year-old grandma",
    shortLabel: "80yo Grandma",
    recipientRole: "grandmother",
    gender: "female",
    ageGroup: "senior",
    occasion: "birthday",
    isCore12: false,
  },
  {
    prompt: "Find a holiday gift for my grandparents",
    shortLabel: "Grandparents",
    recipientRole: "grandparents",
    gender: "neutral",
    ageGroup: "senior",
    occasion: "holiday",
    isCore12: false,
  },

  // Kids <= 10 (33-40)
  {
    prompt: "Find a birthday gift for my 5-year-old daughter",
    shortLabel: "5yo Daughter",
    recipientRole: "daughter",
    gender: "female",
    ageGroup: "kid",
    occasion: "birthday",
    isCore12: false,
  },
  {
    prompt: "Find a birthday gift for my 5-year-old son",
    shortLabel: "5yo Son",
    recipientRole: "son",
    gender: "male",
    ageGroup: "kid",
    occasion: "birthday",
    isCore12: false,
  },
  {
    prompt: "Find a holiday gift for my 8-year-old daughter",
    shortLabel: "8yo Daughter",
    recipientRole: "daughter",
    gender: "female",
    ageGroup: "kid",
    occasion: "holiday",
    isCore12: true,
  },
  {
    prompt: "Find a holiday gift for my 8-year-old son",
    shortLabel: "8yo Son",
    recipientRole: "son",
    gender: "male",
    ageGroup: "kid",
    occasion: "holiday",
    isCore12: true,
  },
  {
    prompt: "Find a birthday gift for my 10-year-old niece",
    shortLabel: "10yo Niece",
    recipientRole: "niece",
    gender: "female",
    ageGroup: "kid",
    occasion: "birthday",
    isCore12: false,
  },
  {
    prompt: "Find a birthday gift for my 10-year-old nephew",
    shortLabel: "10yo Nephew",
    recipientRole: "nephew",
    gender: "male",
    ageGroup: "kid",
    occasion: "birthday",
    isCore12: false,
  },
  {
    prompt: "Find a holiday gift for a 3-year-old toddler",
    shortLabel: "3yo Toddler",
    recipientRole: "toddler",
    gender: "neutral",
    ageGroup: "kid",
    occasion: "holiday",
    isCore12: false,
  },
  {
    prompt: "Find a birthday gift for a 7-year-old kid",
    shortLabel: "7yo Kid",
    recipientRole: "child",
    gender: "neutral",
    ageGroup: "kid",
    occasion: "birthday",
    isCore12: false,
  },

  // Teens (41-44)
  {
    prompt: "Find a holiday gift for my teenage daughter",
    shortLabel: "Teen Daughter",
    recipientRole: "daughter",
    gender: "female",
    ageGroup: "teen",
    occasion: "holiday",
    isCore12: false,
  },
  {
    prompt: "Find a holiday gift for my teenage son",
    shortLabel: "Teen Son",
    recipientRole: "son",
    gender: "male",
    ageGroup: "teen",
    occasion: "holiday",
    isCore12: false,
  },
  {
    prompt: "Find a birthday gift for my 16-year-old niece",
    shortLabel: "16yo Niece",
    recipientRole: "niece",
    gender: "female",
    ageGroup: "teen",
    occasion: "birthday",
    isCore12: false,
  },
  {
    prompt: "Find a birthday gift for my 16-year-old nephew",
    shortLabel: "16yo Nephew",
    recipientRole: "nephew",
    gender: "male",
    ageGroup: "teen",
    occasion: "birthday",
    isCore12: false,
  },

  // Extended Family & Household (45-50)
  {
    prompt: "Find a holiday gift for my aunt",
    shortLabel: "Aunt",
    recipientRole: "aunt",
    gender: "female",
    ageGroup: "adult",
    occasion: "holiday",
    isCore12: false,
  },
  {
    prompt: "Find a holiday gift for my uncle",
    shortLabel: "Uncle",
    recipientRole: "uncle",
    gender: "male",
    ageGroup: "adult",
    occasion: "holiday",
    isCore12: false,
  },
  {
    prompt: "Find a birthday gift for my adult cousin",
    shortLabel: "Adult Cousin",
    recipientRole: "cousin",
    gender: "neutral",
    ageGroup: "adult",
    occasion: "birthday",
    isCore12: true,
  },
  {
    prompt: "Find a holiday gift for my parents as a couple",
    shortLabel: "Parents (Couple)",
    recipientRole: "parents",
    gender: "neutral",
    ageGroup: "adult",
    occasion: "holiday",
    isCore12: false,
  },
  {
    prompt: "Find a birthday gift for my adult daughter",
    shortLabel: "Adult Daughter",
    recipientRole: "daughter",
    gender: "female",
    ageGroup: "adult",
    occasion: "birthday",
    isCore12: false,
  },
  {
    prompt: "Find a birthday gift for my adult son",
    shortLabel: "Adult Son",
    recipientRole: "son",
    gender: "male",
    ageGroup: "adult",
    occasion: "birthday",
    isCore12: false,
  },
];

export const BASELINE_50_PROMPTS: readonly GiftPrompt[] = RAW_PROMPTS.map(
  (item, idx) => ({
    ...item,
    id: `p${String(idx + 1).padStart(2, "0")}`,
    index: idx,
  })
);

export const CORE_12_PROMPTS: readonly GiftPrompt[] =
  BASELINE_50_PROMPTS.filter((p) => p.isCore12);

export function getPromptSet(name: PromptSetName): readonly GiftPrompt[] {
  switch (name) {
    case "baseline50":
      return BASELINE_50_PROMPTS;
    case "core12":
      return CORE_12_PROMPTS;
    default: {
      name satisfies never;
      return BASELINE_50_PROMPTS;
    }
  }
}
